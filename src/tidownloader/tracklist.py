"""Smart tracklist parser and Tidal best-match resolver.

Parses plain-text, M3U/M3U8, CSV, or TSV tracklists (e.g.
``Aaron Sevilla & Laura Gallego – Como Yo Te Amo`` or
``PAUZA & Flagrant Drvms – Bueno Pa Bailar (Extended Mix)``)
and searches Tidal with multi-stage fallback queries and fuzzy scoring
to pick the best matching track for every line.
"""

from __future__ import annotations

import csv
import io
import logging
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Callable, Optional

import tidalapi

from .api import _duration_str, _image_id, model_url

LOG = logging.getLogger("tidownloader.tracklist")

# Leading track number, bullet, or timestamp prefixes:
#   "01. ", "1) ", "01 - ", "[00:12:34] ", "12:34 - ", "- ", "• "
_LEADING_TIMESTAMP_RE = re.compile(
    r"^\s*[\[\(]?\d{1,2}:\d{2}(?::\d{2})?[\]\)]?\s*(?:[-–—|:]\s*)?"
)
_LEADING_INDEX_RE = re.compile(
    r"^\s*(?:#?\d{1,3}[\.\)\]]\s+|\d{1,3}\s+[-–—]\s+|[-•*▪▸►]\s+)"
)

# Separator between Artist and Title (preferring spaced dashes or pipe/tab).
_SEPARATOR_RE = re.compile(r"\s+(?:[–—-]|(?:\|))\s+|\t+")

# Country/region tags often appended to DJ artist names, e.g. "SOLTO (FR)", "Alex (UK)".
_COUNTRY_TAG_RE = re.compile(r"\s*[\(\[]\s*[A-Z]{2,3}\s*[\)\]]")

# Parenthetical / bracketed segments in titles, e.g. "(Extended Mix)", "(Bam Bam)".
_PARENS_RE = re.compile(r"[\(\[]([^\)\]]+)[\)\]]")

# Keywords that indicate a specific mix/version/remix rather than a title subtitle.
_MIX_KEYWORDS = {
    "extended", "mix", "remix", "edit", "radio", "club", "original", "dub",
    "vip", "bootleg", "rework", "mashup", "acoustic", "live", "instrumental",
    "acapella", "a capella", "version", "remaster", "remastered", "deluxe",
    "sped", "slowed", "reverb", "afro", "house", "tech", "techno", "minimal",
    "deep", "melodic", "tribal", "latin", "flip", "refix", "re-edit", "reedit",
    "intro", "outro", "clean", "dirty", "short", "long", "festival", "clubmix",
}

# Unwanted variant markers to penalize unless explicitly requested by the user.
_PENALTY_KEYWORDS = {
    "karaoke", "tribute", "lullaby", "ringtone", "8-bit", "8bit",
    "instrumental", "acapella", "sped up", "slowed", "nightcore",
    "piano version", "cover", "in the style of", "made famous",
}

# Artist splitter patterns: "&", ",", "feat.", "ft.", "featuring", " x ", "vs.", "+"
_ARTIST_SPLIT_RE = re.compile(
    r"\s*(?:,|&|\+|/|\bfeat\.?|\bft\.?|\bfeaturing\b|\bvs\.?|\bwith\b|\bx\b)\s*",
    re.IGNORECASE,
)

_NON_ALNUM_RE = re.compile(r"[^a-z0-9\s]+")
_MULTI_SPACE_RE = re.compile(r"\s+")


@dataclass
class ParsedLine:
    line_number: int
    raw: str
    artist: str
    artists: list[str]
    title: str
    base_title: str
    version_hint: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "line_number": self.line_number,
            "raw": self.raw,
            "artist": self.artist,
            "artists": self.artists,
            "title": self.title,
            "base_title": self.base_title,
            "version_hint": self.version_hint,
        }


@dataclass
class TrackCandidate:
    track_id: int
    title: str
    version: str
    artists: list[str]
    album: str
    duration: int
    duration_str: str
    image_id: Optional[str]
    url: str
    audio_quality: str
    explicit: bool
    available: bool
    score: int  # 0..100

    @property
    def display_title(self) -> str:
        if self.version and self.version.lower() not in self.title.lower():
            return f"{self.title} ({self.version})"
        return self.title

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": str(self.track_id),
            "track_id": self.track_id,
            "title": self.display_title,
            "raw_title": self.title,
            "version": self.version,
            "artists": self.artists,
            "artist": ", ".join(self.artists),
            "album": self.album,
            "duration": self.duration,
            "duration_str": self.duration_str,
            "image_id": self.image_id,
            "url": self.url,
            "audio_quality": self.audio_quality,
            "explicit": self.explicit,
            "available": self.available,
            "score": self.score,
        }


