# `services/ocr-local` — Modular Pure-OCR & Deterministic Spatial InBody Service

Lightweight local Python FastAPI microservice powering Brofit's **Pure-OCR + Deterministic 2D Spatial & Physics Parser** for **InBody 270 (English)** and **InBody 270S (Vietnamese)** body composition sheets (`0 MB` GPU VRAM, CPU-only `CPUExecutionProvider`, zero external binaries).

## 1. Modular Component Architecture

```text
services/ocr-local/
├── main.py                      # FastAPI entrypoint (lifespan warmup, GET /health, POST /extract, POST /ocr)
├── requirements.txt             # CPU-only dependencies (fastapi, uvicorn, rapidocr-onnxruntime, pillow, numpy)
├── ocr/
│   ├── __init__.py              # Public package exports
│   ├── schemas.py               # Pydantic v2 HTTP/JSON request & response contracts
│   ├── image_decoder.py         # Base64 validation, data-URI stripping & Pillow EXIF transpose -> RGB ndarray
│   ├── engine.py                # Singleton CPU-only RapidOCR(use_cls=True) wrapper (RGB -> BGR)
│   ├── text_normalizer.py       # Post-OCR lexical repair, Vietnamese accent folding (fold_vn) & date/number parsers
│   ├── geometry.py              # 90°/180°/270° auto-orientation, 1D keystone deskew, XY-cut gutter & ruler filter
│   ├── section_parsers.py       # Header, Left-Pane, Right-Pane regional extractors & physiological conservation checks
│   ├── deterministic_parser.py  # High-level orchestrators: parse_inbody_ocr() & extract_inbody_sheet()
│   └── layout_sorter.py         # Pure (y, x) row-clustering reading-order sorter for diagnostic POST /ocr
├── test_main.py                 # Health, CPUExecutionProvider invariant, (y, x) row sort & real 1280px sheet tests
└── test_deterministic_parser.py # Bilingual 270/270S, 90°/270° rotation, partial crop, lbs->kg & invalid sheet tests
```

## 2. HTTP Endpoints (Port `8001`)

- `GET /health` → `200 OK` `{ "status": "ok", "engine": "rapidocr-onnxruntime" }`
- `POST /extract` → `200 OK` `{ "isValidInBodySheet": true, "extraction": { "metrics", "confidence", "warnings" } }` (or `{ "isValidInBodySheet": false, "reason": "..." }`)
- `POST /ocr` → `200 OK` `{ "text": "...", "lines": [{ "text", "confidence", "box" }] }`

## 3. Windows 11 Setup & Runbook (PowerShell)

```powershell
cd services\ocr-local
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Start server on port 8001 (matches OCR_SERVICE_URL=http://127.0.0.1:8001)
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001

# Run full Pytest suite
.\.venv\Scripts\python.exe -m pytest -v
```
