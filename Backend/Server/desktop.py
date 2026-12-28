"""Run the server for the installed app: python desktop.py --port 50123

The app holds this process's input open. When the app closes, even by crashing,
the input ends and the server goes with it, so none is ever left running.
"""

import argparse
import asyncio
import socket
import sys
import threading
from pathlib import Path

import uvicorn


def stop_with_the_app(server: uvicorn.Server) -> None:
    sys.stdin.buffer.read()
    server.should_exit = True


def serve_editor(folder: Path, port: int):
    from fastapi import Request
    from fastapi.responses import FileResponse, JSONResponse
    from fastapi.staticfiles import StaticFiles
    from main import app

    @app.middleware("http")
    async def same_editor(request: Request, call_next):
        if request.headers.get("origin") not in (None, f"http://127.0.0.1:{port}"):
            return JSONResponse({"detail": "Use the installed editor."}, 403)
        return await call_next(request)

    @app.get("/editor")
    @app.get("/series")
    def screen(request: Request):
        return FileResponse(folder / (request.url.path[1:] + ".html"))

    app.mount("/", StaticFiles(directory=folder, html=True))
    return app


async def run(port: int, editor: Path | None) -> None:
    # Keep the same origin for browser preferences if the previous port is free.
    with socket.socket() as listener:
        try:
            listener.bind(("127.0.0.1", port))
        except OSError:
            if not editor:
                raise
            listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        app = serve_editor(editor, port) if editor else "main:app"
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, access_log=False))
        threading.Thread(target=stop_with_the_app, args=(server,), daemon=True).start()
        task = asyncio.create_task(server.serve(sockets=[listener]))
        while not task.done() and not server.started:
            await asyncio.sleep(0.05)
        if server.started:
            print(f"READY {port}", flush=True)
        await task


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--editor", type=Path)
    args = parser.parse_args()
    asyncio.run(run(args.port, args.editor))