@dataclass
class MatchResult:
    line_number: int
    raw: str
    parsed: ParsedLine
    status: str  # "matched" | "low_confidence" | "not_found"
    best: Optional[TrackCandidate] = None
    alternatives: list[TrackCandidate] = field(default_factory=list)
    error: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "line_number": self.line_number,
            "raw": self.raw,
            "parsed": self.parsed.to_dict(),
            "status": self.status,
            "best": self.best.to_dict() if self.best else None,
            "alternatives": [c.to_dict() for c in self.alternatives],
            "error": self.error,
        }


def normalize_text(text: str) -> str:
    """Lowercase, strip accents and punctuation, collapse whitespace."""
    if not text:
        return ""
    decomposed = unicodedata.normalize("NFKD", text)
    ascii_ish = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = _NON_ALNUM_RE.sub(" ", ascii_ish.lower())
    return _MULTI_SPACE_RE.sub(" ", cleaned).strip()


def _tokenize(text: str) -> set[str]:
    norm = normalize_text(text)
    if not norm:
        return set()
    return {tok for tok in norm.split() if tok}


def _clean_artist_string(artist: str) -> str:
    """Remove trailing/inline country codes like '(FR)' from artist names."""
    cleaned = _COUNTRY_TAG_RE.sub("", artist)
    return _MULTI_SPACE_RE.sub(" ", cleaned).strip()


def _split_artists(artist_str: str) -> list[str]:
    cleaned = _clean_artist_string(artist_str)
    if not cleaned:
        return []
    parts = [p.strip() for p in _ARTIST_SPLIT_RE.split(cleaned) if p and p.strip()]
    # Deduplicate preserving order
    seen: set[str] = set()
    out: list[str] = []
    for p in parts:
        key = normalize_text(p)
        if key and key not in seen:
            seen.add(key)
            out.append(p)
    return out


def _extract_title_and_version(title: str) -> tuple[str, str]:
    """Split a title into (base_title, version_hint).

    Parentheticals containing mix/version keywords (like ``(Extended Mix)``
    or ``(Dennis Gnew X Byas Afro House Remix)``) become ``version_hint``.
    Non-mix subtitles (like ``(Bam Bam)``) remain part of ``base_title``.
    """
    version_parts: list[str] = []

    def _inspect(match: re.Match[str]) -> str:
        inner = match.group(1).strip()
        tokens = _tokenize(inner)
        if tokens & _MIX_KEYWORDS:
            version_parts.append(inner)
            return " "
        return match.group(0)

    base = _PARENS_RE.sub(_inspect, title)
    base = _MULTI_SPACE_RE.sub(" ", base).strip(" -–—")
    version = " ".join(version_parts).strip()
    return (base or title.strip()), version


def parse_line(raw: str, line_number: int = 1) -> Optional[ParsedLine]:
    """Parse a single tracklist line into artist, title, and version hint."""
    text = (raw or "").strip()
    if not text:
        return None

    # Handle M3U #EXTINF lines: "#EXTINF:210,Artist - Title"
    if text.startswith("#"):
        if text.upper().startswith("#EXTINF:"):
            _, _, after_comma = text.partition(",")
            text = after_comma.strip()
            if not text:
                return None
        else:
            return None

    # Ignore file paths inside M3U files if they look like local paths
    if text.endswith((".mp3", ".flac", ".m4a", ".wav", ".ogg", ".opus")) and ("/" in text or "\\" in text):
        text = Path(text).stem

    # Strip leading timestamps and track numbers/bullets
    text = _LEADING_TIMESTAMP_RE.sub("", text)
    text = _LEADING_INDEX_RE.sub("", text)
    text = _LEADING_TIMESTAMP_RE.sub("", text).strip()
    if not text:
        return None

    # Strip wrapping quotes if any
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ('"', "'"):
        text = text[1:-1].strip()

    # Skip obvious CSV/TSV header rows
    lower_compact = normalize_text(text)
    if lower_compact in {"artist title", "artista titulo", "artista cancion", "track artist", "title artist"}:
        return None

    artist = ""
    title = text

    # Split on " – ", " — ", " - ", " | ", or tab
    m = _SEPARATOR_RE.search(text)
    if m:
        artist = text[: m.start()].strip()
        title = text[m.end() :].strip()
    elif "–" in text:
        left, _, right = text.partition("–")
        artist, title = left.strip(), right.strip()
    elif "—" in text:
        left, _, right = text.partition("—")
        artist, title = left.strip(), right.strip()

    # Clean up artist & split into individual artists
    artist_clean = _clean_artist_string(artist)
    artists = _split_artists(artist_clean) if artist_clean else []
    base_title, version_hint = _extract_title_and_version(title)

    return ParsedLine(
        line_number=line_number,
        raw=raw.strip(),
        artist=artist_clean,
        artists=artists,
        title=title,
        base_title=base_title,
        version_hint=version_hint,
    )


