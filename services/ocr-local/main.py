"""FastAPI entrypoint for Brofit's Pure-OCR + Deterministic Spatial InBody Microservice."""

from __future__ import annotations

import sys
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
        return await run_in_threadpool(_execute_extract_pipeline, payload.imageBase64)
    except InvalidImagePayloadError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/ocr", response_model=OcrResponse, response_model_exclude_none=True)
async def extract_ocr(payload: OcrRequest) -> OcrResponse:
    """Diagnostic raw OCR endpoint returning (y, x)-sorted lines and bounding polygons."""
    try:
        return await run_in_threadpool(_execute_ocr_pipeline, payload.imageBase64)
    except InvalidImagePayloadError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
