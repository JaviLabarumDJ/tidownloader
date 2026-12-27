"""SoundCloud mashup/edit discovery, verified download-link checker, and PC Downloads inbox importer.

Respects all platform access controls:
- Searches public SoundCloud tracks via SoundCloud's public web search API.
- Verifies whether each track exposes a live official SoundCloud Free Download,
  a direct audio file host (e.g. Dropbox / direct audio URL), or a live third-party
  DJ download gate (e.g. Hypeddit, PumpYourSound, ToneDen, Bandcamp).
- Never bypasses fan-gates, login requirements, or anti-bot/CAPTCHA challenges:
  gated links open in the user's browser, while an optional Downloads Inbox watches
  the user's PC Downloads folder and imports finished audio files cleanly into the
  chosen music folder.
"""

from __future__ import annotations

import logging
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.parse
import zipfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Iterator

import requests

from .config import Config
from .templates import sanitize

LOG = logging.getLogger("tidownloader.soundcloud")

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

AUDIO_EXTS = {".mp3", ".wav", ".flac", ".m4a", ".aiff", ".aif", ".ogg", ".opus", ".aac"}
INBOX_EXTS = AUDIO_EXTS | {".zip"}

# Known DJ download gates (require user interaction in browser; verified for liveness only)
GATE_HOSTS: dict[str, str] = {
    "hypeddit.com": "Hypeddit",
    "pumpyoursound.com": "PumpYourSound",
    "toneden.io": "ToneDen",
    "theartistunion.com": "TheArtistUnion",
    "hive.co": "Hive",
    "bandcamp.com": "Bandcamp",
    "hearthis.at": "HearThis",
    "show.co": "Show.co",
    "ffm.to": "Feature.fm",
    "fanlink.to": "Fanlink",
    "fanlink.tv": "Fanlink",
    "push.fm": "Push.fm",
    "linktr.ee": "Linktree",
    "beacons.ai": "Beacons",
    "smarturl.it": "SmartURL",
    "wetransfer.com": "WeTransfer",
    "we.tl": "WeTransfer",
    "mega.nz": "MEGA",
    "mediafire.com": "MediaFire",
    "pixeldrain.com": "Pixeldrain",
    "krakenfiles.com": "Krakenfiles",
    "sendspace.com": "Sendspace",
    "zippyshare.com": "Zippyshare",
    "patreon.com": "Patreon",
    "gumroad.com": "Gumroad",
    "ko-fi.com": "Ko-fi",
    "buymeacoffee.com": "BuyMeACoffee",
}

# Hosts where a direct audio file can be fetched cleanly without a gate
DIRECT_FILE_HOSTS: dict[str, str] = {
    "dropbox.com": "Dropbox",
    "dl.dropboxusercontent.com": "Dropbox",
    "drive.google.com": "Google Drive",
}

# Social / streaming profile hosts that are NOT download links
IGNORED_HOSTS = {
    "instagram.com",
    "twitter.com",
    "x.com",
    "facebook.com",
    "fb.com",
    "tiktok.com",
    "youtube.com",
    "youtu.be",
    "open.spotify.com",
    "spotify.com",
    "music.apple.com",
    "soundcloud.com",
    "twitch.tv",
    "mixcloud.com",
    "beatport.com",
    "traxsource.com",
    "junodownload.com",
    "discord.gg",
    "discord.com",
    "t.me",
    "whatsapp.com",
    "snapchat.com",
    "threads.net",
    "linkedin.com",
    "wikipedia.org",
}

URL_RE = re.compile(r"https?://[^\s<>\"'()\[\]{}]+", re.IGNORECASE)

_CLIENT_ID_LOCK = threading.Lock()
_CACHED_CLIENT_ID: str | None = None
_CACHED_CLIENT_TS: float = 0.0
_CLIENT_ID_TTL = 6 * 3600  # 6 hours

_HTTP = requests.Session()
_HTTP.headers.update({"User-Agent": USER_AGENT, "Accept-Language": "es-ES,es;q=0.9,en;q=0.8"})
_ADAPTER = requests.adapters.HTTPAdapter(pool_connections=16, pool_maxsize=16)
_HTTP.mount("https://", _ADAPTER)
_HTTP.mount("http://", _ADAPTER)