def parse_tracklist_text(text: str, filename: str = "") -> list[ParsedLine]:
    """Parse multi-line text, CSV, TSV, or M3U tracklists into ParsedLine objects."""
    if not text or not text.strip():
        return []

    ext = Path(filename).suffix.lower() if filename else ""

    # CSV parsing when explicitly .csv and lines have comma-separated columns
    if ext == ".csv":
        lines_out: list[ParsedLine] = []
        reader = csv.reader(io.StringIO(text))
        header_cols: dict[str, int] = {}
        for idx, row in enumerate(reader, start=1):
            cells = [c.strip() for c in row if c is not None]
            if not any(cells):
                continue
            if idx == 1:
                low = [normalize_text(c) for c in cells]
                if any(k in low for k in ("artist", "artista", "title", "titulo", "track", "cancion")):
                    for ci, col in enumerate(low):
                        header_cols[col] = ci
                    continue
            if header_cols:
                a_idx = next((header_cols[k] for k in ("artist", "artista", "artists") if k in header_cols), None)
                t_idx = next((header_cols[k] for k in ("title", "titulo", "track", "cancion", "name") if k in header_cols), None)
                a_val = cells[a_idx] if (a_idx is not None and a_idx < len(cells)) else ""
                t_val = cells[t_idx] if (t_idx is not None and t_idx < len(cells)) else ""
                combined = f"{a_val} - {t_val}" if a_val and t_val else (t_val or a_val)
                parsed = parse_line(combined, line_number=idx)
            elif len(cells) >= 2 and not _SEPARATOR_RE.search(cells[0]):
                parsed = parse_line(f"{cells[0]} - {cells[1]}", line_number=idx)
            else:
                parsed = parse_line(" ".join(cells), line_number=idx)
            if parsed:
                lines_out.append(parsed)
        return lines_out

    results: list[ParsedLine] = []
    seen_raw: set[str] = set()
    raw_lines = text.splitlines()

    # If it's an M3U with #EXTINF lines, skip the path lines right after #EXTINF
    skip_next_path = False
    for idx, line in enumerate(raw_lines, start=1):
        stripped = line.strip()
        if not stripped:
            skip_next_path = False
            continue
        if stripped.upper().startswith("#EXTINF:"):
            parsed = parse_line(stripped, line_number=idx)
            if parsed:
                results.append(parsed)
                skip_next_path = True
            continue
        if skip_next_path and not stripped.startswith("#"):
            skip_next_path = False
            continue
        if stripped.startswith("#"):
            continue
        parsed = parse_line(stripped, line_number=idx)
        if parsed:
            dedup_key = normalize_text(parsed.raw)
            if dedup_key not in seen_raw:
                seen_raw.add(dedup_key)
                results.append(parsed)
    return results


def parse_tracklist_file(path: Path) -> list[ParsedLine]:
    """Read and parse a local tracklist file (.txt, .csv, .tsv, .m3u, .m3u8)."""
    text = path.read_text(encoding="utf-8-sig", errors="replace")
    return parse_tracklist_text(text, filename=path.name)


# --------------------------------------------------------------------------- #
# Scoring engine
# --------------------------------------------------------------------------- #


