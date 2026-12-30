# `services/ocr-local` — Modular Pure-OCR & Deterministic Spatial InBody Service (Spec 003 v2)

Lightweight local Python FastAPI microservice powering Brofit's **100% Pure-OCR + Deterministic 2D Spatial & Physics Parser** for **InBody 270 (English)** and **InBody 270S (Vietnamese)** body composition sheets (`0 MB` GPU VRAM, CPU-only `CPUExecutionProvider`, zero external binaries, zero cloud AI calls).

---

## 1. Modular Component Architecture

```text
services/ocr-local/
├── main.py                      # FastAPI entrypoint (lifespan warmup, semaphore, GET /health, POST /extract, dev-gated POST /ocr)
├── requirements.txt             # CPU-only dependencies (fastapi, uvicorn, rapidocr-onnxruntime, pillow, numpy, pydantic, pytest, httpx)
├── ocr/
│   ├── __init__.py              # Public package exports (parse_inbody_ocr, extract_inbody_sheet)
│   ├── schemas.py               # Pydantic v2 HTTP/JSON request & response contracts (incl. timezoneOffsetMinutes)
│   ├── image_decoder.py         # Base64 decode, Image.MAX_IMAGE_PIXELS = 16_000_000 cap & Pillow EXIF transpose -> RGB ndarray
│   ├── engine.py                # Singleton CPU-only RapidOCR(use_cls=True) wrapper (RGB -> BGR)
│   ├── text_normalizer.py       # Post-OCR lexical repair, Vietnamese accent folding (fold_vn), timezone-aware date & number parsers
│   ├── geometry.py              # 0°/90°/180°/270° auto-orientation, 1D keystone deskew, XY-cut 2-column gutter & ruler filter
│   ├── section_parsers.py       # Header, Left-Pane, Right-Pane regional extractors, negative brand check & physics checks
│   ├── deterministic_parser.py  # High-level orchestrators: parse_inbody_ocr() & extract_inbody_sheet()
│   └── layout_sorter.py         # Pure (y, x) row-clustering reading-order sorter for dev-only diagnostic POST /ocr
├── test_main.py                 # Suite O (v1) — Health, CPUExecutionProvider invariant & /ocr row sorting
├── test_deterministic_parser.py # Suite P (v1) — Bilingual 270/270S, 90°/270° rotation, partial crop, lbs->kg & invalid sheets
└── test_v2_spec_risks.py        # Suite O (v2) — 180° rotation, 16MP pixel cap, semaphore<=2, prod /ocr gate, physics & brand checks
```

---

## 2. HTTP / JSON Contract (Port `8001`)

Mirrors `apps/api/src/inbody/inbody-ocr.port.ts` (`OcrExtractServiceRequest`, `OcrExtractServiceResponse`) and `@brofit/shared` (`InBodyExtractionSchema`) 1-to-1.

### `GET /health`
- **Response (`200 OK`):** `{ "status": "ok", "engine": "rapidocr-onnxruntime" }`

### `POST /extract` *(Primary Production Extraction Endpoint)*
- **Request (`OcrExtractServiceRequest`):**
  ```json
  {
    "imageBase64": "<base64-encoded-jpeg-png-or-webp>",
    "mimeType": "image/jpeg",
    "timezoneOffsetMinutes": -420
  }
  ```
  - `mimeType`: `"image/jpeg"` | `"image/png"` | `"image/webp"`.
  - `timezoneOffsetMinutes` *(optional int, `-840..840`)*: Matches JavaScript `new Date().getTimezoneOffset()` (`utcEpochMs = localWallClockAsUtcMs + timezoneOffsetMinutes * 60_000`, e.g., Vietnam `UTC+7` = `-420`, US EST `UTC-5` = `+300`). If an ISO datetime string already carries an explicit `Z` or `[+-]HH:MM` suffix, it MUST NOT be shifted a second time.
- **Valid Response (`200 OK`):**
  `{ "isValidInBodySheet": true, "extraction": { "metrics": { ...14 fields }, "confidence": { ...14 keys }, "warnings": [...] } }`
