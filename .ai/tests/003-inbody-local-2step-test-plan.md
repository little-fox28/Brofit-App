# Test Plan 003 (Refactor): 2-Step Local InBody Pipeline (RapidOCR + Ollama `qwen2.5:3b`)

**Spec Reference:** `.ai/specs/003-inbody-scan.md`  
**Base Test Plan:** `.ai/tests/003-inbody-scan-test-plan.md`  
**Wave:** Wave 1 — TDD Red Phase (`@.ai/roles/04-tester.md`)  
**Local Dev Hardware Target:** NVIDIA GTX 1660 Ti (6GB VRAM) + Windows 11 Native  
**Production Target:** `INBODY_PROVIDER=gemini` (Google Gemini Vision) behind unified `InBodyVisionProvider` / `InBodyExtractorProvider` DI contract

---

## 1. Pipeline Architecture & Verification Scope

To achieve fast, deterministic local extraction on a **6GB VRAM GPU (GTX 1660 Ti)** without OOM or 60–95s Vision-LLM latency—while keeping `POST /api/v1/inbody/scan` and `InBodyExtractionSchema` 100% unchanged for the Expo Go mobile app—local extraction is refactored into a **2-Step Local Pipeline**:

1. **Step 1 — CPU RapidOCR Microservice (`services/ocr-local`, port `8001`):**
   - Runs `rapidocr-onnxruntime` strictly on **CPU** (`0 MB` GPU VRAM) with `use_cls=True` so 90°/270° rotated InBody sheets are angle-classified and recognized accurately.
   - Clusters and sorts detected text boxes by reading coordinates `(y, x)` (row-grouped top-to-bottom, left-to-right) so table labels stay paired with their numeric values.
   - Exposes `GET /health` and `POST /ocr`.
2. **Fail-Fast Gate (`apps/api` — `LocalTwoStepExtractorProvider`):**
   - If the trimmed OCR text returned by Step 1 has length `< 20` characters (blank photo, non-document photo, unreadable blur), `LocalTwoStepExtractorProvider` immediately returns `{ isValidInBodySheet: false }` (mapped by `InBodyService` to HTTP `422 INVALID_INBODY_IMAGE`) **without invoking Ollama**.
3. **Step 2 — GPU Text LLM Structuring (Ollama `/api/chat`, `qwen2.5:3b`):**
   - Calls `POST ${OLLAMA_BASE_URL}/api/chat` (`http://localhost:11434/api/chat`) with:
     - `model: 'qwen2.5:3b'` (~2.2GB VRAM footprint, fits comfortably inside 6GB VRAM)
     - `stream: false`
     - `keep_alive: '30m'` (keeps model warm across consecutive dev scans)
     - `options: { temperature: 0 }`
     - `format`: JSON Schema derived from `InBodyExtractionSchema` (`@brofit/shared`)
   - Tolerates minor Vietnamese diacritic OCR noise (e.g., `Can nang`, `Khoi luong co xuong`, `Mo noi tang`, `Kiem soat luong mo`) and Vietnamese comma decimals (`79,2`, `-7,7`).
   - Normalizes mixed printed dates (`YYYY.MM.DD. HH:mm` e.g. `2026.11.28. 21:03` and `DD. MM. YYYY HH:mm` e.g. `24. 12. 2025 07:42`) into strict UTC ISO 8601 (`2026-11-28T21:03:00.000Z`, `2025-12-24T07:42:00.000Z`) via `normalizeInBodyDateString` and validates output with `InBodyExtractionSchema.safeParse()`.

---

## 2. Requirements & Spec 003 Traceability Matrix