def _token_containment(wanted: set[str], candidate: set[str]) -> float:
    """Fraction of wanted tokens present (or fuzzy-matched) in candidate."""
    if not wanted:
        return 1.0
    if not candidate:
        return 0.0
    hits = 0.0
    for w in wanted:
        if w in candidate:
            hits += 1.0
        else:
            # Handle minor typos like "Aycond" vs "Aycord" or "Drvms" vs "Drums"
            best_sim = max((SequenceMatcher(None, w, c).ratio() for c in candidate), default=0.0)
            if best_sim >= 0.78:
                hits += best_sim
    return hits / len(wanted)


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a and not b:
        return 1.0
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def score_candidate(parsed: ParsedLine, track: Any) -> int:
    """Score how well a Tidal track matches a ParsedLine (0..100)."""
    cand_name = getattr(track, "name", "") or ""
    cand_version = getattr(track, "version", "") or ""
    cand_full_title = (
        f"{cand_name} ({cand_version})"
        if cand_version and cand_version.lower() not in cand_name.lower()
        else cand_name
    )

    cand_artists_list: list[str] = []
    raw_artists = getattr(track, "artists", None) or []
    for a in raw_artists:
        name = getattr(a, "name", None)
        if name:
            cand_artists_list.append(name)
    if not cand_artists_list and getattr(track, "artist", None):
        name = getattr(track.artist, "name", None)
        if name:
            cand_artists_list.append(name)

    cand_artist_str = " ".join(cand_artists_list)
    cand_all_text = f"{cand_artist_str} {cand_full_title}"
    cand_all_norm = normalize_text(cand_all_text)
    cand_all_tokens = _tokenize(cand_all_text)

    # --- 1. Title score (0..45) ---
    wanted_full_title = normalize_text(parsed.title)
    wanted_base_title = normalize_text(parsed.base_title)
    cand_full_norm = normalize_text(cand_full_title)
    cand_base_raw, cand_ver_extracted = _extract_title_and_version(cand_full_title)
    cand_base_norm = normalize_text(cand_base_raw)

    base_seq = SequenceMatcher(None, wanted_base_title, cand_base_norm).ratio()
    full_seq = SequenceMatcher(None, wanted_full_title, cand_full_norm).ratio()
    base_contain = _token_containment(_tokenize(wanted_base_title), _tokenize(cand_full_norm))
    base_jacc = _jaccard(_tokenize(wanted_base_title), _tokenize(cand_base_norm))

    title_sim = max(
        0.45 * base_seq + 0.35 * base_contain + 0.20 * base_jacc,
        full_seq,
    )
    # Exact base title boost
    if wanted_base_title and wanted_base_title == cand_base_norm:
        title_sim = max(title_sim, 0.96)
    title_score = 45.0 * min(1.0, title_sim)

    # --- 2. Artist score (0..35) ---
    if parsed.artists:
        cand_artist_tokens = _tokenize(cand_artist_str)
        # Also allow co-artists / remixers to appear in candidate title/version
        cand_extended_tokens = cand_artist_tokens | _tokenize(cand_full_title)

        artist_hits = 0.0
        primary_hit = 0.0
        for idx, req_artist in enumerate(parsed.artists):
            req_tokens = _tokenize(req_artist)
            if not req_tokens:
                continue
            direct_sim = _token_containment(req_tokens, cand_artist_tokens)
            ext_sim = _token_containment(req_tokens, cand_extended_tokens) * 0.85
            best_a = max(direct_sim, ext_sim)
            if idx == 0:
                primary_hit = best_a
            artist_hits += best_a

        avg_artist = artist_hits / max(1, len(parsed.artists))
        # Weight primary artist slightly higher so a misspelled 2nd/3rd artist doesn't tank a clear match
        artist_sim = 0.55 * avg_artist + 0.45 * primary_hit
        artist_score = 35.0 * min(1.0, artist_sim)
    else:
        # No artist parsed (single-column query): judge against combined text
        q_tokens = _tokenize(parsed.raw)
        artist_score = 35.0 * _token_containment(q_tokens, cand_all_tokens)

    # --- 3. Version / Mix score (0..15) ---
    version_score = 10.0  # neutral baseline when no specific mix requested
    wanted_ver_norm = normalize_text(parsed.version_hint)
    cand_ver_norm = normalize_text(f"{cand_version} {cand_ver_extracted}")

    if wanted_ver_norm:
        wanted_ver_tokens = _tokenize(wanted_ver_norm)
        # Check against both candidate version and full candidate string (remixers may be listed as artist!)
        ver_contain = _token_containment(wanted_ver_tokens, cand_all_tokens)
        if ver_contain >= 0.85:
            version_score = 15.0
        elif ver_contain >= 0.5:
            version_score = 11.0
        elif "extended" in wanted_ver_tokens and "extended" in cand_all_tokens:
            version_score = 14.0
        elif "remix" in wanted_ver_tokens and "remix" not in cand_all_tokens:
            # User explicitly asked for a specific remix, candidate is original
            version_score = 2.0
        else:
            version_score = 5.0 * ver_contain
    else:
        # User did NOT request a special version: slightly prefer original over random remix/radio edit
        if not cand_ver_norm:
            version_score = 13.0
        elif "original" in cand_ver_norm:
            version_score = 12.0
        elif "radio" in cand_ver_norm or "remaster" in cand_ver_norm:
            version_score = 11.0
        elif "extended" in cand_ver_norm:
            version_score = 10.5
        elif "remix" in cand_ver_norm:
            version_score = 7.0

    # --- 4. Unwanted variant penalty (karaoke, tribute, slowed, cover, etc.) ---
    wanted_raw_norm = normalize_text(parsed.raw)
    penalty = 0.0
    for kw in _PENALTY_KEYWORDS:
        if kw in cand_all_norm and kw not in wanted_raw_norm:
            penalty += 28.0
            break

    # --- 5. Availability & Quality tie-breaker (0..5) ---
    bonus = 0.0
    available = bool(getattr(track, "available", True))
    allow_streaming = bool(getattr(track, "allow_streaming", True))
    if available and allow_streaming:
        bonus += 3.0
    else:
        penalty += 20.0

    audio_quality = str(getattr(track, "audio_quality", "") or "").upper()
    if "HI_RES" in audio_quality or "LOSSLESS" in audio_quality:
        bonus += 1.5
    elif "HIGH" in audio_quality:
        bonus += 0.8

    # Slight preference for longer tracks when "extended" was specifically requested
    duration = int(getattr(track, "duration", 0) or 0)
    if "extended" in wanted_ver_norm and duration >= 270:
        bonus += 0.5

    total = title_score + artist_score + version_score + bonus - penalty
    return max(0, min(100, int(round(total))))


