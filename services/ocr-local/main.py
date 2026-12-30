"""FastAPI entrypoint for Brofit's Pure-OCR + Deterministic Spatial InBody Microservice."""

from __future__ import annotations

import asyncio
import os
import sys
import weakref
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

_SERVICE_DIR = Path(__file__).resolve().parent
if str(_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVICE_DIR))

from fastapi import FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool

from ocr import (
    HealthResponse,
    InvalidImagePayloadError,
    OcrExtractRequest,
    OcrExtractResponse,
    OcrRequest,
    OcrResponse,
    decode_base64_image,
    extract_inbody_sheet,
    get_ocr_engine,
    sort_ocr_lines,
)


MAX_CONCURRENT_OCR = max(1, int(os.getenv("MAX_CONCURRENT_OCR", "2")))
_ocr_semaphores: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, tuple[int, asyncio.Semaphore]] = (
    weakref.WeakKeyDictionary()
)


def _get_ocr_semaphore() -> asyncio.Semaphore:
    """Return an asyncio.Semaphore bound to the current event loop (safe across TestClient loops)."""
    loop = asyncio.get_running_loop()
    cached = _ocr_semaphores.get(loop)
    if cached is None or cached[0] != MAX_CONCURRENT_OCR:
        semaphore = asyncio.Semaphore(MAX_CONCURRENT_OCR)
        _ocr_semaphores[loop] = (MAX_CONCURRENT_OCR, semaphore)
        return semaphore
    return cached[1]


def _execute_extract_pipeline(image_base64: str) -> OcrExtractResponse:
    """Decode base64 image and run CPU-only RapidOCR + Deterministic Spatial InBody Parser."""
    rgb_image = decode_base64_image(image_base64)
    return extract_inbody_sheet(rgb_image)


def _execute_ocr_pipeline(image_base64: str) -> OcrResponse:
    """Decode base64 image, run singleton CPU RapidOCR(use_cls=True), and sort (y, x) rows."""
    rgb_image = decode_base64_image(image_base64)
    detections = get_ocr_engine().detect(rgb_image)
    if not detections:
        return OcrResponse(text="", lines=[])
    return sort_ocr_lines(detections, suppress_ruler_ticks=True)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Warm the process-wide CPU-only RapidOCR(use_cls=True) singleton once at startup."""
    await run_in_threadpool(get_ocr_engine)
    yield


app = FastAPI(
    title="Brofit Pure-OCR InBody Service",
    description="CPU-only RapidOCR + Deterministic 2D Spatial Parser (0 MB GPU VRAM).",
    version="1.0.0",
    lifespan=lifespan,
)


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    """Confirm the FastAPI worker and singleton RapidOCR ONNX session are initialized."""
    engine = await run_in_threadpool(get_ocr_engine)
    return HealthResponse(status="ok", engine=engine.engine_name)


@app.post("/extract", response_model=OcrExtractResponse, response_model_exclude_none=True)
async def extract_inbody(payload: OcrExtractRequest) -> OcrExtractResponse:
    """Execute end-to-end Pure-OCR + Deterministic Spatial Parser and return 14-field payload."""
    try:
        async with _get_ocr_semaphore():
            return await run_in_threadpool(_execute_extract_pipeline, payload.imageBase64)
    except InvalidImagePayloadError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


_TRUTHY_ENV_VALUES = frozenset({"1", "true", "yes", "on"})


def _is_diagnostic_ocr_disabled() -> bool:
    """Check at request time whether diagnostic POST /ocr should be blocked in production."""
    env_names = ("OCR_ENV", "APP_ENV", "NODE_ENV")
    is_production = any(os.getenv(name, "").strip().lower() == "production" for name in env_names)
    enable_flag = os.getenv("ENABLE_DIAGNOSTIC_OCR", "").strip().lower()
    return is_production and enable_flag not in _TRUTHY_ENV_VALUES


@app.post("/ocr", response_model=OcrResponse, response_model_exclude_none=True)
async def extract_ocr(payload: OcrRequest) -> OcrResponse:
    """Diagnostic raw OCR endpoint returning (y, x)-sorted lines and bounding polygons."""
    if _is_diagnostic_ocr_disabled():
        raise HTTPException(
            status_code=403,
            detail="Diagnostic /ocr endpoint is disabled in production.",
        )
    try:
        async with _get_ocr_semaphore():
            return await run_in_threadpool(_execute_ocr_pipeline, payload.imageBase64)
    except InvalidImagePayloadError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
