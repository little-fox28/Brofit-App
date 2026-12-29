"""Suite P — Unit & HTTP integration tests for Pure-OCR Deterministic Spatial Parser.

Covers TC-P1 through TC-P6:
  - TC-P1: Vietnamese InBody 270S 2-column OCR boxes with missing diacritics, comma decimals,
           and tight-kerning 1280px tokens ("Mircdo7", "Lugcakhyenghinp2397kl", "2026.11.28.21:03").
  - TC-P2: English InBody 270 2-column OCR boxes ("24. 12. 2025 07:42" / "24.12.202507:42").
  - TC-P3: 90°-clockwise & 270°-clockwise rotated InBody sheets via POST /extract.
  - TC-P4: Partial / obscured right-pane sheet -> isValidInBodySheet=True with None + 'low' confidence.
  - TC-P5: Imperial lbs sheet -> deterministic conversion (* 0.45359237) to canonical kg + warning.
  - TC-P6: Blank image, < 20 OCR chars, or random non-InBody receipt -> isValidInBodySheet=False.
"""

from __future__ import annotations

import base64
import sys
from collections.abc import Sequence
from io import BytesIO
from pathlib import Path
from typing import Any

_SERVICE_DIR = Path(__file__).resolve().parent
if str(_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVICE_DIR))

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from main import app
from ocr import INBODY_METRIC_KEYS, parse_inbody_ocr

IMG_SHAPE_A4_1280 = (1280, 905, 3)

RawDetection = tuple[list[list[float]], str, float]


def _box(x0: float, y0: float, x1: float, y1: float, text: str, conf: float = 0.96) -> RawDetection:
    return ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], text, conf)


def _to_plain_dict(result: Any) -> dict[str, Any]:
    if isinstance(result, dict):
        return result
    if hasattr(result, "model_dump"):
        dumped = result.model_dump()
        assert isinstance(dumped, dict)
        return dumped
    raise TypeError(f"Unsupported parser return type: {type(result)!r}")


