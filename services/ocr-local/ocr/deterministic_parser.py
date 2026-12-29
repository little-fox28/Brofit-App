"""Top-level Pure-OCR Deterministic Spatial InBody Parser orchestrator."""

from __future__ import annotations

import statistics
from typing import Any, Sequence

import numpy as np

from .engine import CpuRapidOcrEngine, get_ocr_engine
from .geometry import (
    HEADER_ANCHOR_RE,
    SpatialBox,
    apply_keystone_deskew,
    build_spatial_boxes,
    detect_column_split,
    is_vertical_box_layout,
    predict_upright_rot90_k,
    rotate_raw_detections_90,
)
from .schemas import ConfidenceLevel, ExtractionDto, OcrExtractResponse
from .section_parsers import (
    IMPERIAL_LBS_RE,
    INBODY_METRIC_KEYS,
    LBS_TO_KG,
    PHYSIOLOGICAL_METRIC_KEYS,
    enforce_physiological_sanity,
    parse_header_metadata,
    parse_left_pane_metrics,
    parse_right_pane_metrics,
)

MIN_OCR_CHARS = 20


def _count_extracted_metrics(response: OcrExtractResponse) -> int:
    if not response.isValidInBodySheet or response.extraction is None:
        return 0
    return sum(1 for k in INBODY_METRIC_KEYS if response.extraction.metrics.get(k) is not None)


def _parse_upright_boxes(
    boxes: list[SpatialBox],
    img_w: int,
    img_h: int,
    *,
    extra_warnings: Sequence[str] = (),
) -> OcrExtractResponse:
    if sum(len(b.text) for b in boxes) < MIN_OCR_CHARS:
        return OcrExtractResponse(
            isValidInBodySheet=False,
            reason="Insufficient readable OCR text detected (< 20 characters).",
        )

    med_h = apply_keystone_deskew(boxes, img_w)
    combined_folded = " ".join(b.folded for b in boxes)
    is_imperial_lbs = bool(IMPERIAL_LBS_RE.search(combined_folded))
    mass_scale = LBS_TO_KG if is_imperial_lbs else 1.0

    section_anchors = [
        b.deskew_cy
        for b in boxes
        if any(
            k in b.folded
            for k in (
                "phan tich thanh phan",
                "phan tich mo",
                "diem so inbody",
                "diem s6inbody",
                "body composition",
                "muscle-fat",
                "inbody score",
                "weight control",
            )
        )
    ]
    y_body_start = min(section_anchors) - 1.2 * med_h if section_anchors else 0.15 * img_h
    y_footer_start = 0.96 * img_h
    x_split = detect_column_split(boxes, img_w, img_h)

    header_boxes = [b for b in boxes if b.deskew_cy < y_body_start]
    body_boxes = [b for b in boxes if y_body_start <= b.deskew_cy and b.cy < y_footer_start]

    if x_split is not None:
        left_boxes = [b for b in body_boxes if b.cx < x_split]
        right_boxes = [b for b in body_boxes if b.cx >= x_split]
    else:
        left_boxes = list(body_boxes)
        right_boxes = list(body_boxes)

    metrics: dict[str, Any] = {k: None for k in INBODY_METRIC_KEYS}
    confidence: dict[str, ConfidenceLevel] = {k: "low" for k in INBODY_METRIC_KEYS}
    warnings: list[str] = list(extra_warnings)

    height_cm = parse_header_metadata(boxes, header_boxes, body_boxes, med_h, metrics, confidence)
    parse_left_pane_metrics(left_boxes, med_h, mass_scale, height_cm, metrics, confidence)
    parse_right_pane_metrics(right_boxes, med_h, mass_scale, metrics, confidence, warnings)
    enforce_physiological_sanity(metrics, confidence, warnings)

    physio_found = sum(1 for k in PHYSIOLOGICAL_METRIC_KEYS if metrics[k] is not None)
    has_identity = metrics["deviceModel"] is not None and metrics["measuredAt"] is not None

    if physio_found == 0 and not has_identity:
        return OcrExtractResponse(
            isValidInBodySheet=False,
            reason="No readable InBody body composition metrics detected.",
        )

    if is_imperial_lbs and any(
        metrics[k] is not None
        for k in ("weightKg", "skeletalMuscleMassKg", "bodyFatMassKg", "fatControlKg", "muscleControlKg")
    ):
        warnings.append("Converted imperial mass values from lbs to canonical kg.")

    return OcrExtractResponse(
        isValidInBodySheet=True,
        extraction=ExtractionDto(
            metrics=metrics,
            confidence=confidence,
            warnings=warnings,
        ),
    )