| Requirement / Spec 003 Reference | Test Case IDs | Target Suite / Layer |
|---|---|---|
| **RapidOCR Readiness & CPU Execution (`services/ocr-local:8001`)** | `TC-OCR-01`, `TC-OCR-06` | Suite O (`services/ocr-local` Pytest / HTTP) |
| **Spec 003 Edge Case #8 & #9** — Bilingual EN/VI OCR, `use_cls=True` 90° rotation, `(y, x)` reading-order sort | `TC-OCR-02`, `TC-OCR-03`, `TC-L1`, `TC-L2` | Suite O + Suite L (`local-two-step.extractor.spec.ts`) |
| **Spec 003 Edge Case #2 & #12** — Blank/non-text/corrupted image handling & `< 20` char fail-fast gate | `TC-OCR-04`, `TC-OCR-05`, `TC-L3` | Suite O + Suite L |
| **Spec 003 FN-3 & Edge Case #7** — Mixed date normalization (`YYYY.MM.DD. HH:mm` & `DD. MM. YYYY HH:mm` → ISO 8601 UTC) | `TC-L1`, `TC-L2` | Suite L |
| **Spec 003 FN-3 & Edge Case #8** — Vietnamese diacritic OCR noise tolerance + 14-field structured output | `TC-L1` | Suite L |
| **Ollama `/api/chat` Contract** (`qwen2.5:3b`, `stream: false`, `keep_alive: '30m'`, `temperature: 0`, `format` JSON Schema) | `TC-L1`, `TC-L2` | Suite L |
| **Spec 003 Edge Case #6** — Partial extraction (`null` + `confidence: 'low'`) with zero hallucination | `TC-L4` | Suite L |
| **Spec 003 FN-3 & Edge Case #13** — Step 1 / Step 2 upstream failures (`503`) & timeouts (`504`) + physiological Zod bounds | `TC-L5`, `TC-L6`, `TC-F4` | Suite L + Suite F |
| **Provider Switching (`INBODY_PROVIDER=local_2step \| gemini`)** | `TC-F1`, `TC-F2`, `TC-F3` | Suite F (`inbody-vision.spec.ts`) |
| **Spec 003 AC-2 & NFN Performance** — Mobile `1280px` / JPEG `0.8` resize & `30000ms` scan timeout | `TC-M1`, `TC-M2` | Suite M (`apps/mobile/src/features/inbody/`) |

---

## 3. Concrete Test Cases

### Suite O — RapidOCR Microservice (`services/ocr-local`, Port `8001`)

**Expected HTTP Contract:**
- `GET /health` → `200 OK` `{ "status": "ok", "engine": "rapidocr-onnxruntime" }`
- `POST /ocr` (accepts `{ "imageBase64": "<base64>", "mimeType": "image/jpeg" | "image/png" | "image/webp" }`) → `200 OK`:
  ```json
  {
    "text": "InBody 270S\n2026.11.28. 21:03\nCan nang 79.2 kg\n...",
    "lines": [
      { "text": "InBody 270S", "confidence": 0.99, "box": [[10, 12], [180, 12], [180, 36], [10, 36]] }
    ]
  }
  ```

| ID | Scenario | Input / Action | Expected Result |
|---|---|---|---|
| **TC-OCR-01** | Health check readiness | `GET http://localhost:8001/health` | Returns HTTP `200` JSON with `status: "ok"` confirming `RapidOCR` ONNX session is initialized. |
| **TC-OCR-02** | Upright InBody sheet & `(y, x)` line sorting | `POST /ocr` with upright InBody 270 (EN) / InBody 270S (VI) image where left/right columns have multiple boxes on the same row | Boxes are clustered/sorted deterministically by reading order `(y, x)` (top-to-bottom rows, left-to-right within row); `text` joins sorted non-empty lines with `\n` (`len(text.strip()) >= 20`). |
| **TC-OCR-03** | 90° / 270° rotated sheet (`use_cls=True`) | `POST /ocr` with 90°-clockwise or 270°-counter-clockwise rotated InBody photo | `RapidOCR` runs with text angle classification (`use_cls=True`), recognizes rotated lines accurately without returning gibberish or empty text. |
| **TC-OCR-04** | Blank / solid-color non-text image | `POST /ocr` with a valid blank white/black JPEG | Returns HTTP `200` with `text: ""` and `lines: []` (zero crash), allowing `LocalTwoStepExtractorProvider` to trigger the `< 20` char fail-fast gate. |
| **TC-OCR-05** | Empty or corrupted image bytes | `POST /ocr` with empty `imageBase64`, invalid base64, or truncated/corrupted non-image bytes | Returns structured HTTP `400` or `422` JSON error detail; FastAPI worker remains healthy for subsequent requests. |
| **TC-OCR-06** | CPU-only execution invariant | Inspect `onnxruntime` providers / run `POST /ocr` while monitoring VRAM | Uses `CPUExecutionProvider` exclusively (`0 MB` GPU VRAM), preserving full 6GB GTX 1660 Ti VRAM for Ollama `qwen2.5:3b`. |

