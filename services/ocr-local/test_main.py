"""Suite O — Pytest unit & HTTP integration tests for services/ocr-local."""

from __future__ import annotations

import base64
import sys
from collections.abc import Iterator
from io import BytesIO
from pathlib import Path
from typing import Any

_SERVICE_DIR = Path(__file__).resolve().parent
if str(_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVICE_DIR))

import numpy as np
import onnxruntime as ort
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from main import app
from ocr import (
    CpuRapidOcrEngine,
    get_ocr_engine,
    reset_ocr_engine,
    sort_ocr_lines,
)


def _encode_pil_image(img: Image.Image, fmt: str = "JPEG") -> str:
    buf = BytesIO()
    img.save(buf, format=fmt, quality=92)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _load_legible_font(size: int = 32) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in ("arial.ttf", "segoeui.ttf", "calibri.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _render_synthetic_inbody_sheet() -> Image.Image:
    """Create a high-contrast multi-column InBody sheet image for real ONNX OCR tests."""
    img = Image.new("RGB", (920, 420), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    font = _load_legible_font(30)

    draw.text((40, 36), "InBody 270S", fill=(0, 0, 0), font=font)
    draw.text((470, 36), "2026.11.28. 21:03", fill=(0, 0, 0), font=font)
    draw.text((40, 120), "Weight", fill=(0, 0, 0), font=font)
    draw.text((470, 120), "79.2 kg", fill=(0, 0, 0), font=font)
    draw.text((40, 204), "SMM", fill=(0, 0, 0), font=font)
    draw.text((470, 204), "34.5 kg", fill=(0, 0, 0), font=font)
    draw.text((40, 288), "PBF", fill=(0, 0, 0), font=font)
    draw.text((470, 288), "23.2 %", fill=(0, 0, 0), font=font)
    return img


@pytest.fixture(autouse=True)
def _restore_singleton_engine() -> Iterator[None]:
    original = get_ocr_engine()
    try:
        yield
    finally:
        reset_ocr_engine(original)


def test_tc_ocr_01_health_check_readiness() -> None:
    """TC-OCR-01: GET /health returns 200 OK confirming singleton RapidOCR readiness."""
    reset_ocr_engine(None)
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "engine": "rapidocr-onnxruntime",
    }


def test_tc_ocr_02_upright_sheet_and_yx_reading_order_sorting() -> None:
    """TC-OCR-02: Scrambled multi-column detections are clustered and sorted by (y, x) order."""
    scrambled_detections = [
        ([[460, 142], [580, 142], [580, 166], [460, 166]], "34,5 kg", 0.97),
        ([[24, 140], [320, 140], [320, 164], [24, 164]], "Khoi luong co xuong", 0.98),
        ([[460, 92], [570, 92], [570, 116], [460, 116]], "79,2 kg", 0.99),
        ([[24, 90], [180, 90], [180, 114], [24, 114]], "Can nang", 0.98),
        ([[380, 32], [620, 32], [620, 56], [380, 56]], "2026.11.28. 21:03", 0.99),
        ([[24, 30], [200, 30], [200, 54], [24, 54]], "InBody 270S", 0.99),
    ]

    sorted_result = sort_ocr_lines(scrambled_detections)
    assert sorted_result.text == (
        "InBody 270S 2026.11.28. 21:03\n"
        "Can nang 79,2 kg\n"
        "Khoi luong co xuong 34,5 kg"
    )
    assert [line.text for line in sorted_result.lines] == [
        "InBody 270S",
        "2026.11.28. 21:03",
        "Can nang",
        "79,2 kg",
        "Khoi luong co xuong",
        "34,5 kg",
    ]

    upright_b64 = _encode_pil_image(_render_synthetic_inbody_sheet(), fmt="JPEG")
    with TestClient(app) as client:
        response = client.post(
            "/ocr",
            json={"imageBase64": upright_b64, "mimeType": "image/jpeg"},
        )

    assert response.status_code == 200
    payload = response.json()
    text = payload["text"].strip()
    assert len(text) >= 20
    assert "InBody" in text
    assert "79.2" in text
    assert "34.5" in text

    rows = [row for row in text.split("\n") if row.strip()]
    weight_row = next((row for row in rows if "Weight" in row or "79.2" in row), "")
    assert weight_row.find("Weight") < weight_row.find("79.2")


def test_tc_ocr_03_rotated_90_and_270_sheets_use_cls_true_and_bgr_conversion() -> None:
    """TC-OCR-03: Engine enforces use_cls=True, converts RGB->BGR, and reads rotated sheets."""
    captured_calls: list[dict[str, Any]] = []

    def stub_backend_factory(*, use_cls: bool) -> Any:
        def _runner(img: np.ndarray, **kwargs: Any) -> tuple[list[Any], list[float]]:
            captured_calls.append(
                {
                    "init_use_cls": use_cls,
                    "call_use_cls": kwargs.get("use_cls"),
                    "pixel_bgr": tuple(int(c) for c in img[0, 0]),
                }
            )
            return ([([[10, 10], [180, 10], [180, 36], [10, 36]], "InBody 270S", 0.99)], [0.01])

        return _runner

    rgb_red = np.zeros((16, 16, 3), dtype=np.uint8)
    rgb_red[:, :] = [255, 16, 32]
    stub_engine = CpuRapidOcrEngine(use_cls=True, backend_factory=stub_backend_factory)
    stub_engine.detect(rgb_red)

    assert len(captured_calls) == 1
    assert captured_calls[0]["init_use_cls"] is True
    assert captured_calls[0]["call_use_cls"] is True
    assert captured_calls[0]["pixel_bgr"] == (32, 16, 255)

    base_sheet = _render_synthetic_inbody_sheet()
    rotated_90_cw = base_sheet.transpose(Image.Transpose.ROTATE_270)
    rotated_270_cw = base_sheet.transpose(Image.Transpose.ROTATE_90)

    with TestClient(app) as client:
        for rotated_img in (rotated_90_cw, rotated_270_cw):
            res = client.post(
                "/ocr",
                json={
                    "imageBase64": _encode_pil_image(rotated_img, fmt="JPEG"),
                    "mimeType": "image/jpeg",
                },
            )
            assert res.status_code == 200
            recognized = res.json()["text"]
            assert len(recognized.strip()) >= 20
            assert "InBody" in recognized
            assert "79.2" in recognized


def test_tc_ocr_04_blank_solid_color_image_returns_empty_200() -> None:
    """TC-OCR-04: Blank white image returns HTTP 200 with empty text and lines (no crash)."""
    blank_white = Image.new("RGB", (640, 480), color=(255, 255, 255))
    blank_b64 = _encode_pil_image(blank_white, fmt="JPEG")

    with TestClient(app) as client:
        response = client.post(
            "/ocr",
            json={"imageBase64": blank_b64, "mimeType": "image/jpeg"},
        )

    assert response.status_code == 200
    assert response.json() == {"text": "", "lines": []}


def test_tc_ocr_05_invalid_or_corrupted_payloads_return_4xx_and_keep_worker_healthy() -> None:
    """TC-OCR-05: Empty, malformed, unsupported MIME, or corrupted image bytes return 400/422 cleanly."""
    corrupted_bytes_b64 = base64.b64encode(b"not-a-valid-image-binary-stream").decode("ascii")
    truncated_jpeg_b64 = base64.b64encode(b"\xff\xd8\xff\xe0\x00\x10JFIF").decode("ascii")
    valid_blank_b64 = _encode_pil_image(Image.new("RGB", (64, 64), color=(255, 255, 255)))

    bad_payloads = [
        {"imageBase64": "", "mimeType": "image/jpeg"},
        {"imageBase64": "    ", "mimeType": "image/jpeg"},
        {"imageBase64": "%%%invalid-base64%%%", "mimeType": "image/jpeg"},
        {"imageBase64": valid_blank_b64, "mimeType": "application/pdf"},
        {"imageBase64": corrupted_bytes_b64, "mimeType": "image/jpeg"},
        {"imageBase64": truncated_jpeg_b64, "mimeType": "image/jpeg"},
    ]

    with TestClient(app) as client:
        for endpoint in ("/ocr", "/extract"):
            for bad_payload in bad_payloads:
                res = client.post(endpoint, json=bad_payload)
                assert res.status_code in (400, 422)
                assert "detail" in res.json()

        health_res = client.get("/health")
        assert health_res.status_code == 200
        assert health_res.json()["status"] == "ok"


def test_tc_ocr_06_cpu_only_execution_invariant_and_singleton_reuse() -> None:
    """TC-OCR-06: ONNX sessions run strictly on CPUExecutionProvider (0 MB GPU VRAM) and reuse one singleton."""
    providers = ort.get_available_providers()
    assert "CPUExecutionProvider" in providers
    assert "CUDAExecutionProvider" not in providers

    with TestClient(app) as client:
        engine_before = get_ocr_engine()
        assert engine_before.use_cls is True

        blank_b64 = _encode_pil_image(Image.new("RGB", (128, 128), color=(255, 255, 255)))
        res_1 = client.post("/ocr", json={"imageBase64": blank_b64, "mimeType": "image/jpeg"})
        res_2 = client.get("/health")
        engine_after = get_ocr_engine()

    assert res_1.status_code == 200
    assert res_2.status_code == 200
    assert engine_before is engine_after

    backend = engine_before.backend
    checked_sessions = 0
    for sub_attr in ("text_det", "text_cls", "text_rec"):
        sub_module = getattr(backend, sub_attr, None)
        infer = getattr(sub_module, "infer", None)
        session = getattr(infer, "session", None)
        if session is not None and hasattr(session, "get_providers"):
            active_providers = session.get_providers()
            assert active_providers == ["CPUExecutionProvider"]
            checked_sessions += 1

    assert checked_sessions >= 1


def test_tc_ocr_07_post_extract_parses_real_1280px_vn_and_en_sheets_deterministically() -> None:
    """TC-OCR-07: POST /extract deterministically parses 1280px-compressed InBody 270S (VI) & 270 (EN) sheets."""
    demo_dir = _SERVICE_DIR.parent.parent / "apps" / "demo"
    vn_path = demo_dir / "inbody-vn.jpg"
    en_path = demo_dir / "inbody-en.jpg"
    if not vn_path.exists() or not en_path.exists():
        pytest.skip("Sample InBody sheets not present in apps/demo")

    def _load_mobile_1280_b64(img_path: Path) -> str:
        with Image.open(img_path) as im:
            rgb = im.convert("RGB")
            rgb.thumbnail((1280, 1280))
            buf = BytesIO()
            rgb.save(buf, format="JPEG", quality=80)
            return base64.b64encode(buf.getvalue()).decode("ascii")

    with TestClient(app) as client:
        vn_res = client.post(
            "/extract",
            json={"imageBase64": _load_mobile_1280_b64(vn_path), "mimeType": "image/jpeg"},
        )
        assert vn_res.status_code == 200
        vn_body = vn_res.json()
        assert vn_body["isValidInBodySheet"] is True
        vn_m = vn_body["extraction"]["metrics"]
        assert vn_m["measuredAt"] == "2026-11-28T21:03:00.000Z"
        assert vn_m["weightKg"] == 79.2
        assert vn_m["skeletalMuscleMassKg"] == 34.5
        assert vn_m["bodyFatMassKg"] == 18.4
        assert vn_m["bodyFatPercentage"] == 23.2
        assert vn_m["bmi"] == 26.5
        assert vn_m["visceralFatLevel"] == 7
        assert vn_m["bmrKcal"] == 1683
        assert vn_m["inbodyScore"] == 77
        assert vn_m["waistHipRatio"] == 0.9
        assert vn_m["recommendedCalorieKcal"] == 2397
        assert vn_m["fatControlKg"] == -7.7
        assert vn_m["muscleControlKg"] == 0.0
        assert vn_m["deviceModel"] == "InBody 270S"

        en_res = client.post(
            "/extract",
            json={"imageBase64": _load_mobile_1280_b64(en_path), "mimeType": "image/jpeg"},
        )
        assert en_res.status_code == 200
        en_body = en_res.json()
        assert en_body["isValidInBodySheet"] is True
        en_m = en_body["extraction"]["metrics"]
        assert en_m["measuredAt"] == "2025-12-24T07:42:00.000Z"
        assert en_m["weightKg"] == 89.9
        assert en_m["skeletalMuscleMassKg"] == 34.5
        assert en_m["bodyFatMassKg"] == 29.1
        assert en_m["bodyFatPercentage"] == 32.4
        assert en_m["bmi"] == 30.0
        assert en_m["visceralFatLevel"] == 13
        assert en_m["bmrKcal"] == 1683
        assert en_m["inbodyScore"] == 66
        assert en_m["waistHipRatio"] == 1.01
        assert en_m["recommendedCalorieKcal"] == 2595
        assert en_m["fatControlKg"] == -18.4
        assert en_m["muscleControlKg"] == 0.0
        assert en_m["deviceModel"] == "InBody 270"