def _encode_pil_jpeg(img: Image.Image) -> str:
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _load_legible_font(size: int = 24) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in ("arial.ttf", "segoeui.ttf", "calibri.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _render_two_column_inbody_sheet_image() -> Image.Image:
    img = Image.new("RGB", (905, 1280), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    font = _load_legible_font(24)

    draw.text((40, 40), "[InBody270]", fill=(0, 0, 0), font=font)
    draw.text((40, 96), "ID: BROFIT01", fill=(0, 0, 0), font=font)
    draw.text((250, 96), "173cm", fill=(0, 0, 0), font=font)
    draw.text((510, 96), "2026.11.28. 21:03", fill=(0, 0, 0), font=font)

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
    for y, label, value in left_rows:
        draw.text((40, y), label, fill=(0, 0, 0), font=font)
        if value is not None:
            draw.text((310, y), value, fill=(0, 0, 0), font=font)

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
    for y, label, value in right_rows:
        draw.text((500, y), label, fill=(0, 0, 0), font=font)
        if value is not None:
            draw.text((755, y), value, fill=(0, 0, 0), font=font)

    return img


def _build_vn_270s_noisy_boxes() -> list[RawDetection]:
    return [
        _box(40, 40, 210, 64, "[InBody270S]", 0.99),
        _box(40, 96, 150, 120, "173cm", 0.97),
        _box(520, 96, 760, 120, "2026.11.28.21:03", 0.98),
        _box(40, 210, 360, 234, "Phan tich thanh phan co the", 0.95),
        _box(40, 266, 200, 290, "Trong luong", 0.96),
        _box(310, 266, 395, 290, "79,2", 0.99),
        _box(40, 336, 280, 360, "Phan tich mo co", 0.95),
        _box(40, 392, 180, 416, "Can nang", 0.96),
        _box(310, 392, 395, 416, "79,2", 0.99),
        _box(40, 448, 285, 472, "Khoi luong co xuong", 0.96),
        _box(310, 448, 395, 472, "34,5", 0.98),
        _box(40, 504, 285, 528, "Khoi luong mo co the", 0.95),
        _box(310, 504, 395, 528, "18,4", 0.98),
        _box(40, 574, 265, 598, "Phan tich beo phi", 0.95),
        _box(40, 630, 245, 654, "Chi so khoi co the BMI", 0.96),
        _box(310, 630, 395, 654, "26,5", 0.98),
        _box(40, 686, 270, 710, "Phan tram mo co the PBF", 0.96),
        _box(310, 686, 395, 710, "23,2", 0.98),
        _box(500, 210, 710, 234, "Diem so InBody", 0.97),
        _box(540, 266, 710, 292, "77/100 diem", 0.98),
        _box(500, 336, 740, 360, "Kiem soat can nang", 0.96),
        _box(500, 392, 725, 416, "Kiem soat luong mo", 0.96),
        _box(760, 392, 855, 416, "-7,7 kg", 0.98),
        _box(500, 448, 715, 472, "Kiem soat co bap", 0.96),
        _box(760, 448, 855, 472, "0,0 kg", 0.98),
        _box(500, 518, 700, 542, "Ty le eo-hong", 0.96),
        _box(560, 574, 650, 598, "0,90", 0.97),
        _box(500, 644, 710, 668, "Muc mo noi tang", 0.95),
        _box(550, 700, 680, 724, "Mircdo7", 0.91),
        _box(500, 770, 735, 794, "Thong so nghien cuu", 0.95),
        _box(500, 826, 755, 850, "Ty le trao doi chat co ban", 0.95),
        _box(765, 826, 865, 850, "1683 kcal", 0.98),
        _box(500, 882, 855, 906, "Lugcakhyenghinp2397kl", 0.89),
    ]


def _build_en_270_boxes() -> list[RawDetection]:
    return [
        _box(40, 40, 200, 64, "[InBody270]", 0.99),
        _box(40, 96, 150, 120, "173cm", 0.98),
        _box(510, 96, 770, 120, "24. 12. 2025 07:42", 0.99),
        _box(40, 210, 355, 234, "Body Composition Analysis", 0.98),
        _box(40, 266, 180, 290, "Weight", 0.99),
        _box(310, 266, 395, 290, "89.9", 0.99),
        _box(40, 336, 310, 360, "Muscle-Fat Analysis", 0.98),
        _box(40, 392, 180, 416, "Weight", 0.99),
        _box(310, 392, 395, 416, "89.9", 0.99),
        _box(40, 448, 280, 472, "SMM", 0.99),
        _box(310, 448, 395, 472, "34.5", 0.99),
        _box(40, 504, 260, 528, "Body Fat Mass", 0.98),
        _box(310, 504, 395, 528, "29.1", 0.99),
        _box(40, 574, 260, 598, "Obesity Analysis", 0.98),
        _box(40, 630, 180, 654, "BMI", 0.99),
        _box(310, 630, 395, 654, "30.0", 0.99),
        _box(40, 686, 180, 710, "PBF", 0.99),
        _box(310, 686, 395, 710, "32.4", 0.99),
        _box(500, 210, 700, 234, "InBody Score", 0.98),
        _box(540, 266, 730, 292, "66/100 Points", 0.99),
        _box(500, 336, 710, 360, "Weight Control", 0.98),
        _box(500, 392, 680, 416, "Fat Control", 0.98),
        _box(755, 392, 860, 416, "-18.4 kg", 0.99),
        _box(500, 448, 700, 472, "Muscle Control", 0.98),
        _box(755, 448, 860, 472, "0.0 kg", 0.99),
        _box(500, 518, 710, 542, "Waist-Hip Ratio", 0.98),
        _box(560, 574, 650, 598, "1.01", 0.98),
        _box(500, 644, 725, 668, "Visceral Fat Level", 0.98),
        _box(550, 700, 680, 724, "Level 13", 0.99),
        _box(500, 770, 745, 794, "Research Parameters", 0.98),
        _box(500, 826, 740, 850, "Basal Metabolic Rate", 0.98),
        _box(755, 826, 865, 850, "1683 kcal", 0.99),
        _box(500, 882, 745, 906, "Recommended calorie intake", 0.97),
        _box(755, 882, 865, 906, "2595 kcal", 0.99),
    ]


def test_tc_p1_vietnamese_270s_diacritic_noise_comma_decimals_and_yyyy_mm_dd() -> None:
    payload = _to_plain_dict(parse_inbody_ocr(_build_vn_270s_noisy_boxes(), IMG_SHAPE_A4_1280))

    assert payload["isValidInBodySheet"] is True
    extraction = payload["extraction"]
    assert extraction is not None

    metrics = extraction["metrics"]
    confidence = extraction["confidence"]

    assert set(metrics.keys()) == set(INBODY_METRIC_KEYS)
    assert set(confidence.keys()) == set(INBODY_METRIC_KEYS)

    assert metrics["measuredAt"] == "2026-11-28T21:03:00.000Z"
    assert metrics["weightKg"] == pytest.approx(79.2, abs=0.05)
    assert metrics["skeletalMuscleMassKg"] == pytest.approx(34.5, abs=0.05)
    assert metrics["bodyFatMassKg"] == pytest.approx(18.4, abs=0.05)
    assert metrics["bodyFatPercentage"] == pytest.approx(23.2, abs=0.05)
    assert metrics["bmi"] == pytest.approx(26.5, abs=0.05)
    assert metrics["inbodyScore"] == 77
    assert metrics["waistHipRatio"] == pytest.approx(0.90, abs=0.01)
    assert metrics["visceralFatLevel"] == 7
    assert metrics["bmrKcal"] == 1683
    assert metrics["recommendedCalorieKcal"] == 2397
    assert metrics["fatControlKg"] == pytest.approx(-7.7, abs=0.05)
    assert metrics["muscleControlKg"] == pytest.approx(0.0, abs=0.05)
    assert metrics["deviceModel"] == "InBody 270S"


def test_tc_p2_english_270_sheet_and_dd_mm_yyyy_date() -> None:
    payload = _to_plain_dict(parse_inbody_ocr(_build_en_270_boxes(), IMG_SHAPE_A4_1280))

    assert payload["isValidInBodySheet"] is True
    metrics = payload["extraction"]["metrics"]

    assert metrics["measuredAt"] == "2025-12-24T07:42:00.000Z"
    assert metrics["weightKg"] == pytest.approx(89.9, abs=0.05)
    assert metrics["skeletalMuscleMassKg"] == pytest.approx(34.5, abs=0.05)
    assert metrics["bodyFatMassKg"] == pytest.approx(29.1, abs=0.05)
    assert metrics["bmi"] == pytest.approx(30.0, abs=0.05)
    assert metrics["bodyFatPercentage"] == pytest.approx(32.4, abs=0.05)
    assert metrics["inbodyScore"] == 66
    assert metrics["visceralFatLevel"] == 13
    assert metrics["bmrKcal"] == 1683
    assert metrics["recommendedCalorieKcal"] == 2595
    assert metrics["waistHipRatio"] == pytest.approx(1.01, abs=0.01)
    assert metrics["fatControlKg"] == pytest.approx(-18.4, abs=0.05)
    assert metrics["muscleControlKg"] == pytest.approx(0.0, abs=0.05)
    assert metrics["deviceModel"] == "InBody 270"

    tight_date_boxes = [
        _box(510, 96, 770, 120, "24.12.202507:42", 0.96) if "2025" in txt else (quad, txt, conf)
        for quad, txt, conf in _build_en_270_boxes()
    ]
    tight_payload = _to_plain_dict(parse_inbody_ocr(tight_date_boxes, IMG_SHAPE_A4_1280))
    assert tight_payload["isValidInBodySheet"] is True
    assert tight_payload["extraction"]["metrics"]["measuredAt"] == "2025-12-24T07:42:00.000Z"


def test_tc_p3_rotated_90_and_270_sheets_auto_orient_via_post_extract() -> None:
    base_sheet = _render_two_column_inbody_sheet_image()
    rotated_90_cw = base_sheet.transpose(Image.Transpose.ROTATE_270)
    rotated_270_cw = base_sheet.transpose(Image.Transpose.ROTATE_90)

    with TestClient(app) as client:
        for angle_label, rotated_img in (("90_cw", rotated_90_cw), ("270_cw", rotated_270_cw)):
            response = client.post(
                "/extract",
                json={
                    "imageBase64": _encode_pil_jpeg(rotated_img),
                    "mimeType": "image/jpeg",
                },
            )
            assert response.status_code == 200, f"POST /extract failed for {angle_label}"
            body = response.json()
            assert body["isValidInBodySheet"] is True, f"Rotated {angle_label} rejected: {body}"
            metrics = body["extraction"]["metrics"]
            assert metrics["measuredAt"] == "2026-11-28T21:03:00.000Z"
            assert metrics["weightKg"] == pytest.approx(79.2, abs=0.15)
            assert metrics["skeletalMuscleMassKg"] == pytest.approx(34.5, abs=0.15)
            assert metrics["inbodyScore"] == 77


def test_tc_p4_partial_obscured_sheet_returns_null_for_missing_fields_without_rejecting() -> None:
    partial_boxes = [
        (quad, txt, conf)
        for quad, txt, conf in _build_vn_270s_noisy_boxes()
        if max(pt[0] for pt in quad) < 480 or max(pt[1] for pt in quad) < 140
    ]

    payload = _to_plain_dict(parse_inbody_ocr(partial_boxes, IMG_SHAPE_A4_1280))

    assert payload["isValidInBodySheet"] is True
    metrics = payload["extraction"]["metrics"]
    confidence = payload["extraction"]["confidence"]

    assert metrics["measuredAt"] == "2026-11-28T21:03:00.000Z"
    assert metrics["weightKg"] == pytest.approx(79.2, abs=0.05)
    assert metrics["skeletalMuscleMassKg"] == pytest.approx(34.5, abs=0.05)
    assert metrics["bodyFatMassKg"] == pytest.approx(18.4, abs=0.05)
    assert metrics["bodyFatPercentage"] == pytest.approx(23.2, abs=0.05)

    for missing_key in (
        "inbodyScore",
        "visceralFatLevel",
        "bmrKcal",
        "recommendedCalorieKcal",
        "waistHipRatio",
        "fatControlKg",
        "muscleControlKg",
    ):
        assert metrics[missing_key] is None
        assert confidence[missing_key] == "low"


def test_tc_p5_imperial_lbs_sheet_converts_mass_fields_to_kg_with_warning() -> None:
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

    payload = _to_plain_dict(parse_inbody_ocr(imperial_boxes, IMG_SHAPE_A4_1280))

    assert payload["isValidInBodySheet"] is True
    extraction = payload["extraction"]
    metrics = extraction["metrics"]
    warnings = extraction["warnings"]

    assert metrics["weightKg"] == pytest.approx(176.4 * lbs_to_kg, abs=0.1)
    assert metrics["skeletalMuscleMassKg"] == pytest.approx(77.2 * lbs_to_kg, abs=0.1)
    assert metrics["bodyFatMassKg"] == pytest.approx(35.3 * lbs_to_kg, abs=0.1)
    assert metrics["fatControlKg"] == pytest.approx(-11.0 * lbs_to_kg, abs=0.1)
    assert metrics["muscleControlKg"] == pytest.approx(4.4 * lbs_to_kg, abs=0.1)

    assert metrics["bmi"] == pytest.approx(25.8, abs=0.05)
    assert metrics["bodyFatPercentage"] == pytest.approx(20.0, abs=0.05)
    assert metrics["inbodyScore"] == 82
    assert metrics["visceralFatLevel"] == 6
    assert metrics["bmrKcal"] == 1720

    assert any("lbs" in w.lower() or "imperial" in w.lower() for w in warnings)


def test_tc_p6_blank_short_or_non_inbody_receipt_returns_is_valid_false() -> None:
    blank_img = Image.new("RGB", (640, 480), color=(255, 255, 255))
    with TestClient(app) as client:
        blank_res = client.post(
            "/extract",
            json={"imageBase64": _encode_pil_jpeg(blank_img), "mimeType": "image/jpeg"},
        )

    assert blank_res.status_code == 200
    blank_body = blank_res.json()
    assert blank_body["isValidInBodySheet"] is False
    assert isinstance(blank_body.get("reason"), str) and len(blank_body["reason"]) > 0

    short_payload = _to_plain_dict(
        parse_inbody_ocr([_box(20, 20, 180, 44, "InBody 270", 0.92)], IMG_SHAPE_A4_1280)
    )
    assert short_payload["isValidInBodySheet"] is False

    receipt_boxes: list[RawDetection] = [
        _box(60, 40 + i * 44, 480, 64 + i * 44, line_text, 0.95)
        for i, line_text in enumerate(
            [
                "SAIGON ROASTERY COFFEE",
                "123 Nguyen Hue, District 1",
                "Order #4092 - Table 08",
                "Date: 2026-11-28 09:15",
                "1x Vietnamese Iced Coffee",
                "45,000 VND",
                "1x Almond Croissant",
                "55,000 VND",
                "1x Sparkling Mineral Water",
                "30,000 VND",
                "Subtotal: 130,000 VND",
                "VAT (8%): 10,400 VND",
                "Total Paid: 140,400 VND",
                "Thank you, see you soon!",
            ]
        )
    ]
    receipt_payload = _to_plain_dict(parse_inbody_ocr(receipt_boxes, IMG_SHAPE_A4_1280))
    assert receipt_payload["isValidInBodySheet"] is False
    assert isinstance(receipt_payload.get("reason"), str) and len(receipt_payload["reason"]) > 0
