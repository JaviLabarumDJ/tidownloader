"""Flask web server for tidownloader."""

from __future__ import annotations

import argparse
import logging
import os
import sys
import re
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any

import requests
import tidalapi
from flask import (
    Flask,
    Response,
    abort,
    jsonify,
    render_template,
    request,
    send_from_directory,
    stream_with_context,
)

from .. import __version__, api, auth, soundcloud
from ..config import (
    Config,
    ConfigStore,
    OPTION_SCHEMA,
    QUALITY_ORDER,
    QUALITY_OPTIONS,
    default_music_dir,
    folder_status,
    is_docker_env,
    quick_folder_presets,
    resolve_quality_key,
)
from ..templates import sanitize
from ..tracklist import match_line, parse_line, parse_tracklist_text, resolve_tracklist
from .queue import Job, JobQueue, Worker

LOG = logging.getLogger("tidownloader.web")

THEMES = [
    {"id": "dark-cyan",    "name": "Graphite Vermilion", "swatch": "#ff4d1c", "mode": "dark"},
    {"id": "dark-magenta", "name": "Obsidian Volt",      "swatch": "#c8ff2e", "mode": "dark"},
    {"id": "light-cyan",   "name": "Studio Paper",       "swatch": "#d93a12", "mode": "light"},
    {"id": "light-violet", "name": "Gallery Cobalt",     "swatch": "#1d4ed8", "mode": "light"},
    {"id": "light-mint",   "name": "Stone Moss",         "swatch": "#15803d", "mode": "light"},
]


def _job_to_dict(job: Job) -> dict[str, Any]:
    return {
        "id": job.id,
        "url": job.url,
        "name": job.name,
        "quality": job.quality,
        "status": job.status,
        "total_tracks": job.total_tracks,
        "current_track": job.current_track,
        "current_track_index": job.current_track_index,
        "downloaded": job.downloaded,
        "skipped": job.skipped,
        "failed": job.failed,
        "error": job.error,
        "output_dir": job.output_dir,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
        "tracks": job.tracks,
    }


def _redirect_session_paths(config_dir: Path) -> None:
    auth.CONFIG_DIR = config_dir
    auth.SESSION_FILE = config_dir / "session.json"