@dataclass
class SoundCloudTrack:
    track_id: int
    title: str
    artist: str
    permalink_url: str
    artwork_url: str | None = None
    duration_sec: int = 0
    playback_count: int = 0
    likes_count: int = 0
    genre: str = ""
    created_at: str = ""
    # Download link verification fields
    download_status: str = "none"  # "direct" | "gate_verified" | "broken" | "none"
    download_kind: str = "none"    # "soundcloud_direct" | "direct_file" | "gate" | "none"
    download_provider: str = ""    # "SoundCloud Free Download" | "Hypeddit" | "Dropbox" | ...
    download_url: str = ""
    direct_downloadable: bool = False
    verified: bool = False
    http_status: int | None = None
    all_links: list[dict[str, Any]] = field(default_factory=list)
    has_preview: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _normalize_host(url: str) -> str:
    try:
        host = (urllib.parse.urlparse(url).hostname or "").lower()
    except Exception:
        return ""
    if host.startswith("www."):
        host = host[4:]
    return host


def _match_domain(host: str, mapping: dict[str, str]) -> str | None:
    if not host:
        return None
    if host in mapping:
        return mapping[host]
    for domain, label in mapping.items():
        if host.endswith("." + domain):
            return label
    return None


def _is_ignored_host(host: str) -> bool:
    if not host:
        return True
    if host in IGNORED_HOSTS:
        return True
    return any(host.endswith("." + d) for d in IGNORED_HOSTS)


def _clean_url(raw: str) -> str:
    url = raw.strip().rstrip(".,;:!?\"'")
    if not url.startswith(("http://", "https://")):
        return ""
    return url


def normalize_direct_url(url: str) -> str:
    """Convert known share links (Dropbox, Google Drive) into direct-download URLs."""
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()

    if host.endswith("dropbox.com"):
        qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        qs["dl"] = ["1"]
        new_q = urllib.parse.urlencode(qs, doseq=True)
        return urllib.parse.urlunparse(parsed._replace(query=new_q))

    if host == "drive.google.com":
        m = re.search(r"/file/d/([a-zA-Z0-9_-]+)", parsed.path)
        if m:
            return f"https://drive.google.com/uc?export=download&id={m.group(1)}"
        qs = urllib.parse.parse_qs(parsed.query)
        if "id" in qs and qs["id"]:
            return f"https://drive.google.com/uc?export=download&id={qs['id'][0]}"

    return url


def classify_download_url(url: str) -> tuple[str, str, bool]:
    """Return (download_kind, provider_label, direct_downloadable) for a candidate URL."""
    url = _clean_url(url)
    if not url:
        return "none", "", False

    host = _normalize_host(url)
    if _is_ignored_host(host):
        return "none", "", False

    path_lower = urllib.parse.urlparse(url).path.lower()
    if any(path_lower.endswith(ext) for ext in (".mp3", ".wav", ".flac", ".m4a", ".aiff", ".zip")):
        direct_label = _match_domain(host, DIRECT_FILE_HOSTS) or host
        return "direct_file", direct_label, True

    direct_label = _match_domain(host, DIRECT_FILE_HOSTS)
    if direct_label:
        # Dropbox / Google Drive file links (skip folder-only links for direct auto-download)
        if direct_label == "Dropbox" and ("/s/" in path_lower or "/scl/fi/" in path_lower):
            return "direct_file", "Dropbox", True
        if direct_label == "Google Drive" and ("/file/d/" in path_lower or "id=" in url):
            return "direct_file", "Google Drive", True
        return "gate", direct_label, False

    gate_label = _match_domain(host, GATE_HOSTS)
    if gate_label:
        return "gate", gate_label, False

    return "none", "", False


