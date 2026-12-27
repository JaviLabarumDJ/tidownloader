"""Tests for tracklist parsing, scoring, PC folder APIs, and tracklist web/queue flow."""

from __future__ import annotations

import io
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from tidownloader.api import TrackInfo
from tidownloader.config import ConfigStore, default_music_dir
from tidownloader.tracklist import (
    match_line,
    parse_line,
    parse_tracklist_text,
    resolve_tracklist,
    score_candidate,
)
from tidownloader.web import create_app
from tidownloader.web.queue import JobQueue, Worker


USER_SAMPLE_TRACKLIST = """
Aaron Sevilla & Laura Gallego – Como Yo Te Amo
HUGEL & SOLTO (FR) – Jamaican (Bam Bam)
HUGEL, Yorghaki & Alleh – una noche con hugel
PAUZA & Flagrant Drvms – Bueno Pa Bailar (Extended Mix)
Eran Hersh, Aycond & NOTHANKYOU – Sambei (Extended Mix)
Drake – One Dance (Dennis Gnew X Byas Afro House Remix)
"""


def _fake_track(
    tid: int,
    name: str,
    artists: list[str],
    version: str = "",
    album: str = "Single",
    duration: int = 240,
    audio_quality: str = "LOSSLESS",
    available: bool = True,
):
    return SimpleNamespace(
        id=tid,
        name=name,
        version=version,
        artists=[SimpleNamespace(name=a) for a in artists],
        artist=SimpleNamespace(name=artists[0]) if artists else None,
        album=SimpleNamespace(name=album, cover="cover-uuid"),
        duration=duration,
        audio_quality=audio_quality,
        explicit=False,
        available=available,
        allow_streaming=available,
    )


# ---------- Parsing tests ----------


def test_parse_user_sample_tracklist():
    parsed = parse_tracklist_text(USER_SAMPLE_TRACKLIST)
    assert len(parsed) == 6

    assert parsed[0].artists == ["Aaron Sevilla", "Laura Gallego"]
    assert parsed[0].base_title == "Como Yo Te Amo"
    assert parsed[0].version_hint == ""

    # Country code "(FR)" stripped from artist, "(Bam Bam)" kept in base_title
    assert parsed[1].artists == ["HUGEL", "SOLTO"]
    assert parsed[1].base_title == "Jamaican (Bam Bam)"
    assert parsed[1].version_hint == ""

    assert parsed[2].artists == ["HUGEL", "Yorghaki", "Alleh"]
    assert parsed[2].base_title == "una noche con hugel"

    assert parsed[3].artists == ["PAUZA", "Flagrant Drvms"]
    assert parsed[3].base_title == "Bueno Pa Bailar"
    assert parsed[3].version_hint == "Extended Mix"

    assert parsed[4].artists == ["Eran Hersh", "Aycond", "NOTHANKYOU"]
    assert parsed[4].base_title == "Sambei"
    assert parsed[4].version_hint == "Extended Mix"

    assert parsed[5].artists == ["Drake"]
    assert parsed[5].base_title == "One Dance"
    assert "Afro House Remix" in parsed[5].version_hint


def test_parse_numbered_timestamps_m3u_and_csv():
    text = """
    # Comment ignored
    01. [00:05:12] Artist A - Song One
    2) Artist B – Song Two (Club Mix)
    #EXTINF:215,Artist C - Song Three
    /local/path/Artist C - Song Three.mp3
    """
    parsed = parse_tracklist_text(text)
    assert len(parsed) == 3
    assert parsed[0].artists == ["Artist A"]
    assert parsed[0].base_title == "Song One"
    assert parsed[1].version_hint == "Club Mix"
    assert parsed[2].artists == ["Artist C"]
    assert parsed[2].base_title == "Song Three"

    csv_text = "Artist,Title\nHUGEL,Jamaican (Bam Bam)\nPAUZA,Bueno Pa Bailar (Extended Mix)\n"
    csv_parsed = parse_tracklist_text(csv_text, filename="set.csv")
    assert len(csv_parsed) == 2
    assert csv_parsed[0].artists == ["HUGEL"]
    assert csv_parsed[1].version_hint == "Extended Mix"


