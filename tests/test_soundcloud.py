"""Tests for SoundCloud mashup discovery, download-link classification, and Downloads inbox."""

from __future__ import annotations

import zipfile
from pathlib import Path

import pytest

from tidownloader import soundcloud
from tidownloader.config import Config
from tidownloader.web.server import create_app


def test_classify_download_urls():
    assert soundcloud.classify_download_url("https://hypeddit.com/samurubio/mashup") == ("gate", "Hypeddit", False)
    assert soundcloud.classify_download_url("https://pumpyoursound.com/f/dj/track/123") == ("gate", "PumpYourSound", False)
    assert soundcloud.classify_download_url("https://www.dropbox.com/s/abc123/Track.mp3?dl=0") == ("direct_file", "Dropbox", True)
    assert soundcloud.classify_download_url("https://drive.google.com/file/d/1AbCdEfGh/view") == ("direct_file", "Google Drive", True)
    assert soundcloud.classify_download_url("https://instagram.com/some_dj") == ("none", "", False)
    assert soundcloud.classify_download_url("https://www.youtube.com/watch?v=12345") == ("none", "", False)


def test_normalize_direct_url():
    assert "dl=1" in soundcloud.normalize_direct_url("https://www.dropbox.com/s/xyz/song.mp3?dl=0")
    assert soundcloud.normalize_direct_url(
        "https://drive.google.com/file/d/1XyZ_999/view?usp=sharing"
    ) == "https://drive.google.com/uc?export=download&id=1XyZ_999"


def test_extract_candidate_links_priority():
    raw = {
        "downloadable": True,
        "has_downloads_left": True,
        "permalink_url": "https://soundcloud.com/dj/test-mashup",
        "purchase_url": "https://hypeddit.com/dj/test",
        "description": "Follow me https://instagram.com/dj DL: https://www.dropbox.com/s/a/b.mp3?dl=0",
    }
    cands = soundcloud.extract_candidate_links(raw)
    assert cands[0]["kind"] == "soundcloud_direct"
    assert cands[0]["direct_downloadable"] is True
    kinds = [c["provider"] for c in cands]
    assert "Hypeddit" in kinds
    assert "Dropbox" in kinds
    assert all("instagram" not in c["url"] for c in cands)


def test_inbox_scan_and_import_audio_and_zip(tmp_path: Path):
    dl_dir = tmp_path / "Downloads"
    music_dir = tmp_path / "Music"
    dl_dir.mkdir()
    music_dir.mkdir()

    # Fake MP3 (>16KB) and ZIP containing an MP3 + ignored txt
    mp3 = dl_dir / "Estopa x Ingrosso (Mashup).mp3"
    mp3.write_bytes(b"ID3" + b"\x00" * 20_000)

    zp = dl_dir / "Pack_Mashups.zip"
    with zipfile.ZipFile(zp, "w") as zf:
        zf.writestr("Fito x Avicii.mp3", b"ID3" + b"\x00" * 18_000)
        zf.writestr("README.txt", "hello")

    # Small file should be ignored
    (dl_dir / "tiny.mp3").write_bytes(b"ID3")

    scanned = soundcloud.scan_downloads_inbox(downloads_dir=dl_dir)
    names = [f["name"] for f in scanned["files"]]
    assert "Estopa x Ingrosso (Mashup).mp3" in names
    assert "Pack_Mashups.zip" in names
    assert "tiny.mp3" not in names

    cfg = Config(download_path=str(music_dir))
    imp1 = soundcloud.import_from_downloads("Estopa x Ingrosso (Mashup).mp3", music_dir, cfg, downloads_dir=dl_dir)
    assert len(imp1) == 1
    assert (music_dir / imp1[0]["name"]).is_file()
    assert not mp3.exists()

    imp2 = soundcloud.import_from_downloads("Pack_Mashups.zip", music_dir, cfg, downloads_dir=dl_dir)
    assert len(imp2) == 1
    assert imp2[0]["name"].endswith(".mp3")
    assert not zp.exists()


def test_web_soundcloud_endpoints(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    dl = tmp_path / "Music"
    app, worker = create_app(
        download_dir=dl,
        queue_db=tmp_path / "queue.db",
        session_dir=tmp_path / "session",
        config_path=tmp_path / "config.json",
        force_download_dir=True,
    )
    try:
        client = app.test_client()

        monkeypatch.setattr(
            soundcloud,
            "search_mashups",
            lambda q, **kw: {
                "query": q,
                "effective_query": f"{q} mashup",
                "total_scanned": 5,
                "verified_count": 1,
                "direct_count": 0,
                "gate_count": 1,
                "broken_count": 1,
                "results": [
                    {
                        "track_id": 123,
                        "title": "Estopa x Ingrosso",
                        "artist": "Samu Rubio",
                        "permalink_url": "https://soundcloud.com/samurubio/test",
                        "download_status": "gate_verified",
                        "download_kind": "gate",
                        "download_provider": "Hypeddit",
                        "download_url": "https://hypeddit.com/test",
                        "direct_downloadable": False,
                        "verified": True,
                        "has_preview": True,
                    }
                ],
            },
        )

        r = client.get("/api/soundcloud/search?q=Estopa&style=mashup")
        assert r.status_code == 200
        data = r.get_json()
        assert data["verified_count"] == 1
        assert data["results"][0]["download_provider"] == "Hypeddit"

        # Gated download rejected cleanly with 400 (no gate bypass)
        r_dl = client.post(
            "/api/soundcloud/download",
            json={
                "track_id": 123,
                "download_kind": "gate",
                "download_url": "https://hypeddit.com/test",
                "title": "Estopa x Ingrosso",
            },
        )
        assert r_dl.status_code == 400

        # Inbox endpoint works
        r_in = client.get("/api/soundcloud/inbox")
        assert r_in.status_code == 200
        assert "downloads_dir" in r_in.get_json()
    finally:
        worker.stop()