def extract_candidate_links(raw_track: dict[str, Any]) -> list[dict[str, Any]]:
    """Extract ordered download link candidates from SoundCloud track metadata."""
    candidates: list[dict[str, Any]] = []
    seen: set[str] = set()

    # 1. SoundCloud official Free Download
    if raw_track.get("downloadable") and raw_track.get("has_downloads_left", True):
        sc_url = raw_track.get("permalink_url") or ""
        candidates.append({
            "kind": "soundcloud_direct",
            "provider": "SoundCloud Free Download",
            "url": sc_url,
            "direct_downloadable": True,
            "priority": 0,
        })
        if sc_url:
            seen.add(sc_url)

    def _add(raw_url: str | None, base_prio: int) -> None:
        if not raw_url:
            return
        url = _clean_url(raw_url)
        if not url or url in seen:
            return
        kind, provider, direct = classify_download_url(url)
        if kind == "none":
            return
        seen.add(url)
        # Prefer direct files and Hypeddit over generic link hubs
        prio = base_prio
        if kind == "direct_file":
            prio -= 2
        elif provider == "Hypeddit":
            prio -= 1
        candidates.append({
            "kind": kind,
            "provider": provider,
            "url": url,
            "direct_downloadable": direct,
            "priority": prio,
        })

    # 2. purchase_url (where DJs put Hypeddit / Dropbox / Free Download links)
    _add(raw_track.get("purchase_url"), 10)

    # 3. URLs inside track description
    desc = raw_track.get("description") or ""
    for m in URL_RE.findall(desc):
        _add(m, 20)

    candidates.sort(key=lambda c: c["priority"])
    return candidates


def verify_url_alive(url: str, *, kind: str = "gate", timeout: float = 5.0) -> tuple[bool, int | None, str]:
    """Perform a lightweight, non-bypassing liveness check on a download URL.

    Returns (is_alive, http_status, final_url).
    """
    check_url = normalize_direct_url(url) if kind == "direct_file" else url
    try:
        # Use GET with stream=True and read at most 8 KB to check both status & dead-gate pages
        resp = _HTTP.get(
            check_url,
            timeout=(3.5, timeout),
            allow_redirects=True,
            stream=True,
            headers={"Range": "bytes=0-8191"},
        )
        status = resp.status_code
        final_url = resp.url or check_url
        ctype = (resp.headers.get("content-type") or "").lower()

        snippet = b""
        try:
            for chunk in resp.iter_content(chunk_size=4096):
                snippet += chunk
                if len(snippet) >= 8192:
                    break
        finally:
            resp.close()

        # 403 on Cloudflare-protected pages can still mean a live gate page in browser,
        # whereas 404 / 410 / 5xx are definitively broken.
        if status in (404, 410) or status >= 500:
            return False, status, final_url

        if kind == "direct_file":
            # Verify it didn't redirect to a dead Dropbox/Drive error page
            if status in (200, 206):
                if "text/html" in ctype:
                    txt = snippet.decode("utf-8", errors="ignore").lower()
                    if any(bad in txt for bad in ("file was deleted", "doesn't exist", "page not found", "404")):
                        return False, 404, final_url
                return True, status, final_url
            return False, status, final_url

        # For gate hosts (Hypeddit, PumpYourSound, ToneDen, Bandcamp, etc.)
        if status in (200, 206, 301, 302):
            txt = snippet.decode("utf-8", errors="ignore").lower()
            dead_markers = (
                "page not found",
                "this link has expired",
                "gate is no longer active",
                "track not found",
                "sorry, this page isn",
                "nothing here",
                "transfer expired",
            )
            if any(m in txt for m in dead_markers):
                return False, 404, final_url
            return True, status, final_url

        # Some hosts return 403/405 to automated HEAD/GET while working fine in browser
        if status in (403, 405, 429):
            return True, status, final_url

        return False, status, final_url
    except requests.RequestException as exc:
        LOG.debug("URL verification failed for %s: %s", url, exc)
        return False, None, url


def get_client_id(force_refresh: bool = False) -> str:
    """Discover and cache SoundCloud's public web client_id."""
    global _CACHED_CLIENT_ID, _CACHED_CLIENT_TS

    with _CLIENT_ID_LOCK:
        now = time.time()
        if not force_refresh and _CACHED_CLIENT_ID and (now - _CACHED_CLIENT_TS) < _CLIENT_ID_TTL:
            return _CACHED_CLIENT_ID

        resp = None
        last_exc: Exception | None = None
        for _ in range(2):
            try:
                resp = _HTTP.get("https://soundcloud.com/discover", timeout=(12, 15))
                resp.raise_for_status()
                break
            except requests.RequestException as exc:
                last_exc = exc
                time.sleep(0.6)
        if resp is None:
            raise RuntimeError(f"Could not connect to SoundCloud: {last_exc}")
        scripts = re.findall(r'src="(https://a-v2\.sndcdn\.com/assets/[^"]+\.js)"', resp.text)
        for script_url in reversed(scripts):
            try:
                js = _HTTP.get(script_url, timeout=(10, 15)).text
            except requests.RequestException:
                continue
            m = re.search(r'client_id\s*:\s*"([a-zA-Z0-9]{20,40})"', js)
            if m:
                _CACHED_CLIENT_ID = m.group(1)
                _CACHED_CLIENT_TS = now
                LOG.info("Fetched SoundCloud public client_id")
                return _CACHED_CLIENT_ID

        raise RuntimeError("Could not obtain SoundCloud public client_id")


