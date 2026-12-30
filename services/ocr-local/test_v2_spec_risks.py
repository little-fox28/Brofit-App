"""Spec 003 v2 — Spec-First TDD Red Risk & Hardening Suite for services/ocr-local.

Authored strictly against `.ai/specs/003-inbody-scan-v2.md` without weakening assertions to match
current code:
  - TC-V2-O01 [MVP]: 90°, 180°, and 270° rotated InBody sheet auto-orientation via POST /extract
  - TC-V2-O02 [MVP]: Imperial lbs -> canonical kg (* 0.45359237) conversion across all 5 mass fields + warning
  - TC-V2-O03 [Hardening — NFN / AC-9 / R6.3]: Pillow Image.MAX_IMAGE_PIXELS == 16_000_000 rejects >16MP bombs with 400/413/422
  - TC-V2-O04 [Hardening — NFN / AC-9 / R8.4]: Async concurrency semaphore bounds parallel OCR calls to <= 2
  - TC-V2-O05 [Hardening — AC-9 / R6.2]: Diagnostic POST /ocr (which exposes raw header PII) disabled/gated outside dev
  - TC-V2-O06 [Hardening — FN-03.2 / AC-8 / R3.3]: Single-candidate PBF & BMI physics contradiction downgrades confidence to 'low' + warning
  - TC-V2-O07 [Hardening — AC-8 / R3.6]: Multi-section OCR disagreement (> 0.5) emits warning and downgrades confidence
  - TC-V2-O08 [Hardening — Section 4.3 / AC-8 / R7.4]: Uncorroborated single-section numeric confidence capped at 'medium'
  - TC-V2-O09 [Hardening — AC-8 / R1.7]: Low-resolution (< 600px) image emits warning and caps confidence at 'medium'
  - TC-V2-O10 [Hardening — AC-8 / R2.1 & R2.3]: Non-270/270S InBody model emits warning; third-party brands (Accuniq/Tanita) rejected
"""

from __future__ import annotations

import asyncio
import base64
import sys
import threading
import time
from collections.abc import Callable, Sequence
from io import BytesIO
from pathlib import Path
from typing import Any

_SERVICE_DIR = Path(__file__).resolve().parent
if str(_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVICE_DIR))

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

import main as main_module
import ocr
from main import app

IMG_SHAPE_A4_1280 = (1280, 905, 3)
RawDetection = tuple[list[list[float]], str, float]


def _box(x0: float, y0: float, x1: float, y1: float, text: str, conf: float = 0.97) -> RawDetection:
    return ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], text, conf)


def _resolve_parser() -> Callable[..., Any]:
    parser_fn = getattr(ocr, "parse_inbody_ocr", None) or getattr(
        ocr, "extract_inbody_sheet", None
    )
    if not callable(parser_fn):
        pytest.fail(
            "Expected `parse_inbody_ocr` (or `extract_inbody_sheet`) exported by `services/ocr-local/ocr`."
        )
    return parser_fn


def _to_dict(result: Any) -> dict[str, Any]:
    if isinstance(result, dict):
        return result
    if hasattr(result, "model_dump"):
        dumped = result.model_dump()
        assert isinstance(dumped, dict)
        return dumped
    raise TypeError(f"Unsupported parser result type: {type(result)!r}")