def create_app(
    download_dir: Path,
    queue_db: Path,
    session_dir: Path,
    config_path: Path,
    *,
    force_download_dir: bool = False,
) -> tuple[Flask, Worker]:
    session_dir.mkdir(parents=True, exist_ok=True)
    _redirect_session_paths(session_dir)

    had_config = config_path.exists()
    config_store = ConfigStore(config_path)
    cfg = config_store.get()

    # Preserve an existing user-chosen download_path across restarts unless
    # --download-dir was explicitly forced or this is a brand-new config.
    if force_download_dir or not had_config or not cfg.download_path:
        cfg.download_path = str(download_dir)
        config_store.update(cfg.to_dict())

    try:
        Path(cfg.download_path).expanduser().mkdir(parents=True, exist_ok=True)
    except OSError:
        download_dir.mkdir(parents=True, exist_ok=True)
        cfg.download_path = str(download_dir)
        config_store.update(cfg.to_dict())

    queue = JobQueue(queue_db)
    worker = Worker(queue, config_store)
    worker.start()

    app = Flask(
        __name__,
        template_folder=str(Path(__file__).parent / "templates"),
        static_folder=str(Path(__file__).parent / "static"),
    )

    @app.get("/")
    @app.get("/downloads")
    @app.get("/downloads/<mode>")
    @app.get("/library")
    @app.get("/settings")
    def index(mode: str | None = None) -> str:
        if mode is not None and mode not in {"url", "search", "tracklist", "mashups", "soundcloud"}:
            abort(404)
        return render_template(
            "index.html",
            version=__version__,
            qualities=[
                {"key": k, "label": QUALITY_OPTIONS[k].label,
                 "description": QUALITY_OPTIONS[k].description}
                for k in QUALITY_ORDER
            ],
            option_schema=OPTION_SCHEMA,
        )

    @app.get("/api/health")
    def health() -> Response:
        return jsonify({"status": "ok", "version": __version__})

    @app.get("/api/themes")
    def get_themes() -> Response:
        return jsonify({"themes": THEMES})

    # ---------- Settings ----------

    @app.get("/api/settings")
    def get_settings() -> Response:
        cfg = config_store.get()
        return jsonify({
            "settings": cfg.to_dict(),
            "schema": OPTION_SCHEMA,
            "is_docker": is_docker_env(),
            "folder_status": folder_status(cfg.download_path),
        })

    @app.put("/api/settings")
    def put_settings() -> Response:
        payload = request.get_json(force=True, silent=True) or {}
        if "download_path" in payload and isinstance(payload["download_path"], str):
            raw_dp = payload["download_path"].strip()
            if raw_dp:
                payload["download_path"] = str(Path(raw_dp).expanduser())
        cfg = config_store.update(payload)
        # If download_path changed, ensure it exists.
        try:
            Path(cfg.download_path).expanduser().mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            return jsonify({"error": f"Cannot create or access folder {cfg.download_path}: {exc}"}), 400
        return jsonify(cfg.to_dict())

    @app.post("/api/settings/reset")
    def reset_settings() -> Response:
        cfg = config_store.reset()
        cfg.download_path = str(download_dir)
        config_store.update(cfg.to_dict())
        return jsonify(cfg.to_dict())

    # ---------- PC Filesystem browser & presets ----------

    @app.get("/api/fs/presets")
    def fs_presets() -> Response:
        cfg = config_store.get()
        return jsonify({
            "current": cfg.download_path,
            "default": str(download_dir),
            "home": str(Path.home().resolve()),
            "is_docker": is_docker_env(),
            "presets": quick_folder_presets(),
            "status": folder_status(cfg.download_path),
        })

    @app.get("/api/fs/browse")
    def fs_browse() -> Response:
        cfg = config_store.get()
        raw_path = (request.args.get("path") or "").strip()
        show_hidden = request.args.get("hidden") in ("1", "true")
        if raw_path:
            target = Path(raw_path).expanduser()
        else:
            target = Path(cfg.download_path).expanduser()

        if not target.exists() or not target.is_dir():
            target = Path.home()
        try:
            target = target.resolve()
        except OSError:
            target = Path.home().resolve()

        dirs: list[dict[str, Any]] = []
        audio_count = 0
        audio_exts = {".mp3", ".flac", ".m4a", ".wav", ".ogg", ".opus", ".aac"}
        try:
            entries = sorted(target.iterdir(), key=lambda p: p.name.lower())
        except PermissionError as exc:
            return jsonify({"error": f"Permission denied: {exc}"}), 403
        except OSError as exc:
            return jsonify({"error": str(exc)}), 400

        for entry in entries:
            name = entry.name
            if not show_hidden and name.startswith("."):
                continue
            try:
                if entry.is_dir():
                    dirs.append({
                        "name": name,
                        "path": str(entry),
                    })
                elif entry.is_file() and entry.suffix.lower() in audio_exts:
                    audio_count += 1
            except OSError:
                continue

        parent = str(target.parent) if target.parent != target else None
        st = folder_status(str(target))
        return jsonify({
            "path": str(target),
            "parent": parent,
            "writable": st["writable"],
            "free_bytes": st["free_bytes"],
            "total_bytes": st["total_bytes"],
            "dirs": dirs,
            "audio_count": audio_count,
        })

    @app.post("/api/fs/mkdir")
    def fs_mkdir() -> Response:
        payload = request.get_json(force=True, silent=True) or {}
        parent_raw = (payload.get("parent") or "").strip()
        name_raw = (payload.get("name") or "").strip()
        if not parent_raw or not name_raw:
            return jsonify({"error": "parent and name are required"}), 400
        if "/" in name_raw or "\\" in name_raw or name_raw in (".", ".."):
            return jsonify({"error": "Invalid folder name"}), 400
        parent = Path(parent_raw).expanduser().resolve()
        if not parent.exists() or not parent.is_dir():
            return jsonify({"error": "Parent folder does not exist"}), 404
        new_dir = parent / name_raw
        try:
            new_dir.mkdir(parents=False, exist_ok=True)
        except OSError as exc:
            return jsonify({"error": f"Could not create folder: {exc}"}), 400
        return jsonify({"ok": True, "path": str(new_dir.resolve()), "name": new_dir.name}), 201

    # ---------- Auth ----------

    @app.get("/api/auth/status")
    def auth_status() -> Response:
        session = auth.load_session()
        if session is None:
            return jsonify({"logged_in": False, "user": None})
        try:
            if session.check_login():
                user = session.user
                name = None
                if user:
                    first = getattr(user, "first_name", "") or ""
                    last = getattr(user, "last_name", "") or ""
                    name = (first + " " + last).strip() or None
                return jsonify(
                    {
                        "logged_in": True,
                        "user": {
                            "id": user.id if user else None,
                            "name": name,
                            "email": getattr(user, "email", None) if user else None,
                            "country": session.country_code,
                        }
                        if user
                        else {"country": session.country_code},
                    }
                )
        except Exception:
            LOG.exception("Login check failed")
        return jsonify({"logged_in": False, "user": None})

    @app.post("/api/auth/login")
    def auth_login() -> Response:
        existing = auth.load_session()
        if existing is not None:
            try:
                if existing.check_login():
                    return jsonify({"already_logged_in": True})
            except Exception:
                pass

        session = tidalapi.Session()
        try:
            link_login, future = session.login_oauth()
        except Exception as exc:
            LOG.exception("OAuth start failed")
            return jsonify({"error": f"Failed to start OAuth: {exc}"}), 500

        def _wait_and_save() -> None:
            try:
                future.result()
                if session.access_token:
                    auth.save_session(session)
                    LOG.info("OAuth login completed; session saved")
            except Exception as exc:
                LOG.warning("OAuth login failed: %s", exc)

        threading.Thread(target=_wait_and_save, daemon=True).start()

        return jsonify(
            {
                "verification_uri": link_login.verification_uri_complete,
                "user_code": link_login.user_code,
                "expires_in": link_login.expires_in,
            }
        )

    @app.post("/api/auth/logout")
    def auth_logout() -> Response:
        auth.clear_session()
        return jsonify({"ok": True})

    # ---------- Downloads ----------

    @app.get("/api/downloads")
    def list_downloads() -> Response:
        return jsonify([_job_to_dict(j) for j in queue.list_jobs()])

    @app.post("/api/downloads")
    def create_download() -> Response:
        payload = request.get_json(force=True, silent=True) or {}
        raw_url = (payload.get("url") or "").strip()
        raw_quality = (payload.get("quality") or "").lower()
        custom_dir = (payload.get("download_path") or "").strip()

        if not raw_url:
            return jsonify({"error": "url is required"}), 400

        # Split multiple lines / URLs if batch pasted
        candidates = [u.strip() for u in re.split(r"[\r\n]+", raw_url) if u.strip()]
        if len(candidates) == 1 and (" " in candidates[0] or "\t" in candidates[0]):
            candidates = [u.strip() for u in candidates[0].split() if u.strip()]

        if len(candidates) > 1:
            urls = []
            for u in candidates:
                try:
                    api.parse_url(u)
                    urls.append(u)
                except Exception:
                    pass
            if not urls:
                return jsonify({"error": "No valid Tidal URLs found"}), 400
        else:
            try:
                api.parse_url(raw_url)
            except Exception as exc:
                return jsonify({"error": f"invalid URL: {exc}"}), 400
            urls = [raw_url]

        # Resolve legacy / unknown quality strings transparently.
        if raw_quality:
            quality = resolve_quality_key(raw_quality)
            if raw_quality not in QUALITY_OPTIONS and raw_quality not in {"low", "high", "medium", "lossless", "hi_res", "max"}:
                return jsonify({"error": f"unknown quality: {raw_quality}"}), 400
        else:
            quality = config_store.get().quality

        if custom_dir:
            output_dir = custom_dir
        else:
            output_dir = config_store.get().download_path

        created_jobs = []
        for u in urls:
            job = queue.add(u, quality, output_dir)
            created_jobs.append(job)

        worker.nudge()

        if len(created_jobs) == 1:
            return jsonify(_job_to_dict(created_jobs[0])), 201
        return jsonify({"jobs": [_job_to_dict(j) for j in created_jobs], "count": len(created_jobs)}), 201

    @app.delete("/api/downloads/completed")
    def clear_completed_downloads() -> Response:
        removed = 0
        for job in queue.list_jobs():
            if job.status in ("done", "error"):
                queue.delete(job.id)
                removed += 1
        return jsonify({"ok": True, "removed": removed})

    @app.get("/api/downloads/<int:job_id>")
    def get_download(job_id: int) -> Response:
        job = queue.get(job_id)
        if job is None:
            abort(404)
        return jsonify(_job_to_dict(job))

    @app.delete("/api/downloads/<int:job_id>")
    def delete_download(job_id: int) -> Response:
        job = queue.get(job_id)
        if job is None:
            abort(404)
        worker.cancel(job_id)
        queue.delete(job_id)
        return jsonify({"ok": True})

    @app.post("/api/downloads/<int:job_id>/retry")
    def retry_download(job_id: int) -> Response:
        job = queue.get(job_id)
        if job is None:
            abort(404)
        queue.update(job_id, status="pending", error="")
        worker.nudge()
        return jsonify(_job_to_dict(job))

    @app.post("/api/downloads/<int:job_id>/retry-failed")
    def retry_failed_download(job_id: int) -> Response:
        job = queue.retry_failed(job_id)
        if job is None:
            abort(404)
        worker.nudge()
        return jsonify(_job_to_dict(job))

    @app.post("/api/webhook/test")
    def test_webhook() -> Response:
        cfg = config_store.get()
        payload_in = request.get_json(force=True, silent=True) or {}
        webhook_url = (payload_in.get("webhook_url") or cfg.webhook_url or "").strip()
        if not webhook_url:
            return jsonify({"error": "No webhook URL configured"}), 400
        try:
            payload = {
                "content": "TiDownloader: Webhook test successful!",
                "username": "TiDownloader",
                "title": "TiDownloader Test",
                "message": "Your webhook configuration is working.",
                "embeds": [{
                    "title": "TiDownloader Test",
                    "description": "Webhook configuration is working correctly.",
                    "color": 0x00D4C5,
                }]
            }
            resp = requests.post(webhook_url, json=payload, timeout=5)
            return jsonify({"ok": True, "status_code": resp.status_code})
        except Exception as exc:
            return jsonify({"error": str(exc)}), 500

    # ---------- Tracklist file / batch import ----------

    @app.post("/api/tracklist/resolve")
    def tracklist_resolve() -> Response:
        session = auth.load_session()
        if session is None or not session.check_login():
            return jsonify({"error": "Not logged in. Please sign in to Tidal first."}), 401

        text = ""
        filename = ""
        line_offset = 0
        if request.files and "file" in request.files:
            up = request.files["file"]
            filename = up.filename or "tracklist.txt"
            raw_bytes = up.read()
            text = raw_bytes.decode("utf-8-sig", errors="replace")
        else:
            payload = request.get_json(force=True, silent=True) or {}
            text = (payload.get("text") or "").strip()
            filename = (payload.get("filename") or "").strip()
            line_offset = max(0, int(payload.get("line_offset") or 0))

        if not text.strip():
            return jsonify({"error": "No tracks provided"}), 400

        parsed_lines = parse_tracklist_text(text, filename=filename)
        if not parsed_lines:
            return jsonify({"error": "Could not find any valid track lines"}), 400

        if line_offset > 0:
            for pl in parsed_lines:
                pl.line_number += line_offset

        matches = resolve_tracklist(session, parsed_lines, max_workers=5)
        matched_n = sum(1 for m in matches if m.status == "matched")
        low_n = sum(1 for m in matches if m.status == "low_confidence")
        not_found_n = sum(1 for m in matches if m.status == "not_found")

        return jsonify({
            "filename": filename,
            "total": len(matches),
            "matched": matched_n,
            "low_confidence": low_n,
            "not_found": not_found_n,
            "items": [m.to_dict() for m in matches],
        })

    @app.post("/api/tracklist/resolve-one")
    def tracklist_resolve_one() -> Response:
        session = auth.load_session()
        if session is None or not session.check_login():
            return jsonify({"error": "Not logged in. Please sign in to Tidal first."}), 401
        payload = request.get_json(force=True, silent=True) or {}
        query = (payload.get("query") or "").strip()
        line_number = int(payload.get("line_number") or 1)
        if not query:
            return jsonify({"error": "query is required"}), 400
        parsed = parse_line(query, line_number=line_number)
        if not parsed:
            return jsonify({"error": "Could not parse query"}), 400
        result = match_line(session, parsed)
        return jsonify(result.to_dict())

    @app.post("/api/tracklist/enqueue")
    def tracklist_enqueue() -> Response:
        payload = request.get_json(force=True, silent=True) or {}
        tracks = payload.get("tracks") or []
        name = (payload.get("name") or "").strip() or "Tracklist"
        raw_quality = (payload.get("quality") or "").lower()
        custom_dir = (payload.get("download_path") or "").strip()
        subfolder = (payload.get("subfolder") or "").strip()
        flat = bool(payload.get("flat", True))

        if not isinstance(tracks, list) or not tracks:
            return jsonify({"error": "tracks list is required"}), 400

        clean_tracks = []
        for t in tracks:
            if not isinstance(t, dict) or not t.get("track_id"):
                continue
            clean_tracks.append({
                "track_id": int(t["track_id"]),
                "title": str(t.get("title") or ""),
                "artists": list(t.get("artists") or []),
            })
        if not clean_tracks:
            return jsonify({"error": "No valid track IDs provided"}), 400

        cfg = config_store.get()
        if raw_quality:
            quality = resolve_quality_key(raw_quality)
            if raw_quality not in QUALITY_OPTIONS and raw_quality not in {"low", "high", "medium", "lossless", "hi_res", "max"}:
                return jsonify({"error": f"unknown quality: {raw_quality}"}), 400
        else:
            quality = cfg.quality

        base_dir = Path(custom_dir).expanduser() if custom_dir else Path(cfg.download_path).expanduser()
        if subfolder:
            safe_sub = sanitize(subfolder, cfg, allow_slashes=False)
            output_dir = str(base_dir / safe_sub)
        else:
            output_dir = str(base_dir)

        job = queue.add_tracklist(name, clean_tracks, quality, output_dir, flat=flat)
        worker.nudge()
        return jsonify(_job_to_dict(job)), 201

    # ---------- Files ----------

    @app.get("/api/files")
    def list_files() -> Response:
        cfg = config_store.get()
        root = Path(cfg.download_path)
        return jsonify(queue.list_files(root))

    @app.get("/api/files/tree")
    def list_files_tree() -> Response:
        cfg = config_store.get()
        root = Path(cfg.download_path)
        return jsonify(queue.list_tree(root))

    @app.get("/api/files/<path:relpath>")
    def download_file(relpath: str) -> Response:
        cfg = config_store.get()
        root = Path(cfg.download_path).resolve()
        target = (root / relpath).resolve()
        if not str(target).startswith(str(root)):
            abort(403)
        if not target.exists() or not target.is_file():
            abort(404)
        inline = request.args.get("play") in ("1", "true")
        return send_from_directory(str(root), relpath, as_attachment=not inline, conditional=True)

    @app.delete("/api/files/file/<path:relpath>")
    def delete_file(relpath: str) -> Response:
        cfg = config_store.get()
        root = Path(cfg.download_path)
        try:
            ok = queue.delete_file(root, relpath)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        if not ok:
            return jsonify({"error": "File not found"}), 404
        return jsonify({"ok": True, "deleted": relpath})

    @app.delete("/api/files/folder/<path:relpath>")
    def delete_folder(relpath: str) -> Response:
        cfg = config_store.get()
        root = Path(cfg.download_path)
        try:
            removed = queue.delete_folder(root, relpath)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        if removed == 0:
            return jsonify({"error": "Folder not found"}), 404
        return jsonify({"ok": True, "deleted_files": removed, "deleted": relpath})

    # ---------- Search ----------

    @app.get("/api/search")
    def search() -> Response:
        from ..api import search as do_search
        q = (request.args.get("q") or "").strip()
        if not q:
            return jsonify({"results": [], "query": ""})
        session = auth.load_session()
        if session is None or not session.check_login():
            return jsonify({"error": "Not logged in"}), 401
        results = do_search(session, q, limit=12)
        return jsonify({"results": results, "query": q})

    # ---------- SoundCloud Mashups & Verified Downloads ----------

    @app.get("/api/soundcloud/search")
    def soundcloud_search() -> Response:
        q = (request.args.get("q") or "").strip()
        if not q:
            return jsonify({"query": "", "effective_query": "", "results": [], "total_scanned": 0})
        style = (request.args.get("style") or "mashup").strip().lower()
        only_verified = request.args.get("only_verified", "1") not in ("0", "false")
        try:
            max_dur = int(request.args.get("max_duration") or 540)
        except ValueError:
            max_dur = 540
        try:
            limit = max(1, min(30, int(request.args.get("limit") or 18)))
        except ValueError:
            limit = 18

        try:
            data = soundcloud.search_mashups(
                q,
                style=style,
                only_with_download=only_verified,
                max_duration_sec=max_dur,
                limit=limit,
            )
            return jsonify(data)
        except Exception as exc:
            LOG.exception("SoundCloud search failed")
            return jsonify({"error": f"SoundCloud search failed: {exc}"}), 502

    @app.get("/api/soundcloud/preview/<int:track_id>")
    def soundcloud_preview(track_id: int) -> Response:
        try:
            gen = soundcloud.stream_preview_mp3(track_id)
            first = next(gen, b"")
        except Exception as exc:
            return jsonify({"error": str(exc)}), 404

        def _stream():
            if first:
                yield first
            yield from gen

        return Response(
            stream_with_context(_stream()),
            mimetype="audio/mpeg",
            headers={"Cache-Control": "no-store"},
        )

    @app.post("/api/soundcloud/download")
    def soundcloud_download() -> Response:
        payload = request.get_json(force=True, silent=True) or {}
        track_id = int(payload.get("track_id") or 0)
        download_kind = (payload.get("download_kind") or "").strip()
        download_url = (payload.get("download_url") or "").strip()
        title = (payload.get("title") or "").strip() or f"soundcloud_{track_id}"
        artist = (payload.get("artist") or "").strip()
        artwork_url = (payload.get("artwork_url") or "").strip() or None
        subfolder = (payload.get("subfolder") or "").strip()
        convert_mp3 = bool(payload.get("convert_mp3", False))

        cfg = config_store.get()
        base_dir = Path(cfg.download_path).expanduser()
        if subfolder:
            dest_dir = base_dir / sanitize(subfolder, cfg, allow_slashes=False)
        else:
            dest_dir = base_dir

        try:
            files = soundcloud.download_direct_track(
                track_id=track_id,
                download_kind=download_kind,
                download_url=download_url,
                title=title,
                artist=artist,
                dest_dir=dest_dir,
                cfg=cfg,
                artwork_url=artwork_url,
                convert_wav_to_mp3=convert_mp3,
            )
            return jsonify({"ok": True, "dest_dir": str(dest_dir), "files": files}), 201
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        except Exception as exc:
            LOG.exception("SoundCloud direct download failed")
            return jsonify({"error": f"Download failed: {exc}"}), 502

    @app.get("/api/soundcloud/inbox")
    def soundcloud_inbox() -> Response:
        data = soundcloud.scan_downloads_inbox()
        return jsonify(data)

    @app.post("/api/soundcloud/inbox/import")
    def soundcloud_inbox_import() -> Response:
        payload = request.get_json(force=True, silent=True) or {}
        filename = (payload.get("filename") or "").strip()
        import_all = bool(payload.get("all", False))
        subfolder = (payload.get("subfolder") or "").strip()
        convert_mp3 = bool(payload.get("convert_mp3", False))
        move_file = bool(payload.get("move", True))

        cfg = config_store.get()
        base_dir = Path(cfg.download_path).expanduser()
        if subfolder:
            dest_dir = base_dir / sanitize(subfolder, cfg, allow_slashes=False)
        else:
            dest_dir = base_dir

        try:
            imported: list[dict[str, Any]] = []
            if import_all:
                inbox = soundcloud.scan_downloads_inbox()
                for item in inbox["files"]:
                    imported.extend(
                        soundcloud.import_from_downloads(
                            item["name"],
                            dest_dir,
                            cfg,
                            convert_wav_to_mp3=convert_mp3,
                            move_file=move_file,
                        )
                    )
            else:
                if not filename:
                    return jsonify({"error": "filename is required"}), 400
                imported = soundcloud.import_from_downloads(
                    filename,
                    dest_dir,
                    cfg,
                    convert_wav_to_mp3=convert_mp3,
                    move_file=move_file,
                )
            return jsonify({"ok": True, "dest_dir": str(dest_dir), "files": imported, "count": len(imported)})
        except FileNotFoundError as exc:
            return jsonify({"error": str(exc)}), 404
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        except Exception as exc:
            LOG.exception("Downloads inbox import failed")
            return jsonify({"error": f"Import failed: {exc}"}), 500

    return app, worker


