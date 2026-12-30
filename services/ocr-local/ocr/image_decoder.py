"""Base64 image validation, EXIF orientation transpose, and RGB ndarray decoding."""

from __future__ import annotations

import base64
import binascii
import re
import warnings
from io import BytesIO

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_IMAGE_PIXELS = 16_000_000  # 4096 x 4096 decompression bomb limit
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

_DATA_URI_PREFIX_RE = re.compile(r"^data:image/[a-zA-Z0-9.+-]+;base64,", re.IGNORECASE)


class InvalidImagePayloadError(ValueError):
    """Raised when base64 decoding or Pillow image decoding fails."""


def strip_data_uri_prefix(payload: str) -> str:
    """Strip an optional data:image/...;base64, header and surrounding whitespace."""
    trimmed = payload.strip()
    return _DATA_URI_PREFIX_RE.sub("", trimmed).strip()


def decode_base64_image(image_base64: str) -> np.ndarray:
    """Strictly decode base64 bytes, apply EXIF orientation transpose, and return an RGB uint8 array.

    Raises:
        InvalidImagePayloadError: If payload is empty, malformed base64, or corrupted/non-image bytes.
    """
    cleaned_b64 = strip_data_uri_prefix(image_base64)
    if not cleaned_b64:
        raise InvalidImagePayloadError("Image base64 payload cannot be empty.")

    compact_b64 = "".join(cleaned_b64.split())
    if len(compact_b64) % 4 != 0:
        raise InvalidImagePayloadError("Invalid base64 padding length.")

    try:
        raw_bytes = base64.b64decode(compact_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidImagePayloadError("Invalid base64 encoding in imageBase64.") from exc

    if not raw_bytes:
        raise InvalidImagePayloadError("Decoded image byte stream is empty.")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw_bytes)) as pil_img:
                if pil_img.width * pil_img.height > MAX_IMAGE_PIXELS:
                    raise InvalidImagePayloadError(
                        f"Image dimensions ({pil_img.width}x{pil_img.height}) exceed maximum allowed pixel limit ({MAX_IMAGE_PIXELS})."
                    )
                pil_img.load()
                normalized_img = ImageOps.exif_transpose(pil_img)
                rgb_img = normalized_img.convert("RGB")
                return np.ascontiguousarray(np.asarray(rgb_img, dtype=np.uint8))
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise InvalidImagePayloadError(
            "Image exceeds maximum allowed pixel limit (decompression bomb protection)."
        ) from exc
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        SyntaxError,
    ) as exc:
        raise InvalidImagePayloadError("Corrupted, truncated, or unsupported image bytes.") from exc