def _encode_pil_image(img: Image.Image, fmt: str = "JPEG") -> str:
    buf = BytesIO()
    if fmt.upper() == "JPEG":
        img.save(buf, format="JPEG", quality=92)
    else:
        img.save(buf, format=fmt)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _load_font(size: int = 24) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in ("arial.ttf", "segoeui.ttf", "calibri.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _render_two_column_sheet(width: int = 905, height: int = 1280) -> Image.Image:
    """Render a clean 2-column InBody 270 sheet scaled proportionally to `(width, height)`."""
    sx = width / 905.0
    sy = height / 1280.0
    font_size = max(11, int(round(24 * min(sx, sy))))

    img = Image.new("RGB", (width, height), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    font = _load_font(font_size)

    def put(x: int, y: int, text: str) -> None:
        draw.text((int(round(x * sx)), int(round(y * sy))), text, fill=(0, 0, 0), font=font)

    put(40, 40, "[InBody270]")
    put(40, 96, "ID: MEMBER01")
    put(250, 96, "173cm")
    put(510, 96, "2026.11.28. 21:03")

    left_rows: Sequence[tuple[int, str, str | None]] = [
        (210, "Body Composition Analysis", None),
        (268, "Weight", "79.2"),
        (340, "Muscle-Fat Analysis", None),
        (398, "Weight", "79.2"),
        (454, "SMM", "34.5"),
        (510, "Body Fat Mass", "18.4"),
        (586, "Obesity Analysis", None),
        (644, "BMI", "26.5"),
        (700, "PBF", "23.2"),
    ]
    for y, label, val in left_rows:
        put(40, y, label)
        if val is not None:
            put(310, y, val)

    right_rows: Sequence[tuple[int, str, str | None]] = [
        (210, "InBody Score", None),
        (268, "77/100 Points", None),
        (340, "Weight Control", None),
        (398, "Fat Control", "-7.7 kg"),
        (454, "Muscle Control", "0.0 kg"),
        (526, "Waist-Hip Ratio", None),
        (582, "0.90", None),
        (648, "Visceral Fat Level", None),
        (704, "Level 7", None),
        (774, "Research Parameters", None),
        (830, "Basal Metabolic Rate", "1683 kcal"),
        (886, "Recommended calorie", "2397 kcal"),
    ]
    for y, label, val in right_rows:
        put(500, y, label)
        if val is not None:
            put(755, y, val)

    return img


def _build_baseline_270_boxes(model_header: str = "[InBody270]") -> list[RawDetection]:
    """2-column InBody boxes (`173cm`, `Weight=80.0`, `SMM=35.0`, `BFM=16.0`, `PBF=20.0%`, `BMI=26.7`)."""
    return [
        _box(40, 40, 210, 64, model_header, 0.99),
        _box(40, 96, 150, 120, "173cm", 0.98),
        _box(510, 96, 770, 120, "2026.11.28. 21:03", 0.99),
        # Left pane
        _box(40, 210, 355, 234, "Body Composition Analysis", 0.98),
        _box(40, 266, 180, 290, "Weight", 0.98),
        _box(310, 266, 395, 290, "80.0", 0.98),
        _box(40, 336, 310, 360, "Muscle-Fat Analysis", 0.98),
        _box(40, 392, 180, 416, "Weight", 0.98),
        _box(310, 392, 395, 416, "80.0", 0.98),
        _box(40, 448, 260, 472, "SMM", 0.98),
        _box(310, 448, 395, 472, "35.0", 0.98),
        _box(40, 504, 260, 528, "Body Fat Mass", 0.98),
        _box(310, 504, 395, 528, "16.0", 0.98),
        _box(40, 574, 260, 598, "Obesity Analysis", 0.98),
        _box(40, 630, 180, 654, "BMI", 0.98),
        _box(310, 630, 395, 654, "26.7", 0.98),
        _box(40, 686, 180, 710, "PBF", 0.98),
        _box(310, 686, 395, 710, "20.0", 0.98),
        # Right pane (each metric appears once without cross-section consensus)
        _box(500, 210, 700, 234, "InBody Score", 0.98),
        _box(540, 266, 730, 292, "82/100 Points", 0.98),
        _box(500, 336, 710, 360, "Weight Control", 0.98),
        _box(500, 392, 680, 416, "Fat Control", 0.98),
        _box(755, 392, 860, 416, "-4.0 kg", 0.98),
        _box(500, 448, 700, 472, "Muscle Control", 0.98),
        _box(755, 448, 860, 472, "+1.5 kg", 0.98),
        _box(500, 518, 710, 542, "Waist-Hip Ratio", 0.98),
        _box(560, 574, 650, 598, "0.88", 0.98),
        _box(500, 644, 725, 668, "Visceral Fat Level", 0.98),
        _box(550, 700, 680, 724, "Level 7", 0.98),
        _box(500, 770, 745, 794, "Research Parameters", 0.98),
        _box(500, 826, 740, 850, "Basal Metabolic Rate", 0.98),
        _box(755, 826, 865, 850, "1710 kcal", 0.98),
        _box(500, 882, 745, 906, "Recommended calorie intake", 0.98),
        _box(755, 882, 865, 906, "2350 kcal", 0.98),
    ]


def test_tc_v2_o01a_mvp_auto_orients_90_and_270_rotated_sheets() -> None:
    """TC-V2-O01a [MVP — FN-03.2, R1.6]: 90° and 270° rotated captures auto-orient and extract cleanly."""
    upright = _render_two_column_sheet()
    rotations = (
        ("90_cw", upright.transpose(Image.Transpose.ROTATE_270)),
        ("270_cw", upright.transpose(Image.Transpose.ROTATE_90)),
    )

    with TestClient(app) as client:
        for label, rotated_img in rotations:
            res = client.post(
                "/extract",
                json={"imageBase64": _encode_pil_image(rotated_img), "mimeType": "image/jpeg"},
            )
            assert res.status_code == 200, f"{label} returned HTTP {res.status_code}"
            body = res.json()
            assert body["isValidInBodySheet"] is True, f"{label} failed extraction: {body}"
            metrics = body["extraction"]["metrics"]
            assert metrics["weightKg"] == pytest.approx(79.2, abs=0.15)
            assert metrics["skeletalMuscleMassKg"] == pytest.approx(34.5, abs=0.15)
            assert metrics["inbodyScore"] == 77


def test_tc_v2_o01b_hardening_auto_orients_180_upside_down_sheet_with_orientation_warning() -> None:
    """TC-V2-O01b [Hardening — FN-03.2, Section 4.3, R1.6]: 180° upside-down sheet auto-orients and emits rotation warning."""
    upright = _render_two_column_sheet()
    upside_down = upright.transpose(Image.Transpose.ROTATE_180)

    with TestClient(app) as client:
        res = client.post(
            "/extract",
            json={"imageBase64": _encode_pil_image(upside_down), "mimeType": "image/jpeg"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["isValidInBodySheet"] is True, f"180° upside-down sheet rejected: {body}"
        metrics = body["extraction"]["metrics"]
        warnings = body["extraction"]["warnings"]
        assert metrics["weightKg"] == pytest.approx(79.2, abs=0.15)
        assert metrics["skeletalMuscleMassKg"] == pytest.approx(34.5, abs=0.15)
        assert metrics["inbodyScore"] == 77
        assert any("180" in w.lower() or "rotat" in w.lower() or "orient" in w.lower() for w in warnings)


def test_tc_v2_o02_mvp_converts_imperial_lbs_mass_metrics_to_canonical_kg() -> None:
    """TC-V2-O02 [MVP — FN-03.2]: Converts all 5 mass metrics from lbs to kg (* 0.45359237) + warning."""
    parser_fn = _resolve_parser()
    lbs_to_kg = 0.45359237

    imperial_boxes: list[RawDetection] = [
        _box(40, 40, 200, 64, "[InBody270]", 0.99),
        _box(510, 96, 770, 120, "2026.11.28. 21:03", 0.99),
        _box(40, 210, 355, 234, "Body Composition Analysis", 0.98),
        _box(40, 266, 180, 290, "Weight (lbs)", 0.99),
        _box(295, 266, 415, 290, "176.4 lbs", 0.99),
        _box(40, 336, 310, 360, "Muscle-Fat Analysis", 0.98),
        _box(40, 392, 180, 416, "Weight (lbs)", 0.99),
        _box(295, 392, 415, 416, "176.4 lbs", 0.99),
        _box(40, 448, 260, 472, "SMM (lbs)", 0.99),
        _box(295, 448, 415, 472, "77.2 lbs", 0.99),
        _box(40, 504, 275, 528, "Body Fat Mass (lbs)", 0.98),
        _box(295, 504, 415, 528, "35.3 lbs", 0.99),
        _box(40, 574, 260, 598, "Obesity Analysis", 0.98),
        _box(40, 630, 180, 654, "BMI", 0.99),
        _box(310, 630, 395, 654, "25.8", 0.99),
        _box(40, 686, 180, 710, "PBF", 0.99),
        _box(310, 686, 395, 710, "20.0", 0.99),
        _box(500, 210, 700, 234, "InBody Score", 0.98),
        _box(540, 266, 730, 292, "82/100 Points", 0.99),
        _box(500, 336, 710, 360, "Weight Control", 0.98),
        _box(500, 392, 680, 416, "Fat Control", 0.98),
        _box(740, 392, 865, 416, "-11.0 lbs", 0.99),
        _box(500, 448, 700, 472, "Muscle Control", 0.98),
        _box(740, 448, 865, 472, "+4.4 lbs", 0.99),
        _box(500, 644, 725, 668, "Visceral Fat Level", 0.98),
        _box(550, 700, 680, 724, "Level 6", 0.99),
        _box(500, 770, 745, 794, "Research Parameters", 0.98),
        _box(500, 826, 740, 850, "Basal Metabolic Rate", 0.98),
        _box(755, 826, 865, 850, "1720 kcal", 0.99),
    ]

    result = _to_dict(parser_fn(imperial_boxes, IMG_SHAPE_A4_1280))
    assert result["isValidInBodySheet"] is True
    metrics = result["extraction"]["metrics"]
    warnings = result["extraction"]["warnings"]

    assert metrics["weightKg"] == pytest.approx(176.4 * lbs_to_kg, abs=0.1)
    assert metrics["skeletalMuscleMassKg"] == pytest.approx(77.2 * lbs_to_kg, abs=0.1)
    assert metrics["bodyFatMassKg"] == pytest.approx(35.3 * lbs_to_kg, abs=0.1)
    assert metrics["fatControlKg"] == pytest.approx(-11.0 * lbs_to_kg, abs=0.1)
    assert metrics["muscleControlKg"] == pytest.approx(4.4 * lbs_to_kg, abs=0.1)
    assert any("lbs" in w.lower() or "imperial" in w.lower() for w in warnings)


def test_tc_v2_o03_hardening_enforces_16mp_max_image_pixels_against_decompression_bombs() -> None:
    """TC-V2-O03 [Hardening — NFN, AC-9, R6.3]: Enforces Image.MAX_IMAGE_PIXELS <= 16_000_000 and rejects 18MP PNG."""
    assert Image.MAX_IMAGE_PIXELS is not None
    assert Image.MAX_IMAGE_PIXELS <= 16_000_000, (
        f"Expected Image.MAX_IMAGE_PIXELS <= 16_000_000 (4096x4096), got {Image.MAX_IMAGE_PIXELS}"
    )

    # Craft a tiny compressed 18,000,000-pixel (4500x4000) solid white PNG (~25 KB base64)
    saved_cap = Image.MAX_IMAGE_PIXELS
    try:
        Image.MAX_IMAGE_PIXELS = None
        bomb_img = Image.new("RGB", (4500, 4000), color=(255, 255, 255))
        bomb_b64 = _encode_pil_image(bomb_img, fmt="PNG")
    finally:
        Image.MAX_IMAGE_PIXELS = saved_cap

    with TestClient(app) as client:
        res = client.post(
            "/extract",
            json={"imageBase64": bomb_b64, "mimeType": "image/png"},
        )
        assert res.status_code in (400, 413, 422), (
            f"Expected 18MP decompression bomb to be rejected with 400/413/422, got {res.status_code}"
        )


def test_tc_v2_o04_hardening_bounds_concurrent_ocr_executions_with_async_semaphore() -> None:
    """TC-V2-O04 [Hardening — NFN, AC-9, R8.4]: Concurrent /extract requests queue behind MAX_CONCURRENT_OCR <= 2."""
    original_engine = ocr.get_ocr_engine()
    lock = threading.Lock()
    active_workers = 0
    peak_workers = 0

    class _SlowStubEngine:
        engine_name = "rapidocr-onnxruntime"
        use_cls = True

        def detect(self, _rgb_image: np.ndarray) -> list[RawDetection]:
            nonlocal active_workers, peak_workers
            with lock:
                active_workers += 1
                if active_workers > peak_workers:
                    peak_workers = active_workers
            try:
                time.sleep(0.08)
                return []
            finally:
                with lock:
                    active_workers -= 1

    small_blank_b64 = _encode_pil_image(Image.new("RGB", (120, 120), color=(255, 255, 255)))

    async def _fire_parallel_requests() -> list[int]:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            tasks = [
                client.post(
                    "/extract",
                    json={"imageBase64": small_blank_b64, "mimeType": "image/jpeg"},
                )
                for _ in range(5)
            ]
            responses = await asyncio.gather(*tasks)
            return [r.status_code for r in responses]

    ocr.reset_ocr_engine(_SlowStubEngine())  # type: ignore[arg-type]
    try:
        statuses = asyncio.run(_fire_parallel_requests())
    finally:
        ocr.reset_ocr_engine(original_engine)

    assert statuses == [200, 200, 200, 200, 200]
    assert peak_workers <= 2, (
        f"Expected MAX_CONCURRENT_OCR semaphore to bound concurrent workers to <= 2, observed {peak_workers}"
    )
    assert hasattr(main_module, "MAX_CONCURRENT_OCR") or hasattr(main_module, "_ocr_semaphore")


def test_tc_v2_o05_hardening_disables_diagnostic_post_ocr_outside_dev_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TC-V2-O05 [Hardening — AC-9, R6.2]: Diagnostic POST /ocr is disabled/gated when running in production mode."""
    monkeypatch.setenv("NODE_ENV", "production")
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("OCR_ENV", "production")
    monkeypatch.delenv("ENABLE_DIAGNOSTIC_OCR", raising=False)

    blank_b64 = _encode_pil_image(Image.new("RGB", (120, 120), color=(255, 255, 255)))

    with TestClient(app) as client:
        ocr_res = client.post(
            "/ocr",
            json={"imageBase64": blank_b64, "mimeType": "image/jpeg"},
        )
        assert ocr_res.status_code in (403, 404), (
            f"Diagnostic POST /ocr leaks raw header PII and MUST return 403/404 in production, got {ocr_res.status_code}"
        )

        # Production endpoints GET /health and POST /extract must remain operational
        assert client.get("/health").status_code == 200
        assert (
            client.post(
                "/extract",
                json={"imageBase64": blank_b64, "mimeType": "image/jpeg"},
            ).status_code
            == 200
        )


def test_tc_v2_o06_hardening_flags_single_candidate_pbf_and_bmi_physics_contradictions() -> None:
    """TC-V2-O06 [Hardening — FN-03.2, AC-8, R3.3]: Single-candidate PBF/BMI contradicting physics downgrades to 'low' + warning."""
    parser_fn = _resolve_parser()

    # Subject: 173cm, Weight=80.0 kg, BFM=16.0 kg -> Expected PBF = 20.0%, Expected BMI = 26.73
    # Inject OCR misread: single PBF = 38.0% (diff 18% > 2.5%) and single BMI = 34.0 (diff 7.27 > 1.5)
    contradictory_boxes: list[RawDetection] = []
    for quad, txt, conf in _build_baseline_270_boxes():
        if txt == "26.7":
            contradictory_boxes.append((quad, "34.0", 0.97))
        elif txt == "20.0":
            contradictory_boxes.append((quad, "38.0", 0.97))
        else:
            contradictory_boxes.append((quad, txt, conf))

    result = _to_dict(parser_fn(contradictory_boxes, IMG_SHAPE_A4_1280))
    assert result["isValidInBodySheet"] is True

    confidence = result["extraction"]["confidence"]
    warnings = result["extraction"]["warnings"]
    combined_warnings = " ".join(warnings).lower()

    assert confidence["bodyFatPercentage"] == "low"
    assert confidence["bmi"] == "low"
    assert "pbf" in combined_warnings or "body fat" in combined_warnings
    assert "bmi" in combined_warnings


def test_tc_v2_o07_hardening_warns_and_downgrades_on_multi_section_disagreement_above_0_5() -> None:
    """TC-V2-O07 [Hardening — AC-8, R3.6]: Divergent Weight candidates across BCA (74.2) and MFA (79.2) emit warning & downgrade confidence."""
    parser_fn = _resolve_parser()

    divergent_boxes: list[RawDetection] = []
    seen_first_weight = False
    for quad, txt, conf in _build_baseline_270_boxes():
        if txt == "80.0" and not seen_first_weight:
            seen_first_weight = True
            divergent_boxes.append((quad, "74.2", 0.97))
        elif txt == "80.0" and seen_first_weight:
            divergent_boxes.append((quad, "79.2", 0.96))
        else:
            divergent_boxes.append((quad, txt, conf))

    result = _to_dict(parser_fn(divergent_boxes, IMG_SHAPE_A4_1280))
    assert result["isValidInBodySheet"] is True

    confidence = result["extraction"]["confidence"]
    warnings = result["extraction"]["warnings"]

    assert confidence["weightKg"] in ("medium", "low"), (
        f"Expected divergent multi-section weightKg confidence to downgrade from 'high', got {confidence['weightKg']!r}"
    )
    assert len(warnings) > 0, "Expected warning when BCA and MFA Weight candidates diverge by > 0.5 kg"


def test_tc_v2_o08_hardening_caps_uncorroborated_single_section_numeric_confidence_at_medium() -> None:
    """TC-V2-O08 [Hardening — Section 4.3, AC-8, R7.4]: Single-section uncorroborated numbers cap at 'medium' (never 'high')."""
    parser_fn = _resolve_parser()
    result = _to_dict(parser_fn(_build_baseline_270_boxes(), IMG_SHAPE_A4_1280))
    assert result["isValidInBodySheet"] is True

    confidence = result["extraction"]["confidence"]

    # Right-pane metrics appear only once on the sheet and have no closed-form physics equation:
    # Even with ONNX score 0.98, confidence MUST be capped at 'medium' (never 'high').
    for single_section_key in (
        "inbodyScore",
        "visceralFatLevel",
        "bmrKcal",
        "recommendedCalorieKcal",
        "waistHipRatio",
        "fatControlKg",
        "muscleControlKg",
    ):
        assert confidence[single_section_key] in ("medium", "low"), (
            f"Uncorroborated single-section metric {single_section_key!r} must cap at 'medium', got {confidence[single_section_key]!r}"
        )


def test_tc_v2_o09_hardening_emits_low_resolution_warning_and_caps_confidence_below_600px() -> None:
    """TC-V2-O09 [Hardening — AC-8, R1.7]: Images with max(width, height) < 600px emit low-res warning & cap confidence at 'medium'."""
    parser_fn = _resolve_parser()

    # Scale 905x1280 coordinates down into a 380x540 thumbnail (max(w, h) = 540 < 600px)
    sx = 380.0 / 905.0
    sy = 540.0 / 1280.0
    low_res_boxes: list[RawDetection] = [
        ([[pt[0] * sx, pt[1] * sy] for pt in quad], txt, conf)
        for quad, txt, conf in _build_baseline_270_boxes()
    ]

    result = _to_dict(parser_fn(low_res_boxes, (540, 380, 3)))
    assert result["isValidInBodySheet"] is True

    warnings = result["extraction"]["warnings"]
    confidence = result["extraction"]["confidence"]

    assert any("resolution" in w.lower() or "600" in w.lower() for w in warnings), (
        f"Expected low-resolution (< 600px) warning, got {warnings!r}"
    )
    assert all(level in ("medium", "low") for level in confidence.values()), (
        f"Expected all field confidences on < 600px image to cap at 'medium'/'low', got {confidence!r}"
    )


def test_tc_v2_o10_hardening_warns_on_non_270_models_and_rejects_third_party_brands() -> None:
    """TC-V2-O10 [Hardening — AC-8, R2.1 & R2.3]: Non-270/270S InBody models emit review warning; Accuniq/Tanita sheets are rejected."""
    parser_fn = _resolve_parser()

    # Sub-case A (R2.1): InBody 770 (outside verified 270 / 270S layouts) -> must emit unverified-model warning
    inbody_770_result = _to_dict(
        parser_fn(_build_baseline_270_boxes(model_header="[InBody770]"), IMG_SHAPE_A4_1280)
    )
    assert inbody_770_result["isValidInBodySheet"] is True
    warnings_770 = " ".join(inbody_770_result["extraction"]["warnings"]).lower()
    assert "770" in warnings_770 or "model" in warnings_770 or "verified" in warnings_770, (
        f"Expected unverified-model warning for InBody 770, got {inbody_770_result['extraction']['warnings']!r}"
    )

    # Sub-case B (R2.3): Third-party competitor body composition sheet (Accuniq / Tanita)
    # Even when generic Weight / SMM / BMI labels appear, negative brand check MUST reject!
    accuniq_boxes = [
        _box(40, 40, 260, 64, "ACCUNIQ BC380", 0.99) if txt == "[InBody270]" else (quad, txt, conf)
        for quad, txt, conf in _build_baseline_270_boxes()
    ]
    accuniq_result = _to_dict(parser_fn(accuniq_boxes, IMG_SHAPE_A4_1280))
    assert accuniq_result["isValidInBodySheet"] is False, (
        f"Expected third-party ACCUNIQ sheet to be rejected as non-InBody, got {accuniq_result!r}"
    )

    tanita_boxes = [
        _box(40, 40, 260, 64, "TANITA MC-780MA", 0.99) if txt == "[InBody270]" else (quad, txt, conf)
        for quad, txt, conf in _build_baseline_270_boxes()
    ]
    tanita_result = _to_dict(parser_fn(tanita_boxes, IMG_SHAPE_A4_1280))
    assert tanita_result["isValidInBodySheet"] is False, (
        f"Expected third-party TANITA sheet to be rejected as non-InBody, got {tanita_result!r}"
    )