def _track_to_candidate(track: Any, score: int) -> TrackCandidate:
    artists = [a.name for a in (getattr(track, "artists", None) or []) if getattr(a, "name", None)]
    if not artists and getattr(track, "artist", None) and getattr(track.artist, "name", None):
        artists = [track.artist.name]
    album_obj = getattr(track, "album", None)
    album_name = getattr(album_obj, "name", "") if album_obj else ""
    cover_id = _image_id(album_obj) if album_obj else _image_id(track)
    duration = int(getattr(track, "duration", 0) or 0)
    tid = int(getattr(track, "id", 0) or 0)
    return TrackCandidate(
        track_id=tid,
        title=getattr(track, "name", "") or "",
        version=getattr(track, "version", "") or "",
        artists=artists,
        album=album_name,
        duration=duration,
        duration_str=_duration_str(duration),
        image_id=cover_id,
        url=model_url("track", tid),
        audio_quality=str(getattr(track, "audio_quality", "") or ""),
        explicit=bool(getattr(track, "explicit", False)),
        available=bool(getattr(track, "available", True)) and bool(getattr(track, "allow_streaming", True)),
        score=score,
    )


def _search_tracks_only(session: tidalapi.Session, query: str, limit: int = 10) -> list[Any]:
    q = (query or "").strip()
    if not q:
        return []
    res = None
    for attempt in range(3):
        try:
            res = session.search(q, models=[tidalapi.media.Track], limit=limit)
            break
        except TypeError:
            # Fallback if a mock or older tidalapi doesn't accept models=
            try:
                res = session.search(q, limit=limit)
                break
            except Exception as exc:
                LOG.warning("Tidal search failed for %r: %s", q, exc)
                return []
        except Exception as exc:
            msg = str(exc)
            is_429 = (
                getattr(getattr(exc, "response", None), "status_code", None) == 429
                or "429" in msg
                or "Too many requests" in msg
                or "Too Many Requests" in msg
            )
            if is_429 and attempt < 2:
                wait = 2.0 * (attempt + 1)
                LOG.info("Tidal search rate-limited for %r; retrying in %.1fs…", q, wait)
                time.sleep(wait)
                continue
            LOG.warning("Tidal search failed for %r: %s", q, exc)
            return []

    if res is None:
        return []
    if isinstance(res, dict):
        tracks = res.get("tracks", []) or []
    else:
        tracks = getattr(res, "tracks", []) or []
    return [t for t in tracks if t is not None and getattr(t, "id", None) is not None]


