"""Pydantic v2 HTTP/JSON contracts mirroring apps/api/src/inbody/inbody-ocr.port.ts."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

AllowedMimeType = Literal["image/jpeg", "image/png", "image/webp"]
ConfidenceLevel = Literal["high", "medium", "low"]


class OcrRequest(BaseModel):
    """POST /extract and POST /ocr request payload."""

    imageBase64: str = Field(..., description="Base64-encoded JPEG, PNG, or WebP image payload.")
    mimeType: AllowedMimeType = Field(..., description="Image MIME type.")

    @field_validator("imageBase64")
    @classmethod
    def validate_non_empty_base64(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("imageBase64 cannot be empty")
        return stripped


OcrExtractRequest = OcrRequest


class OcrLine(BaseModel):
    """Single OCR detection line for diagnostic POST /ocr output."""

    text: str
    confidence: float
    box: list[list[float]] = Field(
        ...,
        description="4-point clockwise polygon [[x1,y1],[x2,y2],[x3,y3],[x4,y4]].",
    )

    @field_validator("box")
    @classmethod
    def validate_quad_box(cls, value: list[list[float]]) -> list[list[float]]:
        if len(value) != 4 or any(len(pt) != 2 for pt in value):
            raise ValueError("box must be a 4-point polygon [[x1,y1],[x2,y2],[x3,y3],[x4,y4]]")
        return [[float(pt[0]), float(pt[1])] for pt in value]


class OcrResponse(BaseModel):
    """POST /ocr diagnostic response payload."""

    text: str
    lines: list[OcrLine]


class ExtractionDto(BaseModel):
    """Structured 14-field InBodyExtractionDto matching @brofit/shared InBodyExtractionSchema."""

    metrics: dict[str, Any]
    confidence: dict[str, ConfidenceLevel]
    warnings: list[str] = Field(default_factory=list)


class OcrExtractResponse(BaseModel):
    """POST /extract response envelope matching OcrExtractServiceResponse."""

    isValidInBodySheet: bool
    reason: str | None = None
    extraction: ExtractionDto | None = None


class HealthResponse(BaseModel):
    """GET /health readiness response."""

    status: Literal["ok"] = "ok"
    engine: Literal["rapidocr-onnxruntime"] = "rapidocr-onnxruntime"