---

### Suite L — `LocalTwoStepExtractorProvider` (`apps/api/src/inbody/providers/local-two-step.extractor.spec.ts`)

All tests isolate external I/O by stubbing global `fetch` (`vi.stubGlobal('fetch', fetchMock)`) and restoring globals in `afterEach`.

| ID | Scenario | Mocked Step 1 (RapidOCR) & Step 2 (Ollama) | Expected Assertions |
|---|---|---|---|
| **TC-L1** | Vietnamese InBody 270S + diacritic noise + `YYYY.MM.DD. HH:mm` | **Step 1 (`POST /ocr`):** Sorted lines (`>= 20` chars) with noisy diacritics (`Can nang 79,2 kg`, `Khoi luong co xuong 34,5 kg`, `Mo noi tang Muc do 7`, `2026.11.28. 21:03`).<br>**Step 2 (`POST /api/chat`):** Structured 14-field JSON with `measuredAt: "2026.11.28. 21:03"`, `weightKg: 79.2`, `fatControlKg: -7.7`, `muscleControlKg: 0`, `deviceModel: "InBody 270S"`. | 1. Step 1 `POST ${OCR_SERVICE_URL}/ocr` called once with image payload.<br>2. Step 2 `POST http://localhost:11434/api/chat` body has `model: 'qwen2.5:3b'`, `stream: false`, `keep_alive: '30m'`, `options.temperature === 0`, non-empty `format` JSON Schema covering all 14 `INBODY_METRIC_KEYS` + `confidence`, and `messages` containing the Step 1 OCR text.<br>3. `result.isValidInBodySheet === true`.<br>4. `result.extraction.metrics.measuredAt === '2026-11-28T21:03:00.000Z'`.<br>5. `InBodyExtractionSchema.safeParse(result.extraction).success === true`. |
| **TC-L2** | English InBody 270 + `DD. MM. YYYY HH:mm` | **Step 1 (`POST /ocr`):** Sorted English InBody 270 OCR lines containing `24. 12. 2025 07:42` and all 14 metrics.<br>**Step 2 (`POST /api/chat`):** Structured 14-field JSON with raw `measuredAt: "24. 12. 2025 07:42"`. | 1. `result.isValidInBodySheet === true`.<br>2. `result.extraction.metrics.measuredAt === '2025-12-24T07:42:00.000Z'`.<br>3. All 8 core + 6 extended fields match and pass `InBodyExtractionSchema.safeParse()`. |
| **TC-L3** | Short-text fail-fast gate (`< 20` trimmed chars) | **Step 1 (`POST /ocr`):** Returns `"InBody 270"` (10 chars) or `"   \n  "` (0 trimmed chars). | 1. Returns `{ isValidInBodySheet: false }` (which `InBodyService.scan()` maps to `422 INVALID_INBODY_IMAGE`).<br>2. `fetch` is called **exactly 1 time** per scan — Ollama `/api/chat` is **NEVER** called. |
| **TC-L4** | Partial extraction without hallucination | **Step 1 (`POST /ocr`):** Partial OCR text (`>= 20` chars, lower-right blurred).<br>**Step 2 (`POST /api/chat`):** `measuredAt` & `weightKg` populated (`'high'`), obscured optional fields set to `null` with `confidence: 'low'`. | 1. `result.isValidInBodySheet === true`.<br>2. All `null` fields and `'low'` confidence flags are preserved verbatim without fabricated defaults.<br>3. Passes `InBodyExtractionSchema.safeParse()`. |
| **TC-L5** | Step 1 RapidOCR service failure & timeout | **5a:** RapidOCR returns HTTP `503` or rejects with network `TypeError`.<br>**5b:** RapidOCR rejects with `TimeoutError` / `AbortError`. | **5a:** Rejects with `InBodyVisionUnavailableError` (mapped to `503 AI_SERVICE_UNAVAILABLE`); Ollama not called.<br>**5b:** Rejects with `InBodyVisionTimeoutError` (mapped to `504 AI_TIMEOUT`). |
| **TC-L6** | Step 2 Ollama failure, timeout & invalid physiological output | **6a:** Ollama returns HTTP `500` or non-JSON `message.content`.<br>**6b:** Ollama rejects with `TimeoutError`.<br>**6c:** Ollama returns physiologically impossible JSON (e.g. `weightKg: 999` > `300 kg` max). | **6a:** Rejects with `InBodyVisionUnavailableError`.<br>**6b:** Rejects with `InBodyVisionTimeoutError`.<br>**6c:** Fails `InBodyExtractionSchema.safeParse()` cleanly — either resolves `{ isValidInBodySheet: false }` or rejects with `InBodyVisionUnavailableError` (never returns invalid metrics). |

