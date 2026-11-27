"""FastMCP 2.x (MCPServer) tools, resources and transports."""

from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path
from typing import Any

import uvicorn
from mcp.server.mcpserver import MCPServer
from starlette.responses import FileResponse, JSONResponse

from .analysis import analyze_file, load_analysis, write_analysis
from .config import Config
from .grid import parse_grid
from .jobs import JobManager
from .pack import build_grid_text, make_pack
from .security import SecurityError, bearer_ok, inbox_file, resolve_inside, track_id_for, validate_media_limits
from .stems import EngineUnavailable, run_separate_stems
from .transcribe import run_transcribe_drums, run_transcribe_notes


class BearerMiddleware:
    def __init__(self, app: Any, token: str):
        self.app = app
        self.token = token

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] == "http":
            headers = dict(scope.get("headers") or [])
            auth = headers.get(b"authorization", b"").decode("latin-1")
            if not bearer_ok(auth, self.token):
                body = b'{"error":"missing or invalid bearer token"}'
                await send({
                    "type": "http.response.start", "status": 401,
                    "headers": [(b"content-type", b"application/json"), (b"www-authenticate", b"Bearer")],
                })
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)


def create_server(config: Config, start_worker: bool = True) -> tuple[MCPServer, JobManager]:
    config.ensure()
    jobs = JobManager(config, start_worker=start_worker)
    server = MCPServer(
        "beast-mcp",
        instructions="BEAST track analysis, stems, transcription and .beastpack builder.",
        version="1.0.0",
    )

    def track(track_id: str) -> dict[str, Any]:
        item = jobs.get_track(track_id)
        if not item:
            raise ValueError(f"unknown track_id {track_id}")
        return item

    def track_path(track_id: str) -> Path:
        item = track(track_id)
        return resolve_inside(config.inbox, item["path"])

    def work(track_id: str) -> Path:
        path = config.work / track_id
        path.mkdir(parents=True, exist_ok=True)
        return path

    def set_track(track_id: str, **patch: Any) -> None:
        item = jobs.get_track(track_id) or {}
        jobs.upsert_track(**(item | patch | {"track_id": track_id}))

    def analysis_for(track_id: str, depth: str = "full", genre_hint: str | None = None) -> dict[str, Any]:
        item = track(track_id)
        path = track_path(track_id)
        existing = load_analysis(work(track_id))
        if existing and (depth != "full" or existing.get("sections")):
            return existing
        result = analyze_file(path, track_id, depth=depth, genre_hint=genre_hint)
        write_analysis(work(track_id), result)
        set_track(track_id, bpm=result["bpm"], key=result["key"], status="analyzed")
        return result

    def drums_for(track_id: str) -> dict[str, Any]:
        path = work(track_id) / "drums.json"
        if path.exists():
            return json.loads(path.read_text())
        run_transcribe_drums(track_path(track_id), track_id, work(track_id))
        return json.loads(path.read_text())

    def notes_for(track_id: str) -> dict[str, dict[str, Any]]:
        result = {}
        for stem in ("bass", "other"):
            path = work(track_id) / f"notes_{stem}.json"
            if not path.exists():
                try:
                    run_transcribe_notes(track_path(track_id), track_id, work(track_id), stem=stem)
                except Exception:
                    continue
            if path.exists():
                result[stem] = json.loads(path.read_text())
        return result

    @server.tool()
    def add_track(source: str, title: str | None = None, artist: str | None = None) -> dict[str, Any]:
        path = inbox_file(config, source)
        duration = validate_media_limits(config, path)
        track_id = track_id_for(path)
        jobs.upsert_track(
            track_id=track_id, path=str(path.relative_to(config.inbox)), title=title or path.stem, artist=artist or "",
            duration_s=duration, bpm=None, key=None, status="added",
        )
        return {"track_id": track_id, "duration_s": round(duration, 3), "title": title or path.stem}

    @server.tool()
    def list_tracks() -> list[dict[str, Any]]:
        return [
            {"track_id": row["track_id"], "title": row["title"], "bpm": row["bpm"],
             "key": row["key"], "status": row["status"]}
            for row in jobs.list_tracks()
        ]

    @server.tool()
    def analyze_track(track_id: str, depth: str = "full", genre_hint: str | None = None) -> dict[str, Any]:
        track(track_id)
        if depth not in ("quick", "full"):
            raise ValueError("depth must be quick or full")

        def runner(progress: Any) -> dict[str, Any]:
            result = analyze_file(track_path(track_id), track_id, depth, genre_hint, progress)
            write_analysis(work(track_id), result)
            set_track(track_id, bpm=result["bpm"], key=result["key"], status="analyzed")
            return {"bpm": result["bpm"], "key": result["key"], "genre_hint": genre_hint}

        return {"job_id": jobs.submit("analyze_track", track_id, runner)}

    @server.tool()
    def separate_stems(track_id: str) -> dict[str, Any]:
        track(track_id)

        def runner(progress: Any) -> dict[str, Any]:
            try:
                result = run_separate_stems(track_path(track_id), track_id, work(track_id), progress)
                set_track(track_id, status="stems-ready")
                return result
            except EngineUnavailable as error:
                set_track(track_id, status="stems-unavailable")
                raise RuntimeError(str(error)) from error

        return {"job_id": jobs.submit("separate_stems", track_id, runner)}

    @server.tool()
    def transcribe_drums(track_id: str) -> dict[str, Any]:
        track(track_id)
        return {"job_id": jobs.submit("transcribe_drums", track_id, lambda p: run_transcribe_drums(
            track_path(track_id), track_id, work(track_id), p))}

    @server.tool()
    def transcribe_notes(
        track_id: str, stem: str = "bass", kind: str = "mono", engine: str = "mono-pitch",
    ) -> dict[str, Any]:
        track(track_id)
        if kind != "mono":
            raise ValueError("only kind='mono' is supported in this CPU build")
        return {"job_id": jobs.submit("transcribe_notes", track_id, lambda p: run_transcribe_notes(
            track_path(track_id), track_id, work(track_id), stem=stem, engine=engine, progress=p))}

    @server.tool()
    def to_grid(track_id: str, from_bar: int = 1, to_bar: int | None = None) -> str:
        item = track(track_id)
        path = work(track_id) / "analysis.json"
        if not path.exists():
            raise ValueError("analysis missing; run analyze_track first")
        analysis = json.loads(path.read_text())
        drums = drums_for(track_id) if (work(track_id) / "drums.json").exists() else None
        end = to_bar or len(analysis.get("downbeats") or [])
        return build_grid_text(analysis, drums, notes_for(track_id), from_bar, end)

    @server.tool(name="make_pack")
    def make_pack_tool(
        track_id: str, loop_bars: list[int] | None = None, genre_hint: str | None = None,
    ) -> dict[str, Any]:
        track(track_id)
        requested = loop_bars or [4, 8]

        def runner(progress: Any) -> dict[str, Any]:
            item = track(track_id)
            analysis = analysis_for(track_id, "full", genre_hint)
            drums = drums_for(track_id)
            notes = notes_for(track_id)
            warnings: list[str] = []
            try:
                run_separate_stems(track_path(track_id), track_id, work(track_id), progress)
            except EngineUnavailable as error:
                warnings.append(str(error))
            result = make_pack(
                track_id, track_path(track_id), item.get("title") or track_id, item.get("artist") or "",
                work(track_id), config.packs, analysis, drums, notes, requested, progress,
            )
            result["warnings"] = result.get("warnings", []) + warnings
            set_track(track_id, status="pack-ready")
            return result

        return {"job_id": jobs.submit("make_pack", track_id, runner)}

    @server.tool()
    def job_status(job_id: str) -> dict[str, Any]:
        return jobs.status(job_id)

    @server.tool()
    def get_pack(track_id: str) -> dict[str, Any]:
        folder = config.packs / track_id
        packs = sorted(folder.glob("*.beastpack.zip")) if folder.exists() else []
        if not packs:
            raise ValueError("no pack built for this track")
        pack = packs[-1]
        return {
            "url": f"http://127.0.0.1:{config.port}/packs/{track_id}/{pack.name}",
            "size_mb": round(pack.stat().st_size / (1024 * 1024), 3),
        }

    @server.resource("beast://tracks/{track_id}/analysis", mime_type="application/json")
    def analysis_resource(track_id: str) -> str:
        path = work(track_id) / "analysis.json"
        if not path.exists():
            raise ValueError("analysis missing")
        return path.read_text()

    @server.resource("beast://tracks/{track_id}/grid", mime_type="text/plain")
    def grid_resource(track_id: str) -> str:
        return to_grid(track_id)

    return server, jobs


def pack_route(config: Config):
    async def endpoint(request: Any) -> FileResponse:
        relative = request.path_params["path"]
        try:
            file = resolve_inside(config.packs, relative)
        except SecurityError:
            return JSONResponse({"error": "not found"}, status_code=404)
        return FileResponse(file, filename=file.name)

    return endpoint


def main(argv: list[str] | None = None) -> None:
    args = list(sys.argv[1:] if argv is None else argv)
    transport = "stdio"
    if "--http" in args:
        transport = "http"
    config = Config.from_env()
    if transport == "http" and not config.token:
        raise SystemExit("BEAST_TOKEN is required for streamable HTTP")
    server, jobs = create_server(config)
    if transport == "stdio":
        server.run("stdio")
        return
    app = server.streamable_http_app(streamable_http_path="/mcp", host="127.0.0.1")
    app.add_route("/packs/{path:path}", pack_route(config))
    uvicorn.run(BearerMiddleware(app, config.token), host="127.0.0.1", port=config.port)
    jobs.close()


if __name__ == "__main__":
    main()
