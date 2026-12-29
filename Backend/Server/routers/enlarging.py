"""Pages at twice their size, for exports."""

import asyncio

# pyrefly: ignore [missing-import]
import cv2
# pyrefly: ignore [missing-import]
import numpy as np
# pyrefly: ignore [missing-import]
from fastapi import APIRouter, HTTPException, Request, Response, UploadFile
# pyrefly: ignore [missing-import]
from fastapi.concurrency import iterate_in_threadpool, run_in_threadpool

import dependencies
from services import page_enlarger, workspace_store as store

router = APIRouter(prefix="/api/workspace")

# One page at a time, as each uses every core.
_running = asyncio.Lock()


@router.post("/{workspace_id}/page/{page_id}/enlarge")
async def enlarge_page(workspace_id: str, page_id: str, picture: UploadFile, request: Request):
    """`picture`, which is this page in some state, at twice the size. Repeating it is quick."""
    _, page = store.load_page(workspace_id, page_id)
    shown = cv2.imdecode(np.frombuffer(await picture.read(), np.uint8), cv2.IMREAD_COLOR)
    if shown is None:
        raise HTTPException(status_code=422, detail="The picture could not be read.")

    path = store.enlarged_path(workspace_id, page, shown)
    async with _running:
        if not path.exists():
            session = await run_in_threadpool(dependencies.get_enlarger_session)
            height, width = shown.shape[:2]
            output = np.empty((page_enlarger.SCALE * height, page_enlarger.SCALE * width, 3), np.uint8)
            # Answers when the user stops the export. `is_disconnected` misses that behind middleware.
            gone = asyncio.create_task(request.receive())
            try:
                async for _ in iterate_in_threadpool(page_enlarger.enlarge(shown, output, session)):
                    if gone.done():
                        return Response(status_code=204)
            finally:
                gone.cancel()
            await run_in_threadpool(store.save_enlarged, path, output)
    return Response(await run_in_threadpool(path.read_bytes), media_type="image/png")