---

### Suite F — Provider Switching & Controller Integration (`apps/api`)

| ID | Scenario | Configuration / Input | Expected Result |
|---|---|---|---|
| **TC-F1** | Select 2-Step Local Provider | `INBODY_PROVIDER=local_2step` (with `OCR_SERVICE_URL=http://localhost:8001`, `OLLAMA_BASE_URL=http://localhost:11434`, `OLLAMA_MODEL=qwen2.5:3b`) | DI factory instantiates `LocalTwoStepExtractorProvider`. |
| **TC-F2** | Select Gemini Production Provider | `INBODY_PROVIDER=gemini` (or default when unset in prod template) | DI factory instantiates `GeminiInBodyVisionAdapter`. |
| **TC-F3** | Reject unknown provider value | `INBODY_PROVIDER=invalid_driver` | Throws descriptive startup configuration error listing valid providers (`local_2step`, `gemini`). |
| **TC-F4** | End-to-end HTTP status mapping (`POST /api/v1/inbody/scan`) | Execute controller/e2e scan with `LocalTwoStepExtractorProvider` across valid, `< 20` char OCR, OCR down, and timeout scenarios | Returns `200` (`InBodyExtractionDto`), `400` (`INVALID_REQUEST`), `422` (`INVALID_INBODY_IMAGE`), `503` (`AI_SERVICE_UNAVAILABLE`), and `504` (`AI_TIMEOUT`) matching Spec 003 FN-3. |

---

### Suite M — Mobile Client Pre-processing & Timeout (`apps/mobile`)

| ID | Scenario | File Under Check | Expected Result |
|---|---|---|---|
| **TC-M1** | Longest-edge `1280px` JPEG `0.8` compression (Expo Go safe) | `apps/mobile/src/features/inbody/use-inbody-scanner.ts` | Uses `expo-image-manipulator` (`MAX_IMAGE_DIMENSION = 1280`, `JPEG_COMPRESS_QUALITY = 0.8`, `SaveFormat.JPEG`) + `computeInBodyResizeTarget` so portrait & 90°-rotated landscape sheets resize `<= 1280px` without upscaling. Zero custom native modules. |
| **TC-M2** | `30000ms` local dev client timeout & cancellation | `apps/mobile/src/features/inbody/use-inbody.ts` | `CLIENT_SCAN_TIMEOUT_MS` is set to `30_000` (`30000ms`) for `POST /api/v1/inbody/scan`; elapsed timeout raises `TimeoutError` → `mapInBodyScanError` → `AI_TIMEOUT`, while user cancel via `AbortController` maps to `CANCELLED`. |

---

## 4. Execution Commands (Windows 11 PowerShell)

```powershell
# 1. Run @brofit/api unit & provider tests (Red Phase in Wave 1 → Green in Wave 3B)
pnpm --filter @brofit/api test

# 2. Run @brofit/shared schema & domain tests
pnpm --filter @brofit/shared test

# 3. Run full workspace TypeScript check (strict: true, zero any)
pnpm -r run typecheck

# 4. Run Python RapidOCR microservice tests (Wave 3A)
pytest services/ocr-local
```