- **Rejected Sheet Response (`200 OK` → mapped by NestJS to `422 INVALID_INBODY_IMAGE`):**
  `{ "isValidInBodySheet": false, "reason": "..." }` when `< 20` OCR chars are detected, `0/14` metrics are extracted, or a third-party competitor sheet (`ACCUNIQ`, `TANITA`, `EVOLT`, `OMRON`) is detected.
- **Malformed / Oversized Image Errors (`400` / `413` / `422`):**
  Returned for empty/corrupted base64, unsupported MIME, or images exceeding `Image.MAX_IMAGE_PIXELS = 16_000_000` (`4096×4096`).

### `POST /ocr` *(Dev-Only Diagnostic Endpoint — PII Guardrail `R6.2`)*
- Returns raw `(y, x)` sorted OCR text and bounding boxes `{ "text": "...", "lines": [...] }`.
- **Production Security Gate (`TC-V2-O05`):** Because raw OCR text includes printed sheet header PII (member name, ID, phone, gym address), `POST /ocr` MUST return HTTP `403` or `404` when `OCR_ENV=production`, `APP_ENV=production`, or `NODE_ENV=production` unless explicitly overridden via `ENABLE_DIAGNOSTIC_OCR=true`.

---

## 3. Spec 003 v2 Operational & Parser Hardening Guardrails

1. **Decompression-Bomb Pixel Cap (`R6.3`, `TC-V2-O03`):**
   - Set `PIL.Image.MAX_IMAGE_PIXELS = 16_000_000` (`4096×4096`) in `image_decoder.py` and process bytes strictly in-memory (`BytesIO` — zero disk persistence, zero raw image/base64 logging).
2. **Bounded CPU Concurrency (`R8.4`, `TC-V2-O04`):**
   - Guard `/extract` execution with `asyncio.Semaphore(MAX_CONCURRENT_OCR)` (default `MAX_CONCURRENT_OCR = 2`, configurable via env) so concurrent uploads queue cleanly and keep RSS `<= 600 MB`.
3. **Full `0°` / `90°` / `180°` / `270°` Auto-Orientation (`R1.6`, `TC-V2-O01a/b`):**
   - Detect both sideways (`90°`/`270°` vertical bounding-box aspect ratio) and upside-down (`180°` inverted header/section anchor geometry) captures deterministically on CPU, re-orient upright, and append an orientation warning.
4. **Confidence Calibration & Physics Verification (`AC-8`, `TC-V2-O06..O10`):**
   - **Single-Section Cap (`R7.4`):** Uncorroborated single-section numeric fields cap at `'medium'` confidence (reserve `'high'` for multi-section consensus or physics-corroborated metrics).
   - **Multi-Section Divergence (`R3.6`):** When candidates for the same metric (e.g., BCA Weight vs. MFA Weight) diverge by `> 0.5`, downgrade confidence to `'medium'`/`'low'` and emit a warning.
   - **Single-Candidate Physics Contradiction (`R3.3`):** If `|PBF - 100 * BFM / Weight| > 2.5` or `|BMI - Weight / Height²| > 1.5`, downgrade `bodyFatPercentage` / `bmi` confidence to `'low'` and append a physics mismatch warning.
   - **Low Resolution (`R1.7`):** If decoded `max(width, height) < 600`, emit a `< 600px` low-resolution warning and cap all field confidences at `'medium'`.
   - **Device Model & Brand Guard (`R2.1`, `R2.3`):** Warn when `deviceModel` is an unverified non-270/270S InBody model (e.g., `InBody 770`); reject third-party brands (`accuniq`, `tanita`, `evolt`, `omron`) with `isValidInBodySheet: false`.
5. **Non-PII Operational Telemetry (`R8.5`):**
   - Log only structured non-PII metrics (`durationMs`, `rotationApplied`, `extractedFieldCount`, `warningCount`, `isValidInBodySheet`) — never log raw OCR text or base64 image payloads.

---

## 4. Windows 11 Setup & Runbook (PowerShell)

```powershell
# Setup virtual environment from monorepo root
pnpm setup:ocr

# Start local Pure-OCR FastAPI server on port 8001 (matches OCR_SERVICE_URL=http://127.0.0.1:8001)
pnpm dev:ocr

# Run full Pytest suite (v1 + v2 risk hardening tests)
pnpm test:ocr
```