def _sc_get_json(url: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    client_id = get_client_id()
    p = dict(params or {})
    p["client_id"] = client_id
    resp = _HTTP.get(url, params=p, timeout=(6, 12))
    if resp.status_code in (401, 403):
        client_id = get_client_id(force_refresh=True)
        p["client_id"] = client_id
        resp = _HTTP.get(url, params=p, timeout=(6, 12))
    resp.raise_for_status()
    return resp.json()


def _best_artwork(raw_track: dict[str, Any]) -> str | None:
    art = raw_track.get("artwork_url") or (raw_track.get("user") or {}).get("avatar_url")
    if not art:
        return None
    return art.replace("-large.", "-t300x300.")


def _has_streamable_preview(raw_track: dict[str, Any]) -> bool:
    tcs = (raw_track.get("media") or {}).get("transcodings") or []
    return any(
        (tc.get("format") or {}).get("protocol") in ("progressive", "hls")
        and tc.get("url")
        for tc in tcs
    )


def _build_and_verify_track(raw_track: dict[str, Any], verify_links: bool = True) -> SoundCloudTrack:
    user = raw_track.get("user") or {}
    artist = str(user.get("username") or "").strip()
    title = str(raw_track.get("title") or "").strip()
    duration_sec = int(round((raw_track.get("duration") or 0) / 1000))

    track = SoundCloudTrack(
        track_id=int(raw_track.get("id") or 0),
        title=title,
        artist=artist,
        permalink_url=str(raw_track.get("permalink_url") or ""),
        artwork_url=_best_artwork(raw_track),
        duration_sec=duration_sec,
        playback_count=int(raw_track.get("playback_count") or 0),
        likes_count=int(raw_track.get("likes_count") or 0),
        genre=str(raw_track.get("genre") or ""),
        created_at=str(raw_track.get("created_at") or ""),
        has_preview=_has_streamable_preview(raw_track),
    )

    candidates = extract_candidate_links(raw_track)
    if not candidates:
        return track

    verified_links: list[dict[str, Any]] = []
    chosen: dict[str, Any] | None = None

    for cand in candidates:
        if cand["kind"] == "soundcloud_direct":
            entry = {**cand, "verified": True, "http_status": 200}
            verified_links.append(entry)
            if chosen is None:
                chosen = entry
            continue

        if verify_links:
            alive, code, final_url = verify_url_alive(cand["url"], kind=cand["kind"])
            # If a direct host responded with HTML instead of a raw file, treat as verified gate
            direct_ok = cand["direct_downloadable"] and alive
            entry = {
                **cand,
                "url": cand["url"],
                "final_url": final_url,
                "verified": alive,
                "http_status": code,
                "direct_downloadable": direct_ok,
            }
        else:
            entry = {**cand, "verified": True, "http_status": None}

        verified_links.append(entry)
        if entry["verified"] and chosen is None:
            chosen = entry
            break  # Stop checking lower-priority links once the best one is verified alive

    track.all_links = verified_links
    if chosen:
        track.download_kind = chosen["kind"]
        track.download_provider = chosen["provider"]
        track.download_url = chosen["url"]
        track.direct_downloadable = bool(chosen["direct_downloadable"])
        track.verified = True
        track.http_status = chosen.get("http_status")
        track.download_status = "direct" if track.direct_downloadable else "gate_verified"
    else:
        first = verified_links[0]
        track.download_kind = first["kind"]
        track.download_provider = first["provider"]
        track.download_url = first["url"]
        track.direct_downloadable = False
        track.verified = False
        track.http_status = first.get("http_status")
        track.download_status = "broken"

    return track


def search_mashups(
    query: str,
    *,
    style: str = "mashup",
    only_with_download: bool = True,
    max_duration_sec: int = 540,
    min_duration_sec: int = 60,
    limit: int = 18,
    verify_links: bool = True,
) -> dict[str, Any]:
    """Search SoundCloud for mashups/edits and verify download links in parallel."""
    q = query.strip()
    if not q:
        return {"query": "", "effective_query": "", "results": [], "total_scanned": 0}

    style_clean = (style or "").strip().lower()
    style_keywords = {
        "mashup": "mashup",
        "edit": "edit",
        "afro": "afro house remix",
        "remix": "remix",
        "bootleg": "bootleg",
        "raw": "",
    }
    suffix = style_keywords.get(style_clean, style_clean)
    effective_query = q
    if suffix and suffix.split()[0] not in q.lower():
        effective_query = f"{q} {suffix}"

    # Fetch extra candidates so filtering by duration + verified downloads still yields a rich list
    fetch_limit = min(40, max(limit * 2, 24))
    data = _sc_get_json(
        "https://api-v2.soundcloud.com/search/tracks",
        params={"q": effective_query, "limit": fetch_limit},
    )
    raw_items = data.get("collection") or []

    # Filter out DJ sets (> max_duration) and tiny snippets (< min_duration)
    filtered_raw: list[dict[str, Any]] = []
    for item in raw_items:
        if item.get("kind") != "track":
            continue
        dur_s = int(round((item.get("duration") or 0) / 1000))
        if min_duration_sec and dur_s < min_duration_sec:
            continue
        if max_duration_sec and dur_s > max_duration_sec:
            continue
        filtered_raw.append(item)

    with ThreadPoolExecutor(max_workers=8) as pool:
        checked = list(pool.map(lambda r: _build_and_verify_track(r, verify_links=verify_links), filtered_raw))

    if only_with_download:
        results = [t for t in checked if t.verified and t.download_status in ("direct", "gate_verified")]
    else:
        results = checked

    # Sort: direct auto-download first, then Hypeddit/verified gates, then by engagement (likes + plays)
    def _sort_key(t: SoundCloudTrack) -> tuple[int, int, int]:
        if t.download_status == "direct":
            tier = 0
        elif t.download_status == "gate_verified" and t.download_provider == "Hypeddit":
            tier = 1
        elif t.download_status == "gate_verified":
            tier = 2
        elif t.download_status == "broken":
            tier = 3
        else:
            tier = 4
        return (tier, -t.likes_count, -t.playback_count)

    results.sort(key=_sort_key)
    results = results[:limit]

    direct_n = sum(1 for t in results if t.download_status == "direct")
    gate_n = sum(1 for t in results if t.download_status == "gate_verified")
    broken_n = sum(1 for t in checked if t.download_status == "broken")

    return {
        "query": q,
        "effective_query": effective_query,
        "total_scanned": len(filtered_raw),
        "verified_count": direct_n + gate_n,
        "direct_count": direct_n,
        "gate_count": gate_n,
        "broken_count": broken_n,
        "results": [t.to_dict() for t in results],
    }


def resolve_preview_stream(track_id: int) -> tuple[str, str]:
    """Return (protocol, resolved_media_url) for SoundCloud preview playback."""
    raw = _sc_get_json(f"https://api-v2.soundcloud.com/tracks/{track_id}")
    transcodings = (raw.get("media") or {}).get("transcodings") or []
    if not transcodings:
        raise ValueError("No preview stream available for this track")

    # Prefer progressive MP3 first (instant native seekable stream), then HLS
    prog = next(
        (tc for tc in transcodings if (tc.get("format") or {}).get("protocol") == "progressive"),
        None,
    )
    chosen = prog or next(
        (tc for tc in transcodings if (tc.get("format") or {}).get("protocol") == "hls"),
        None,
    )
    if not chosen or not chosen.get("url"):
        raise ValueError("No supported stream format found")

    proto = (chosen.get("format") or {}).get("protocol") or "hls"
    resolved = _sc_get_json(chosen["url"])
    media_url = resolved.get("url")
    if not media_url:
        raise ValueError("Stream URL could not be resolved")
    return proto, media_url


def stream_preview_mp3(track_id: int) -> Iterator[bytes]:
    """Yield MP3 audio bytes for instant browser preview (progressive or HLS→MP3)."""
    proto, media_url = resolve_preview_stream(track_id)
    if proto == "progressive":
        with _HTTP.get(media_url, stream=True, timeout=(6, 20)) as resp:
            resp.raise_for_status()
            for chunk in resp.iter_content(chunk_size=16384):
                if chunk:
                    yield chunk
        return

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to preview HLS SoundCloud tracks")

    proc = subprocess.Popen(
        [
            ffmpeg,
            "-v", "error",
            "-i", media_url,
            "-f", "mp3",
            "-c:a", "libmp3lame",
            "-b:a", "128k",
            "pipe:1",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    try:
        assert proc.stdout is not None
        while True:
            chunk = proc.stdout.read(16384)
            if not chunk:
                break
            yield chunk
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proc.kill()


def _detect_audio_ext(content_type: str, content_disp: str, url: str, head_bytes: bytes) -> str | None:
    # 1. Check filename in Content-Disposition or URL
    for src in (content_disp, urllib.parse.urlparse(url).path):
        m = re.search(r"\.(mp3|wav|flac|m4a|aiff|aif|ogg|opus|aac|zip)(?:[\"';?\s]|$)", src, re.IGNORECASE)
        if m:
            return "." + m.group(1).lower()

    # 2. Check magic bytes
    if head_bytes.startswith(b"ID3") or head_bytes[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return ".mp3"
    if head_bytes.startswith(b"RIFF") and head_bytes[8:12] == b"WAVE":
        return ".wav"
    if head_bytes.startswith(b"fLaC"):
        return ".flac"
    if head_bytes.startswith(b"FORM") and head_bytes[8:12] in (b"AIFF", b"AIFC"):
        return ".aiff"
    if head_bytes[4:8] == b"ftyp":
        return ".m4a"
    if head_bytes.startswith(b"PK\x03\x04"):
        return ".zip"

    # 3. Fallback to content-type
    ct = content_type.lower()
    if "mpeg" in ct or "mp3" in ct:
        return ".mp3"
    if "wav" in ct:
        return ".wav"
    if "flac" in ct:
        return ".flac"
    if "mp4" in ct or "aac" in ct or "m4a" in ct:
        return ".m4a"
    if "aiff" in ct:
        return ".aiff"
    if "zip" in ct:
        return ".zip"
    return None


def _convert_to_mp3_320(src: Path, dst: Path) -> Path:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        shutil.move(str(src), str(dst))
        return dst
    subprocess.run(
        [
            ffmpeg, "-y", "-v", "error",
            "-i", str(src),
            "-codec:a", "libmp3lame",
            "-b:a", "320k",
            "-map_metadata", "0",
            str(dst),
        ],
        check=True,
        timeout=180,
    )
    return dst


def _write_basic_id3(path: Path, artist: str, title: str, artwork_url: str | None = None) -> None:
    if path.suffix.lower() != ".mp3":
        return
    try:
        from mutagen.id3 import APIC, ID3, ID3NoHeaderError, TIT2, TPE1

        try:
            tags = ID3(path)
        except ID3NoHeaderError:
            tags = ID3()

        if artist and not tags.get("TPE1"):
            tags.add(TPE1(encoding=3, text=artist))
        if title and not tags.get("TIT2"):
            tags.add(TIT2(encoding=3, text=title))
        if artwork_url and not tags.getall("APIC"):
            try:
                img = _HTTP.get(artwork_url, timeout=(4, 8))
                if img.ok and img.content:
                    mime = img.headers.get("content-type", "image/jpeg").split(";")[0]
                    tags.add(APIC(encoding=3, mime=mime, type=3, desc="Cover", data=img.content))
            except Exception:
                pass
        tags.save(path)
    except Exception as exc:
        LOG.debug("Skipping ID3 tagging for %s: %s", path, exc)


def download_direct_track(
    *,
    track_id: int,
    download_kind: str,
    download_url: str,
    title: str,
    artist: str,
    dest_dir: Path,
    cfg: Config,
    artwork_url: str | None = None,
    convert_wav_to_mp3: bool = False,
) -> list[dict[str, Any]]:
    """Download a verified direct-download SoundCloud track (SC native Free Download or direct file host).

    Rejects gated pages or HTML responses rather than attempting any gate bypass.
    """
    dest_dir.mkdir(parents=True, exist_ok=True)

    if download_kind == "soundcloud_direct":
        dl_meta = _sc_get_json(f"https://api-v2.soundcloud.com/tracks/{track_id}/download")
        target_url = dl_meta.get("redirectUri")
        if not target_url:
            raise ValueError("SoundCloud direct download URI is no longer available")
    elif download_kind == "direct_file" and download_url:
        target_url = normalize_direct_url(download_url)
    else:
        raise ValueError("Track requires completing the external download gate in your browser")

    with _HTTP.get(target_url, stream=True, allow_redirects=True, timeout=(8, 60)) as resp:
        resp.raise_for_status()
        ctype = (resp.headers.get("content-type") or "").lower()
        cdisp = resp.headers.get("content-disposition") or ""

        it = resp.iter_content(chunk_size=32768)
        first_chunk = next(it, b"")
        if not first_chunk:
            raise ValueError("Downloaded file was empty")

        if "text/html" in ctype or first_chunk.lstrip().lower().startswith((b"<!doctype html", b"<html")):
            raise ValueError("This link returned a web page instead of a direct audio file — open it in your browser")

        ext = _detect_audio_ext(ctype, cdisp, resp.url or target_url, first_chunk)
        if not ext:
            raise ValueError(f"Unsupported file format ({ctype or 'unknown'})")

        clean_name = sanitize(f"{artist} - {title}" if artist and artist.lower() not in title.lower() else title, cfg)
        tmp_path = dest_dir / f".tmp_{int(time.time() * 1000)}_{clean_name}{ext}"
        try:
            with tmp_path.open("wb") as fh:
                fh.write(first_chunk)
                for chunk in it:
                    if chunk:
                        fh.write(chunk)

            imported: list[dict[str, Any]] = []
            if ext == ".zip":
                imported = _extract_audio_from_zip(tmp_path, dest_dir, cfg, convert_wav_to_mp3=convert_wav_to_mp3)
                tmp_path.unlink(missing_ok=True)
            else:
                final_ext = ".mp3" if (convert_wav_to_mp3 and ext in (".wav", ".aiff", ".aif")) else ext
                final_path = _unique_path(dest_dir / f"{clean_name}{final_ext}")
                if final_ext == ".mp3" and ext != ".mp3":
                    _convert_to_mp3_320(tmp_path, final_path)
                    tmp_path.unlink(missing_ok=True)
                else:
                    shutil.move(str(tmp_path), str(final_path))
                _write_basic_id3(final_path, artist, title, artwork_url=artwork_url)
                imported.append({
                    "name": final_path.name,
                    "path": str(final_path),
                    "size": final_path.stat().st_size,
                })
            return imported
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise


# ---------- PC Downloads Folder Inbox (Hypeddit / Browser Downloads helper) ----------


def detect_pc_downloads_dir() -> Path:
    """Detect the user's OS Downloads directory (e.g. ~/Descargas or ~/Downloads)."""
    home = Path.home()
    # Respect XDG user-dirs on Linux
    xdg_file = home / ".config" / "user-dirs.dirs"
    if xdg_file.is_file():
        try:
            text = xdg_file.read_text(encoding="utf-8", errors="ignore")
            m = re.search(r'^XDG_DOWNLOAD_DIR="(.+)"$', text, re.MULTILINE)
            if m:
                raw = m.group(1).replace("$HOME", str(home))
                p = Path(raw).expanduser()
                if p.is_dir():
                    return p.resolve()
        except OSError:
            pass

    for name in ("Downloads", "Descargas"):
        cand = home / name
        if cand.is_dir():
            return cand.resolve()
    return home.resolve()


def _unique_path(target: Path) -> Path:
    if not target.exists():
        return target
    stem = target.stem
    suffix = target.suffix
    for i in range(2, 500):
        cand = target.with_name(f"{stem} ({i}){suffix}")
        if not cand.exists():
            return cand
    return target


def _extract_audio_from_zip(
    zip_path: Path,
    dest_dir: Path,
    cfg: Config,
    *,
    convert_wav_to_mp3: bool = False,
) -> list[dict[str, Any]]:
    imported: list[dict[str, Any]] = []
    dest_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            member_name = Path(info.filename).name
            if not member_name or member_name.startswith(".") or "__MACOSX" in info.filename:
                continue
            ext = Path(member_name).suffix.lower()
            if ext not in AUDIO_EXTS:
                continue
            clean_stem = sanitize(Path(member_name).stem, cfg)
            tmp_out = dest_dir / f".tmp_zip_{int(time.time() * 1000)}_{clean_stem}{ext}"
            try:
                with zf.open(info, "r") as src_fh, tmp_out.open("wb") as dst_fh:
                    shutil.copyfileobj(src_fh, dst_fh)
                final_ext = ".mp3" if (convert_wav_to_mp3 and ext in (".wav", ".aiff", ".aif")) else ext
                final_path = _unique_path(dest_dir / f"{clean_stem}{final_ext}")
                if final_ext == ".mp3" and ext != ".mp3":
                    _convert_to_mp3_320(tmp_out, final_path)
                    tmp_out.unlink(missing_ok=True)
                else:
                    shutil.move(str(tmp_out), str(final_path))
                imported.append({
                    "name": final_path.name,
                    "path": str(final_path),
                    "size": final_path.stat().st_size,
                })
            finally:
                tmp_out.unlink(missing_ok=True)
    return imported


def scan_downloads_inbox(downloads_dir: Path | None = None, max_age_hours: float = 48.0) -> dict[str, Any]:
    """List recent audio files (and zips containing audio) in the user's PC Downloads folder."""
    dl_dir = downloads_dir or detect_pc_downloads_dir()
    now = time.time()
    cutoff = now - max_age_hours * 3600
    items: list[dict[str, Any]] = []

    if dl_dir.is_dir():
        for entry in dl_dir.iterdir():
            if not entry.is_file() or entry.name.startswith("."):
                continue
            ext = entry.suffix.lower()
            if ext not in INBOX_EXTS:
                continue
            try:
                st = entry.stat()
            except OSError:
                continue
            if st.st_size < 16_000 or st.st_mtime < cutoff:
                continue
            # For zip files, only surface ones that actually contain audio files
            audio_inside = 1
            if ext == ".zip":
                try:
                    with zipfile.ZipFile(entry, "r") as zf:
                        audio_inside = sum(
                            1 for info in zf.infolist()
                            if not info.is_dir()
                            and "__MACOSX" not in info.filename
                            and not Path(info.filename).name.startswith(".")
                            and Path(info.filename).suffix.lower() in AUDIO_EXTS
                        )
                    if audio_inside == 0:
                        continue
                except Exception:
                    continue

            items.append({
                "name": entry.name,
                "path": str(entry),
                "ext": ext.lstrip("."),
                "size": st.st_size,
                "mtime": st.st_mtime,
                "age_sec": max(0, int(now - st.st_mtime)),
                "audio_count": audio_inside,
            })

    items.sort(key=lambda x: x["mtime"], reverse=True)
    return {
        "downloads_dir": str(dl_dir),
        "count": len(items),
        "files": items[:30],
    }


def import_from_downloads(
    filename: str,
    dest_dir: Path,
    cfg: Config,
    *,
    downloads_dir: Path | None = None,
    convert_wav_to_mp3: bool = False,
    move_file: bool = True,
) -> list[dict[str, Any]]:
    """Move/copy an audio file (or audio ZIP) from PC Downloads into the chosen music folder."""
    if not filename or "/" in filename or "\\" in filename or filename in (".", ".."):
        raise ValueError("Invalid filename")

    dl_dir = (downloads_dir or detect_pc_downloads_dir()).resolve()
    src = (dl_dir / filename).resolve()
    if not str(src).startswith(str(dl_dir)) or not src.is_file():
        raise FileNotFoundError(f"File not found in Downloads: {filename}")

    ext = src.suffix.lower()
    if ext not in INBOX_EXTS:
        raise ValueError(f"Unsupported file type: {ext}")

    dest_dir.mkdir(parents=True, exist_ok=True)

    if ext == ".zip":
        imported = _extract_audio_from_zip(src, dest_dir, cfg, convert_wav_to_mp3=convert_wav_to_mp3)
        if not imported:
            raise ValueError("No audio files found inside ZIP archive")
        if move_file:
            src.unlink(missing_ok=True)
        return imported

    clean_stem = sanitize(src.stem, cfg)
    final_ext = ".mp3" if (convert_wav_to_mp3 and ext in (".wav", ".aiff", ".aif")) else ext
    final_path = _unique_path(dest_dir / f"{clean_stem}{final_ext}")

    if final_ext == ".mp3" and ext != ".mp3":
        _convert_to_mp3_320(src, final_path)
        if move_file:
            src.unlink(missing_ok=True)
    elif move_file:
        shutil.move(str(src), str(final_path))
    else:
        shutil.copy2(str(src), str(final_path))

    return [{
        "name": final_path.name,
        "path": str(final_path),
        "size": final_path.stat().st_size,
    }]
