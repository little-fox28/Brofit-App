"""Modular CPU-only RapidOCR & Deterministic Spatial Parser components for Brofit."""

from .deterministic_parser import extract_inbody_sheet, parse_inbody_ocr
from .engine import CpuRapidOcrEngine, RawOcrDetection, get_ocr_engine, reset_ocr_engine
from .image_decoder import InvalidImagePayloadError, decode_base64_image
from .layout_sorter import find_ruler_tick_indices, sort_ocr_lines
from .schemas import (
    AllowedMimeType,
    ConfidenceLevel,
    ExtractionDto,
    HealthResponse,
    OcrExtractRequest,
    OcrExtractResponse,
    OcrLine,
    OcrRequest,
    OcrResponse,
)
from .section_parsers import INBODY_METRIC_KEYS
from .text_normalizer import (
    fold_vn,
    normalize_inbody_date_string,
    normalize_inbody_ocr_text,
)

__all__ = [
    "AllowedMimeType",
    "ConfidenceLevel",
    "CpuRapidOcrEngine",
    "ExtractionDto",
    "HealthResponse",
    "INBODY_METRIC_KEYS",
    "InvalidImagePayloadError",
    "OcrExtractRequest",
    "OcrExtractResponse",
    "OcrLine",
    "OcrRequest",
    "OcrResponse",
    "RawOcrDetection",
    "decode_base64_image",
    "extract_inbody_sheet",
    "find_ruler_tick_indices",
    "fold_vn",
    "get_ocr_engine",
    "normalize_inbody_date_string",
    "normalize_inbody_ocr_text",
    "parse_inbody_ocr",
    "reset_ocr_engine",
    "sort_ocr_lines",
]