def parse_inbody_ocr(
    raw_detections: Sequence[tuple[Sequence[Sequence[float]], str, float]] | None,
    img_shape: tuple[int, ...],
) -> OcrExtractResponse:
    """Deterministically parse RapidOCR polygon detections into an OcrExtractResponse."""
    if not raw_detections or len(img_shape) < 2:
        return OcrExtractResponse(
            isValidInBodySheet=False,
            reason="No readable OCR text detected on image.",
        )

    boxes = build_spatial_boxes(raw_detections)
    if not boxes:
        return OcrExtractResponse(
            isValidInBodySheet=False,
            reason="No readable OCR text detected on image.",
        )

    img_h, img_w = int(img_shape[0]), int(img_shape[1])

    if is_vertical_box_layout(boxes):
        k_primary = predict_upright_rot90_k(boxes, img_w)
        rot_primary, shape_primary = rotate_raw_detections_90(raw_detections, img_shape, k_primary)
        res_primary = _parse_upright_boxes(
            build_spatial_boxes(rot_primary),
            int(shape_primary[1]),
            int(shape_primary[0]),
            extra_warnings=("Image orientation was rotated upright automatically.",),
        )
        if _count_extracted_metrics(res_primary) >= 3:
            return res_primary

        k_alt = 4 - k_primary
        rot_alt, shape_alt = rotate_raw_detections_90(raw_detections, img_shape, k_alt)
        res_alt = _parse_upright_boxes(
            build_spatial_boxes(rot_alt),
            int(shape_alt[1]),
            int(shape_alt[0]),
            extra_warnings=("Image orientation was rotated upright automatically.",),
        )
        return (
            res_alt
            if _count_extracted_metrics(res_alt) > _count_extracted_metrics(res_primary)
            else res_primary
        )

    return _parse_upright_boxes(boxes, img_w, img_h)


def extract_inbody_sheet(
    rgb_image: np.ndarray,
    engine: CpuRapidOcrEngine | None = None,
) -> OcrExtractResponse:
    """Run full CPU-only Pure OCR + Deterministic Spatial Parser (with 90°/180°/270° image uprighting)."""
    ocr_engine = engine or get_ocr_engine()
    initial_detections = ocr_engine.detect(rgb_image)
    if not initial_detections:
        return OcrExtractResponse(
            isValidInBodySheet=False,
            reason="No readable OCR text detected on image.",
        )

    initial_boxes = build_spatial_boxes(initial_detections)
    img_h, img_w = int(rgb_image.shape[0]), int(rgb_image.shape[1])

    if is_vertical_box_layout(initial_boxes):
        k_primary = predict_upright_rot90_k(initial_boxes, img_w)
        rotated_primary = np.ascontiguousarray(np.rot90(rgb_image, k=k_primary))
        det_primary = ocr_engine.detect(rotated_primary)
        res_primary = _parse_upright_boxes(
            build_spatial_boxes(det_primary),
            int(rotated_primary.shape[1]),
            int(rotated_primary.shape[0]),
            extra_warnings=("Image orientation was rotated upright automatically.",),
        )
        if _count_extracted_metrics(res_primary) >= 4:
            return res_primary

        k_alt = 4 - k_primary
        rotated_alt = np.ascontiguousarray(np.rot90(rgb_image, k=k_alt))
        det_alt = ocr_engine.detect(rotated_alt)
        res_alt = _parse_upright_boxes(
            build_spatial_boxes(det_alt),
            int(rotated_alt.shape[1]),
            int(rotated_alt.shape[0]),
            extra_warnings=("Image orientation was rotated upright automatically.",),
        )
        return (
            res_alt
            if _count_extracted_metrics(res_alt) > _count_extracted_metrics(res_primary)
            else res_primary
        )

    result = _parse_upright_boxes(initial_boxes, img_w, img_h)

    if not result.isValidInBodySheet and len(initial_boxes) >= 6:
        anchor_ys = [b.cy for b in initial_boxes if HEADER_ANCHOR_RE.search(b.folded)]
        if anchor_ys and float(statistics.median(anchor_ys)) > 0.72 * float(img_h):
            rotated_180 = np.ascontiguousarray(np.rot90(rgb_image, k=2))
            det_180 = ocr_engine.detect(rotated_180)
            res_180 = _parse_upright_boxes(
                build_spatial_boxes(det_180),
                int(rotated_180.shape[1]),
                int(rotated_180.shape[0]),
                extra_warnings=("Image orientation was rotated 180 degrees upright automatically.",),
            )
            if res_180.isValidInBodySheet:
                return res_180

    return result