# ---------- Scoring & matching tests ----------


def test_scoring_prefers_extended_mix_over_radio_edit():
    pl = parse_line("PAUZA & Flagrant Drvms – Bueno Pa Bailar (Extended Mix)")
    assert pl is not None
    ext = _fake_track(101, "Bueno Pa Bailar", ["PAUZA", "Flagrant Drvms"], version="Extended Mix", duration=340)
    radio = _fake_track(102, "Bueno Pa Bailar", ["PAUZA", "Flagrant Drvms"], version="Radio Edit", duration=180)
    karaoke = _fake_track(103, "Bueno Pa Bailar (Karaoke Version)", ["Karaoke Stars"], duration=200)

    s_ext = score_candidate(pl, ext)
    s_radio = score_candidate(pl, radio)
    s_karaoke = score_candidate(pl, karaoke)

    assert s_ext > s_radio
    assert s_ext >= 90
    assert s_karaoke < 50


def test_match_line_uses_fallback_queries_and_ranks_best():
    pl = parse_line("Eran Hersh, Aycond & NOTHANKYOU – Sambei (Extended Mix)")
    assert pl is not None

    best_track = _fake_track(555, "Sambei", ["Eran Hersh", "Aycord", "NOTHANKYOU"], version="Extended Mix", duration=360)
    alt_track = _fake_track(556, "Sambei", ["Eran Hersh", "Aycord", "NOTHANKYOU"], version="Radio Edit", duration=190)

    session = MagicMock()
    # First query (with typo "Aycond") returns empty; second query (first artist + title) returns matches
    def fake_search(q, **kwargs):
        if "Aycond" in q:
            return {"tracks": []}
        return {"tracks": [alt_track, best_track]}

    session.search.side_effect = fake_search
    res = match_line(session, pl)
    assert res.status == "matched"
    assert res.best is not None
    assert res.best.track_id == 555
    assert res.best.score >= 85
    assert len(res.alternatives) == 1
    assert res.alternatives[0].track_id == 556


def test_resolve_tracklist_handles_multiple_lines():
    lines = parse_tracklist_text(USER_SAMPLE_TRACKLIST)
    session = MagicMock()

    def fake_search(q, **kwargs):
        ql = q.lower()
        if "como yo te amo" in ql:
            return {"tracks": [_fake_track(1, "Como Yo Te Amo", ["Aaron Sevilla", "Laura Gallego"])]}
        if "jamaican" in ql:
            return {"tracks": [_fake_track(2, "Jamaican (Bam Bam)", ["HUGEL", "SOLTO"])]}
        if "una noche" in ql:
            return {"tracks": [_fake_track(3, "Una Noche Con HUGEL", ["HUGEL", "Yorghaki", "Alleh"])]}
        if "bueno pa bailar" in ql:
            return {"tracks": [_fake_track(4, "Bueno Pa Bailar", ["PAUZA", "Flagrant Drvms"], version="Extended Mix")]}
        if "sambei" in ql:
            return {"tracks": [_fake_track(5, "Sambei", ["Eran Hersh", "Aycord", "NOTHANKYOU"], version="Extended Mix")]}
        return {"tracks": []}

    session.search.side_effect = fake_search
    results = resolve_tracklist(session, lines, max_workers=3)
    assert len(results) == 6
    assert [r.best.track_id if r.best else None for r in results] == [1, 2, 3, 4, 5, None]
    assert all(r.status == "matched" for r in results[:5])
    assert results[5].status == "not_found"


# ---------- Web API & PC Folder Browser tests ----------


