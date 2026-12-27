"""Command-line interface for tidownloader."""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path
from typing import List

import tidalapi
from rich.console import Console
from rich.progress import (
    BarColumn,
    Progress,
    SpinnerColumn,
    TextColumn,
    TimeElapsedColumn,
)
from rich.table import Table

from . import __version__
from .api import fetch_track, resolve_url
from .auth import clear_session, login
from .config import Config, ConfigStore, QUALITY_OPTIONS, default_music_dir, resolve_quality_key
from .downloader import download_track
from .templates import sanitize
from .tracklist import parse_tracklist_file, resolve_tracklist

console = Console()


def _default_cli_config() -> Config:
    cfg_path = Path.home() / ".config" / "tidownloader" / "config.json"
    if cfg_path.exists():
        try:
            cfg = ConfigStore(cfg_path).get()
            if cfg.download_path:
                return cfg
        except Exception:
            pass
    return Config(download_path=str(default_music_dir()))


def _parse_args(argv: List[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="tidownloader",
        description="Download music from your Tidal subscription (URLs or text tracklist files).",
    )
    parser.add_argument(
        "urls",
        nargs="*",
        help="Tidal URLs (playlist, album, track, mix, artist) or paths to tracklist files (.txt/.csv/.m3u).",
    )
    parser.add_argument(
        "-f",
        "--file",
        dest="files",
        action="append",
        default=[],
        help="Path to a tracklist file (.txt, .csv, .m3u) — finds the best Tidal match for every line.",
    )
    parser.add_argument(
        "-o",
        "--output",
        default=None,
        help="Directory where files will be saved (default: your configured PC Music folder).",
    )
    parser.add_argument(
        "--subfolder",
        default="",
        help="Optional subfolder inside the output directory for tracklist downloads.",
    )
    parser.add_argument(
        "--min-score",
        type=int,
        default=40,
        help="Minimum match score (0-100) required when auto-matching tracklist lines (default: 40).",
    )
    parser.add_argument(
        "-q",
        "--quality",
        choices=list(QUALITY_OPTIONS.keys()),
        default=None,
        help="Audio quality (default: saved preference or mp3_320).",
    )
    parser.add_argument(
        "--web",
        action="store_true",
        help="Launch the web dashboard interface.",
    )
    parser.add_argument(
        "--login",
        action="store_true",
        help="Force a new Tidal login (overwrites the saved session).",
    )
    parser.add_argument(
        "--logout",
        action="store_true",
        help="Forget the saved Tidal session.",
    )
    parser.add_argument(
        "-v",
        "--verbose",
        action="store_true",
        help="Enable verbose logging.",
    )
    parser.add_argument(
        "--version",
        action="store_true",
        help="Print version and exit.",
    )
    return parser.parse_args(argv)


def _print_track_table(track_count: int, name: str) -> None:
    table = Table(title=f"{name} — {track_count} tracks", show_lines=False)
    console.print(table)


def _select_quality(name: str) -> str:
    return resolve_quality_key(name)


def main(argv: List[str] | None = None) -> int:
    args = _parse_args(argv if argv is not None else sys.argv[1:])

    if args.version:
        console.print(f"tidownloader {__version__}")
        return 0

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )

    if args.logout:
        clear_session()
        console.print("[green]Session removed.[/green]")
        return 0

    if args.web:
        from .web.server import main as web_main
        return web_main()

    # Separate positional arguments into Tidal URLs vs local tracklist files.
    tidal_urls: List[str] = []
    tracklist_files: List[Path] = [Path(f).expanduser() for f in (args.files or [])]
    for item in args.urls:
        candidate = Path(item).expanduser()
        if candidate.is_file():
            tracklist_files.append(candidate)
        else:
            tidal_urls.append(item)

    if not tidal_urls and not tracklist_files:
        console.print(
            "[red]error:[/red] at least one URL or tracklist file is required. "
            "(Use --web to launch the web dashboard)"
        )
        return 2

    if args.login:
        clear_session()

    try:
        session = login()
    except Exception as exc:
        console.print(f"[red]Authentication failed:[/red] {exc}")
        return 1

    cfg = _default_cli_config()
    if args.quality:
        cfg.quality = _select_quality(args.quality)
    if args.output:
        cfg.download_path = str(Path(args.output).expanduser().resolve())
    else:
        cfg.download_path = str(Path(cfg.download_path or default_music_dir()).expanduser().resolve())

    output_dir = Path(cfg.download_path)
    output_dir.mkdir(parents=True, exist_ok=True)
    console.print(f"[dim]Output folder:[/dim] [bold]{output_dir}[/bold]  [dim]Quality:[/dim] [bold]{cfg.quality}[/bold]")

    progress = Progress(
        SpinnerColumn(),
        TextColumn("[bold blue]{task.description}[/bold blue]"),
        BarColumn(),
        TextColumn("{task.completed}/{task.total}"),
        TimeElapsedColumn(),
        console=console,
    )

    # 1. Process tracklist files first
    for tf in tracklist_files:
        if not tf.exists():
            console.print(f"[red]File not found:[/red] {tf}")
            continue
        parsed_lines = parse_tracklist_file(tf)
        if not parsed_lines:
            console.print(f"[yellow]No track lines found in {tf}[/yellow]")
            continue

        console.print(f"\n[bold]Tracklist:[/bold] {tf.name} ({len(parsed_lines)} lines) — searching Tidal…")
        matches = resolve_tracklist(session, parsed_lines, max_workers=3)

        table = Table(title=f"Matched tracks — {tf.name}", show_lines=False)
        table.add_column("#", style="dim", width=3)
        table.add_column("Input line")
        table.add_column("Best Tidal match")
        table.add_column("Score", justify="right", width=6)

        selected_ids: list[int] = []
        for idx, m in enumerate(matches, start=1):
            if m.best and m.best.score >= args.min_score:
                selected_ids.append(m.best.track_id)
                color = "green" if m.best.score >= 65 else "yellow"
                match_str = f"[{color}]{', '.join(m.best.artists)} – {m.best.display_title}[/{color}]"
                score_str = f"[{color}]{m.best.score}%[/{color}]"
            else:
                match_str = "[red]Not found[/red]"
                score_str = "[red]0%[/red]"
            table.add_row(str(idx), m.raw, match_str, score_str)

        console.print(table)
        if not selected_ids:
            console.print("[yellow]No tracks matched above threshold.[/yellow]")
            continue

        tl_cfg = Config.from_dict(cfg.to_dict())
        tl_dir = output_dir / sanitize(args.subfolder, tl_cfg) if args.subfolder else output_dir
        tl_dir.mkdir(parents=True, exist_ok=True)
        tl_cfg.download_path = str(tl_dir)
        tl_cfg.folder_template = ""
        tl_cfg.create_compilation_folder = False
        if "{artist}" not in tl_cfg.filename_template and "{artists}" not in tl_cfg.filename_template:
            tl_cfg.filename_template = "{artist} - {title}"

        with progress:
            for idx, tid in enumerate(selected_ids, start=1):
                try:
                    track = fetch_track(session, str(tid))
                except Exception as exc:
                    console.print(f"  [red]✗[/red] Track {tid}: {exc}")
                    continue
                task = progress.add_task(f"[{idx}/{len(selected_ids)}] {track.title}", total=1)

                def _on_tl_progress(completed: int, total: int, _t=task, _i=idx, _tr=track) -> None:
                    progress.update(
                        _t,
                        description=f"[{_i}/{len(selected_ids)}] {_tr.title} ({completed}/{total})",
                        completed=0,
                        total=total,
                    )

                path = download_track(session, track, tl_cfg, on_progress=_on_tl_progress)
                progress.update(task, completed=1, total=1)
                if path:
                    console.print(f"  [green]✓[/green] {path}")
                else:
                    console.print(f"  [red]✗[/red] {track.title} — skipped")

    # 2. Process Tidal URLs
    if tidal_urls:
        with progress:
            for url in tidal_urls:
                try:
                    tracks, name = resolve_url(session, url)
                except Exception as exc:
                    console.print(f"[red]Failed to resolve {url}:[/red] {exc}")
                    continue

                if not tracks:
                    console.print(f"[yellow]No tracks found at {url}[/yellow]")
                    continue

                console.print(f"[bold]{name}[/bold] — {len(tracks)} tracks from {url}")
                for idx, track in enumerate(tracks, start=1):
                    task = progress.add_task(
                        f"[{idx}/{len(tracks)}] {track.title}",
                        total=1,
                    )

                    def _on_progress(completed: int, total: int, _t=task, _i=idx, _tr=track) -> None:
                        progress.update(
                            _t,
                            description=f"[{_i}/{len(tracks)}] {_tr.title} (segment {completed}/{total})",
                            completed=0,
                            total=total,
                        )

                    path = download_track(
                        session, track, cfg, on_progress=_on_progress
                    )
                    progress.update(task, completed=1, total=1)
                    if path:
                        console.print(f"  [green]✓[/green] {path.relative_to(output_dir)}")
                    else:
                        console.print(f"  [red]✗[/red] {track.title} — skipped")

    console.print("\n[bold green]Done.[/bold green]")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
