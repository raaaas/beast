#!/usr/bin/env python3
"""Small MCP stdio client transcript for acceptance test 6."""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path

import anyio
from mcp.client.session import ClientSession
from mcp.client.stdio import StdioServerParameters, stdio_client

MCP = Path(__file__).resolve().parents[1]
PYTHON = MCP / ".venv" / "bin" / "python"
DATA = Path(os.environ.get("BEAST_DATA_DIR", "/tmp/beast-mcp-transcript"))


def unwrap(result):
    content = result.structured_content
    if isinstance(content, dict) and set(content) == {"result"}:
        return content["result"]
    return content


async def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "inbox").mkdir(exist_ok=True)
    params = StdioServerParameters(
        command=str(PYTHON),
        args=["-m", "beast_mcp", "--stdio"],
        cwd=str(MCP),
        env={**os.environ, "BEAST_DATA_DIR": str(DATA), "BEAST_TOKEN": "transcript-token"},
    )
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = await session.list_tools()
            print("list_tools:", json.dumps([tool.name for tool in tools.tools]))
            print("list_tracks:", json.dumps(unwrap(await session.call_tool("list_tracks", {}))))
            added = unwrap(await session.call_tool("add_track", {"source": "test_track.wav"}))
            print("add_track:", json.dumps(added))
            job = unwrap(await session.call_tool("analyze_track", {
                "track_id": added["track_id"], "depth": "quick",
            }))
            print("analyze_track:", json.dumps(job))
            status = unwrap(await session.call_tool("job_status", {"job_id": job["job_id"]}))
            for _ in range(100):
                if status.get("state") in ("done", "error"):
                    break
                await asyncio.sleep(0.1)
                status = unwrap(await session.call_tool("job_status", {"job_id": job["job_id"]}))
            print("job_status:", json.dumps(status))
            print("list_tracks(after):", json.dumps(unwrap(await session.call_tool("list_tracks", {}))))


if __name__ == "__main__":
    anyio.run(main, backend="asyncio")