def _default_paths() -> tuple[Path, Path, Path, Path]:
    data_dir = Path("/data")
    downloads_dir = Path("/downloads")
    if is_docker_env() or (data_dir.is_dir() and os.access(data_dir, os.W_OK)):
        return downloads_dir, data_dir / "queue.db", data_dir / "session", data_dir / "config.json"

    base_dir = Path.home() / ".config" / "tidownloader"
    local_downloads = default_music_dir()
    return local_downloads, base_dir / "queue.db", base_dir / "session", base_dir / "config.json"


def main(argv: list[str] | None = None) -> int:
    def_dl, def_queue, def_session, def_cfg = _default_paths()

    parser = argparse.ArgumentParser(prog="tidownloader-web")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--download-dir", default=None)
    parser.add_argument("--queue-db", default=str(def_queue))
    parser.add_argument("--session-dir", default=str(def_session))
    parser.add_argument("--config", default=str(def_cfg))
    parser.add_argument("--no-browser", action="store_true", help="Do not open browser automatically")
    parser.add_argument("--debug", action="store_true")
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )

    force_dl = args.download_dir is not None
    download_dir = Path(args.download_dir).expanduser() if force_dl else def_dl
    queue_db = Path(args.queue_db)
    session_dir = Path(args.session_dir)
    config_path = Path(args.config)

    app, worker = create_app(
        download_dir,
        queue_db,
        session_dir,
        config_path,
        force_download_dir=force_dl,
    )

    if not Path("/.dockerenv").exists() and not args.no_browser:
        def _open_browser() -> None:
            time.sleep(1.0)
            try:
                host = "127.0.0.1" if args.host == "0.0.0.0" else args.host
                webbrowser.open(f"http://{host}:{args.port}")
            except Exception:
                pass
        threading.Thread(target=_open_browser, daemon=True).start()

    try:
        app.run(host=args.host, port=args.port, debug=args.debug, use_reloader=False, threaded=True)
    finally:
        worker.stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())