@pytest.fixture
def web_client(tmp_path):
    download_dir = tmp_path / "pc_music"
    queue_db = tmp_path / "data" / "queue.db"
    session_dir = tmp_path / "data" / "session"
    config_path = tmp_path / "data" / "config.json"
    app, worker = create_app(download_dir, queue_db, session_dir, config_path)
    app.config["TESTING"] = True
    yield app.test_client(), download_dir, config_path
    worker.stop()


def test_create_app_preserves_saved_download_path(tmp_path):
    default_dl = tmp_path / "default_dl"
    custom_dl = tmp_path / "my_pc_music"
    custom_dl.mkdir()
    config_path = tmp_path / "data" / "config.json"
    store = ConfigStore(config_path)
    store.update({"download_path": str(custom_dl), "quality": "flac"})

    app, worker = create_app(
        default_dl,
        tmp_path / "data" / "queue.db",
        tmp_path / "data" / "session",
        config_path,
    )
    try:
        res = app.test_client().get("/api/settings").get_json()
        assert res["settings"]["download_path"] == str(custom_dl)
        assert res["settings"]["quality"] == "flac"
    finally:
        worker.stop()


def test_fs_presets_browse_and_mkdir(web_client):
    client, dl_dir, _ = web_client
    (dl_dir / "Afro House").mkdir()
    (dl_dir / "sample.mp3").write_bytes(b"mp3")

    res = client.get("/api/fs/presets")
    assert res.status_code == 200
    data = res.get_json()
    assert data["current"] == str(dl_dir)
    assert data["status"]["writable"] is True

    browse = client.get(f"/api/fs/browse?path={dl_dir}")
    assert browse.status_code == 200
    bdata = browse.get_json()
    assert bdata["path"] == str(dl_dir.resolve())
    assert bdata["audio_count"] == 1
    assert any(d["name"] == "Afro House" for d in bdata["dirs"])

    mk = client.post("/api/fs/mkdir", json={"parent": str(dl_dir), "name": "New DJ Set"})
    assert mk.status_code == 201
    assert (dl_dir / "New DJ Set").is_dir()

    bad = client.post("/api/fs/mkdir", json={"parent": str(dl_dir), "name": "../escape"})
    assert bad.status_code == 400


def test_tracklist_resolve_and_enqueue_endpoints(web_client, monkeypatch):
    client, dl_dir, _ = web_client
    from tidownloader.web import server as srv

    fake_session = MagicMock()
    fake_session.check_login.return_value = True
    fake_session.search.return_value = {
        "tracks": [_fake_track(777, "Jamaican (Bam Bam)", ["HUGEL", "SOLTO"])]
    }
    monkeypatch.setattr(srv.auth, "load_session", lambda: fake_session)

    # 1. Resolve via uploaded .txt file
    res = client.post(
        "/api/tracklist/resolve",
        data={
            "file": (io.BytesIO("HUGEL & SOLTO (FR) – Jamaican (Bam Bam)\n".encode("utf-8")), "set.txt"),
        },
        content_type="multipart/form-data",
    )
    assert res.status_code == 200
    rdata = res.get_json()
    assert rdata["total"] == 1
    assert rdata["matched"] == 1
    assert rdata["items"][0]["best"]["track_id"] == 777

    # 2. Enqueue matched tracks into a custom subfolder inside the PC music folder
    enq = client.post(
        "/api/tracklist/enqueue",
        json={
            "name": "Afro Set",
            "tracks": [{"track_id": 777, "title": "Jamaican (Bam Bam)", "artists": ["HUGEL", "SOLTO"]}],
            "quality": "mp3_320",
            "subfolder": "Afro Set",
            "flat": True,
        },
    )
    assert enq.status_code == 201
    job = enq.get_json()
    assert job["name"] == "Afro Set"
    assert job["total_tracks"] == 1
    assert job["output_dir"] == str(dl_dir / "Afro Set")
    assert job["url"].startswith("tracklist://flat/")

    # 3. Inline single-row re-search endpoint
    re_res = client.post("/api/tracklist/resolve-one", json={"query": "HUGEL - Jamaican", "line_number": 2})
    assert re_res.status_code == 200
    assert re_res.get_json()["best"]["track_id"] == 777

    # 4. Inline audio playback (?play=1) sets inline Content-Disposition (not attachment)
    audio_f = dl_dir / "preview.mp3"
    audio_f.write_bytes(b"ID3fake")
    play_res = client.get("/api/files/preview.mp3?play=1")
    assert play_res.status_code == 200
    assert "attachment" not in (play_res.headers.get("Content-Disposition") or "")

    # 5. Clear completed downloads endpoint works cleanly
    clr = client.delete("/api/downloads/completed")
    assert clr.status_code == 200
    assert clr.get_json()["ok"] is True


