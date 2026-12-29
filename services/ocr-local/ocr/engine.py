"""CPU-only singleton RapidOCR engine wrapper (0 MB GPU VRAM, use_cls=True)."""

from __future__ import annotations

import threading
from typing import Any, Callable

import numpy as np
import onnxruntime as ort

from .text_normalizer import normalize_inbody_ocr_text

# Raw detection triple: (4-point polygon box, recognized text, confidence score)
RawOcrDetection = tuple[list[list[float]], str, float]

try:
    from rapidocr_onnxruntime import RapidOCR as _RapidOcrBackend

    _BACKEND_KIND = "rapidocr_onnxruntime"
except ImportError:  # pragma: no cover - fallback for environments with rapidocr v3
    from rapidocr import RapidOCR as _RapidOcrBackend  # type: ignore[no-redef]

    _BACKEND_KIND = "rapidocr_v3"


class CpuRapidOcrEngine:
    """Thread-safe wrapper around CPU-only RapidOCR configured with text angle classification."""

    def __init__(
        self,
        *,
        use_cls: bool = True,
        normalize_text: bool = True,
        backend_factory: Callable[..., Any] | None = None,
    ) -> None:
        self.use_cls = use_cls
        self.normalize_text = normalize_text
        self.engine_name = "rapidocr-onnxruntime"

        available_providers = ort.get_available_providers()
        if "CPUExecutionProvider" not in available_providers:
            raise RuntimeError(
                f"CPUExecutionProvider is required for CPU-only execution; got {available_providers}"
            )

        if backend_factory is not None:
            self._backend = backend_factory(use_cls=use_cls)
        elif _BACKEND_KIND == "rapidocr_onnxruntime":
            self._backend = _RapidOcrBackend(
                use_cls=use_cls,
                det_use_cuda=False,
                cls_use_cuda=False,
                rec_use_cuda=False,
            )
        else:  # pragma: no cover
            self._backend = _RapidOcrBackend(
                params={
                    "Global.use_cls": use_cls,
                    "Global.log_level": "error",
                    "EngineConfig.onnxruntime.use_cuda": False,
                    "EngineConfig.onnxruntime.use_dml": False,
                }
            )

    @property
    def backend(self) -> Any:
        return self._backend

    def detect(self, rgb_image: np.ndarray) -> list[RawOcrDetection]:
        """Run CPU RapidOCR with angle classification (use_cls=self.use_cls) on an RGB ndarray."""
        raw_output = self._invoke_backend(rgb_image)
        return self._normalize_backend_output(raw_output)

    def _invoke_backend(self, rgb_image: np.ndarray) -> Any:
        # rapidocr_onnxruntime expects BGR channel ordering when passed a 3-channel ndarray.
        backend_image = (
            np.ascontiguousarray(rgb_image[..., ::-1])
            if isinstance(rgb_image, np.ndarray)
            and rgb_image.ndim == 3
            and rgb_image.shape[2] == 3
            else rgb_image
        )
        try:
            return self._backend(backend_image, use_cls=self.use_cls)
        except TypeError:
            return self._backend(backend_image)

    def _normalize_backend_output(self, raw_output: Any) -> list[RawOcrDetection]:
        if raw_output is None:
            return []

        if isinstance(raw_output, tuple) and len(raw_output) == 2:
            raw_items = raw_output[0]
            if not raw_items:
                return []
            detections: list[RawOcrDetection] = []
            for entry in raw_items:
                box_raw, txt_raw, score_raw = entry[0], entry[1], entry[2]
                text = str(txt_raw)
                if self.normalize_text:
                    text = normalize_inbody_ocr_text(text)
                quad = [[float(pt[0]), float(pt[1])] for pt in box_raw]
                detections.append((quad, text, float(score_raw)))
            return detections

        boxes = getattr(raw_output, "boxes", None)
        txts = getattr(raw_output, "txts", None)
        scores = getattr(raw_output, "scores", None)
        if boxes is None or txts is None:
            return []

        score_list = list(scores) if scores is not None else [1.0] * len(txts)
        v3_detections: list[RawOcrDetection] = []
        for box_raw, txt_raw, score_raw in zip(boxes, txts, score_list):
            text = str(txt_raw)
            if self.normalize_text:
                text = normalize_inbody_ocr_text(text)
            quad = [[float(pt[0]), float(pt[1])] for pt in box_raw]
            v3_detections.append((quad, text, float(score_raw)))
        return v3_detections


_singleton_lock = threading.Lock()
_singleton_engine: CpuRapidOcrEngine | None = None


def get_ocr_engine() -> CpuRapidOcrEngine:
    """Return the process-wide singleton CpuRapidOcrEngine(use_cls=True) instance."""
    global _singleton_engine
    if _singleton_engine is None:
        with _singleton_lock:
            if _singleton_engine is None:
                _singleton_engine = CpuRapidOcrEngine(use_cls=True)
    return _singleton_engine


def reset_ocr_engine(engine: CpuRapidOcrEngine | None = None) -> None:
    """Override or clear the singleton OCR engine (intended for deterministic unit testing)."""
    global _singleton_engine
    with _singleton_lock:
        _singleton_engine = engine