def _build_queries(parsed: ParsedLine) -> list[str]:
    """Generate ordered fallback search queries from most specific to broadest."""
    queries: list[str] = []

    def _add(q: str) -> None:
        cleaned = _MULTI_SPACE_RE.sub(" ", (q or "").strip())
        if cleaned and cleaned.lower() not in {x.lower() for x in queries}:
            queries.append(cleaned)

    all_artists = " ".join(parsed.artists)
    first_artist = parsed.artists[0] if parsed.artists else ""

    # 1. Full clean artists + full title (with version/mix)
    if all_artists and parsed.title:
        _add(f"{all_artists} {parsed.title}")

    # 2. First artist + full title (survives misspelled featured artists like Aycond/SOLTO (FR))
    if first_artist and parsed.title:
        _add(f"{first_artist} {parsed.title}")

    # 3. Full artists + base title (if version_hint was present, e.g. "(Extended Mix)")
    if all_artists and parsed.base_title and parsed.base_title != parsed.title:
        _add(f"{all_artists} {parsed.base_title}")

    # 4. First artist + base title
    if first_artist and parsed.base_title:
        _add(f"{first_artist} {parsed.base_title}")

    # 5. Title + version hint (useful for remixes where remixer is credited as primary artist!)
    if parsed.version_hint and parsed.base_title:
        _add(f"{parsed.base_title} {parsed.version_hint}")

    # 6. Raw fallback if nothing else matched
    if not queries:
        _add(parsed.raw)

    return queries


def match_line(
    session: tidalapi.Session,
    parsed: ParsedLine,
    *,
    max_alternatives: int = 4,
) -> MatchResult:
    """Resolve a single ParsedLine to its best Tidal track and alternatives."""
    queries = _build_queries(parsed)
    seen_ids: dict[int, tuple[Any, int]] = {}
    best_so_far = 0

    for idx, q in enumerate(queries):
        tracks = _search_tracks_only(session, q, limit=10)
        for tr in tracks:
            tid = int(getattr(tr, "id", 0) or 0)
            if not tid:
                continue
            sc = score_candidate(parsed, tr)
            if tid not in seen_ids or sc > seen_ids[tid][1]:
                seen_ids[tid] = (tr, sc)
            if sc > best_so_far:
                best_so_far = sc

        # Stop early if we already found a very high confidence match
        if best_so_far >= 82:
            break
        # After 2 queries, stop if we have a solid match
        if idx >= 1 and best_so_far >= 72:
            break

    if not seen_ids:
        return MatchResult(
            line_number=parsed.line_number,
            raw=parsed.raw,
            parsed=parsed,
            status="not_found",
        )

    ranked = sorted(
        seen_ids.values(),
        key=lambda item: (item[1], int(getattr(item[0], "duration", 0) or 0)),
        reverse=True,
    )
    candidates = [_track_to_candidate(tr, sc) for tr, sc in ranked[: max_alternatives + 1]]
    best = candidates[0]
    alternatives = candidates[1:]

    if best.score >= 65:
        status = "matched"
    elif best.score >= 40:
        status = "low_confidence"
    else:
        status = "not_found"

    return MatchResult(
        line_number=parsed.line_number,
        raw=parsed.raw,
        parsed=parsed,
        status=status,
        best=best,
        alternatives=alternatives,
    )


def resolve_tracklist(
    session: tidalapi.Session,
    lines: list[ParsedLine],
    *,
    max_workers: int = 3,
    on_progress: Optional[Callable[[int, int, MatchResult], None]] = None,
) -> list[MatchResult]:
    """Resolve a list of ParsedLine objects against Tidal concurrently."""
    if not lines:
        return []

    total = len(lines)
    results: list[Optional[MatchResult]] = [None] * total
    workers = max(1, min(max_workers, total))
    done_count = 0

    if workers == 1:
        for i, pl in enumerate(lines):
            res = match_line(session, pl)
            results[i] = res
            done_count += 1
            if on_progress:
                on_progress(done_count, total, res)
    else:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            future_map = {pool.submit(match_line, session, pl): i for i, pl in enumerate(lines)}
            for fut in as_completed(future_map):
                idx = future_map[fut]
                try:
                    res = fut.result()
                except Exception as exc:
                    pl = lines[idx]
                    LOG.warning("Tracklist match failed for %r: %s", pl.raw, exc)
                    res = MatchResult(
                        line_number=pl.line_number,
                        raw=pl.raw,
                        parsed=pl,
                        status="not_found",
                        error=str(exc),
                    )
                results[idx] = res
                done_count += 1
                if on_progress:
                    on_progress(done_count, total, res)

    return [r for r in results if r is not None]