def test_tracklist_resolve_no_200_line_cap(web_client, monkeypatch):
    """Lists with >200 tracks (like a 287-track DJ set) must NOT be truncated."""
    client, _, _ = web_client
    from tidownloader.web import server as srv

    fake_session = MagicMock()
    fake_session.check_login.return_value = True
    fake_session.search.return_value = {
        "tracks": [_fake_track(900, "Track Sample", ["Artist Sample"])]
    }
    monkeypatch.setattr(srv.auth, "load_session", lambda: fake_session)

    lines = "\n".join(f"Artist {i} - Song {i}" for i in range(1, 251))
    res = client.post("/api/tracklist/resolve", json={"text": lines, "line_offset": 0})
    assert res.status_code == 200
    data = res.get_json()
    assert data["total"] == 250
    assert data["items"][0]["line_number"] == 1
    assert data["items"][-1]["line_number"] == 250


def test_worker_processes_tracklist_job_flat(tmp_path):
    download_dir = tmp_path / "pc_music" / "Afro Set"
    queue_db = tmp_path / "queue.db"
    config_path = tmp_path / "config.json"

    fake_session = MagicMock()
    fake_session.check_login.return_value = True
    fake_session.user = SimpleNamespace(username="javi")

    track_info = TrackInfo(
        track_id=777,
        title="Jamaican (Bam Bam)",
        artists=["HUGEL", "SOLTO"],
        album="Jamaican",
        album_id=10,
        cover_id="c1",
        duration=210,
        isrc="ISRC1",
        track_number=1,
        disc_number=1,
        release_date="2025-01-01",
        explicit=False,
    )

    captured_cfg = {}

    def fake_download_track(session, track, cfg, **kwargs):
        captured_cfg["download_path"] = cfg.download_path
        captured_cfg["folder_template"] = cfg.folder_template
        captured_cfg["filename_template"] = cfg.filename_template
        out = Path(cfg.download_path) / f"{track.artists[0]} - {track.title}.mp3"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(b"audio")
        return out

    with patch("tidownloader.web.queue.auth.load_session", return_value=fake_session), \
         patch("tidownloader.web.queue.api.fetch_track", return_value=track_info), \
         patch("tidownloader.web.queue.downloader.download_track", side_effect=fake_download_track):
        q = JobQueue(queue_db)
        store = ConfigStore(config_path)
        w = Worker(q, store)
        w.start()
        try:
            job = q.add_tracklist(
                "Afro Set",
                [{"track_id": 777, "title": "Jamaican (Bam Bam)", "artists": ["HUGEL", "SOLTO"]}],
                "mp3_320",
                str(download_dir),
                flat=True,
            )
            w.nudge()
            for _ in range(50):
                time.sleep(0.05)
                cur = q.get(job.id)
                if cur and cur.status in ("done", "error"):
                    break
            final = q.get(job.id)
            assert final is not None
            assert final.status == "done"
            assert final.downloaded == 1
            assert captured_cfg["download_path"] == str(download_dir)
            assert captured_cfg["folder_template"] == ""
            assert "{artist}" in captured_cfg["filename_template"]
            assert (download_dir / "HUGEL - Jamaican (Bam Bam).mp3").exists()
        finally:
            w.stop()
