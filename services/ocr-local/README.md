# `services/ocr-local` — CPU-Only RapidOCR Microservice (Spec 003)

Lightweight local Python FastAPI sidecar performing **Step 1 (OCR)** of Brofit's **2-Step Local InBody Extraction Pipeline** (`INBODY_PROVIDER=local_2step`).

> **Hardware Design Invariant (Windows 11 + GTX 1660 Ti 6GB VRAM):**
> This service runs `rapidocr-onnxruntime` **strictly on CPU (`CPUExecutionProvider`, `0 MB` GPU VRAM)** so all **6GB of GTX 1660 Ti VRAM** remain reserved for Ollama's Step 2 text-structuring model (`qwen2.5:3b`, ~2.2GB VRAM, `keep_alive: "30m"`).

---

## 1. Directory Blueprint

```text
services/ocr-local/
├── README.md          # HTTP/JSON contract, (y, x) sorting spec & Windows 11 runbook (this file)
├── requirements.txt   # fastapi, uvicorn, rapidocr-onnxruntime, pillow, pydantic, pytest, httpx (Wave 3A)
├── main.py            # FastAPI app, singleton RapidOCR(use_cls=True), (y, x) row sorter, /health & /ocr (Wave 3A)
└── test_main.py       # Pytest unit & HTTP suite covering TC-OCR-01..06 (Wave 3A)
```

---

## 2. HTTP / JSON API Contract

Mirrors the TypeScript interfaces in `apps/api/src/inbody/inbody-vision.port.ts` (`OcrServiceRequest`, `OcrServiceResponse`, `OcrDetectedLine`, `OcrBoundingBox`) 1-to-1.

### `GET /health`
Confirms the FastAPI worker and singleton `RapidOCR(use_cls=True)` ONNX session are ready.

- **Response (`200 OK`):**
  ```json
  {
    "status": "ok",
    "engine": "rapidocr-onnxruntime"
  }
  ```

### `POST /ocr`
Decodes a compressed base64 InBody image, executes CPU-only `RapidOCR(use_cls=True)` (handling upright and 90°/270° rotated sheets), sorts detected boxes into `(y, x)` reading order, and returns joined text plus structured line metadata.

- **Request (`application/json` — `OcrServiceRequest`):**
  ```json
  {
    "imageBase64": "<base64-encoded-jpeg-png-or-webp>",
    "mimeType": "image/jpeg"
  }
  ```
  - Allowed `mimeType` values: `"image/jpeg"`, `"image/png"`, `"image/webp"`.

- **Response (`200 OK` — `OcrServiceResponse`):**
  ```json
  {
    "text": "InBody 270S\n2026.11.28. 21:03\nCan nang 79,2 kg",
    "lines": [
      {
        "text": "InBody 270S",
        "confidence": 0.99,
        "box": [[10, 12], [180, 12], [180, 36], [10, 36]]
      }
    ]
  }
  ```
  - **Valid blank / solid-color image (no text detected):** MUST return HTTP `200 OK` with `{ "text": "", "lines": [] }` (zero crash), allowing NestJS `LocalTwoStepExtractorProvider` to trigger its `< 20` character fail-fast gate without invoking Ollama.

- **Error Responses (`400 Bad Request` / `422 Unprocessable Entity`):**
  - Empty `imageBase64`, invalid base64 syntax, unsupported `mimeType`, or truncated/corrupted non-image bytes MUST return a structured JSON error (`{ "detail": "..." }`) while keeping the FastAPI process healthy for subsequent requests.

---

## 3. Row-Clustering `(y, x)` Reading-Order Sort Specification

InBody 270 / 270S sheets are dense multi-column tables where raw OCR detector order often scrambles labels and numeric values across columns. `main.py` MUST normalize box order deterministically before joining `text`:

1. **Per-box geometry:** For each RapidOCR 4-point polygon `box = [[x1, y1], [x2, y2], [x3, y3], [x4, y4]]`:
   - `y_min = min(p[1] for p in box)`, `y_max = max(p[1] for p in box)`
   - `y_mid = (y_min + y_max) / 2`
   - `box_height = max(1.0, y_max - y_min)`
   - `x_min = min(p[0] for p in box)`
2. **Dynamic row-height tolerance:**
   - Compute `median_height = median(box_height for all detected boxes)`.
   - Set `row_tolerance = max(8.0, 0.5 * median_height)`.
3. **Row clustering (top-to-bottom):**
   - Pre-sort all non-empty detections by `(y_mid, x_min)`.
   - Iterate through detections: append box to the current row cluster if `abs(box.y_mid - current_row.avg_y_mid) <= row_tolerance`; otherwise start a new row cluster. Update `current_row.avg_y_mid` incrementally.
4. **Row & column ordering:**
   - Sort clusters top-to-bottom by `cluster.avg_y_mid`.
   - Within each cluster, sort boxes left-to-right by `x_min`.
5. **Output assembly:**
   - Flatten ordered detections into `lines` (`[{ text, confidence, box }, ...]`).
   - Within each row cluster, join non-empty trimmed box strings with a single space (`" "`).
   - Join row strings with `"\n"` to form `text`.

---

## 4. Implementation Guardrails (Wave 3A)

- **Singleton Engine:** Instantiate `RapidOCR(use_cls=True)` once at FastAPI startup/module scope — never re-initialize per request.
- **CPU-Only ONNX Runtime:** Install `rapidocr-onnxruntime` (CPU wheel). Do **not** install `onnxruntime-gpu` or CUDA providers; assert `CPUExecutionProvider` is active (`0 MB` GPU VRAM).
- **Orientation Support:** Enable `use_cls=True` so 90°/270°-rotated smartphone photos of InBody sheets are angle-classified accurately (`TC-OCR-03`).
- **EXIF Normalization:** Decode bytes with `PIL.ImageOps.exif_transpose(Image.open(BytesIO(raw_bytes)))` and convert to RGB before passing to RapidOCR.

---

## 5. Windows 11 Native Setup & Runbook (PowerShell)

Run all commands natively on Windows 11 PowerShell (Python 3.11+ recommended):

```powershell
# 1. Navigate to the OCR microservice directory
cd services\ocr-local

# 2. Create and activate an isolated Python virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 3. Install CPU-only dependencies (0 MB GPU VRAM)
pip install -r requirements.txt

# 4. Start the local FastAPI server on port 8001 (matches OCR_SERVICE_URL=http://localhost:8001)
uvicorn main:app --host 127.0.0.1 --port 8001
```

### Verification Commands (PowerShell)

```powershell
# Health check
Invoke-RestMethod -Uri http://127.0.0.1:8001/health

# Run Pytest suite (TC-OCR-01..06, Wave 3A)
pytest services/ocr-local
```
