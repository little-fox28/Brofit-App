# QA Audit & Code Review Report — Spec 000: Global Foundation (Soft UI + 4-Tab Shell)

- **Verdict:** `PASS`
- **Spec Audited:** `.ai/specs/000-global-foundation.md` (đã cập nhật FN #8)
- **Ruleset:** `.ai/rules/brofit-global.md` (bao gồm **Soft UI Visual Language**)
- **Environment:** Windows 11 Native (PowerShell) • `pnpm` + Turborepo • Expo SDK 58 (New Architecture + Hermes)

---

## Summary
Toàn bộ nền tảng **Spec 000: Global Foundation** kết hợp **Soft UI Visual Language** và **4-Tab Navigation** đã hoàn tất và vượt qua 100% các bài kiểm tra tự động cũng như kiểm toán tĩnh. `Home`, `Workout`, `Progress` được dựng khung placeholder sạch với `SafeAreaView`; toàn bộ **Dev Sandbox** (Theme `System`/`Light`/`Dark`, Ngôn ngữ `VI`/`EN`, Đơn vị `kg`/`lbs` + `cm`/`ft` + `L`/`oz`, SQLite `READY`, Font `Montserrat`, Toast + Haptics, Error Boundary recovery, và Soft UI Core Components showcase) nằm gọn trong tab **Profile (`profile.tsx`)**.

---

## Blocking Issues (Must Fix for PASS)
- **Không có (None).**

---

## Verification Matrix

| Check | Command / Method | Result | Details |
| :--- | :--- | :--- | :--- |
| **Workspace Build** | `pnpm -r run build` | **PASS** | `@brofit/shared`, `@brofit/ui-tokens`, `@brofit/api` build thành công. |
| **TypeScript (`strict: true`)** | `pnpm -r run typecheck` | **PASS** | Cả 4 workspaces không có lỗi kiểu, không có `any`. |
| **Linter** | `pnpm -r run lint` (`oxlint --type-aware`) | **PASS** | `0 warnings, 0 errors`. |
| **Unit Tests** | `pnpm -r run test` | **PASS** | `16/16` tests `@brofit/shared` (`units.test.ts`, `preferences.test.ts`, `domain.test.ts`) + `1/1` test `@brofit/api`. |
| **API E2E Tests** | `pnpm --filter @brofit/api test:e2e` | **PASS** | `3/3` sync push/pull/tombstone assertions pass. |
| **Metro + Hermes Bundle** | `npx expo export --platform android --no-minify` | **PASS** | `2,184 modules` → `.hbc`, chỉ đóng gói đúng 5 font TTF (`Montserrat`) nhờ subpath imports (`34` assets tổng cộng). |

---

## Soft UI & Global Rules Audit

- **Không hard-code hex / arbitrary sizes:** `0` hex codes trong runtime code; `0` Tailwind arbitrary bracket sizes (`[\d+px]`).
- **Soft UI Elevation:**
  - Light mode: `SoftCard`, `Button`, `Toast`, `Navbar` dùng bóng khuếch tán mềm (`softElevation.light.*`), **0** viền cứng `1px` bao quanh thẻ/nút.
  - Dark mode: phân tầng bề mặt (`#000000` → `#1C1C1E` → `#2C2C2E`) kèm viền highlight mờ `rgba(255, 255, 255, 0.06)`.
  - Primary Pink CTA & Active Tab Pill: hiệu ứng glow hồng dịu (`softElevation.*.primaryGlow`).
  - Tactile Press: `SoftCard`, `Button`, và `Navbar` tab items đều scale xuống `0.97` bằng Reanimated `withSpring` kết hợp `expo-haptics` (`hapticLight`).
- **CSS Variables Parity:** `CSS_PARITY_ERRORS: 0` giữa `@brofit/ui-tokens` và `apps/mobile/global.css`.
- **Fonts & Icons:** Chỉ `Montserrat`; `0` emoji làm icon (`expo-symbols` SF Symbols iOS / Material Symbols Android & Web); `0` gradient; `0` `any`; `0` `console.log`.
- **Expo Go 100% Compatibility:** Chỉ bổ sung `expo-font`, `@expo-google-fonts/montserrat`, `expo-blur`, `expo-symbols`, `expo-splash-screen`, `expo-system-ui`, `expo-localization`, `expo-haptics`, `expo-network`, `i18next`, `react-i18next`.

---

## Non-Blocking Suggestions
1. **Dọn JSDoc comment hex ở `soft-card.tsx`:** Dòng 25 chỉ là mô tả doc comment (`#1C1C1E` on `#000000`); có thể giữ nguyên để dễ đọc hoặc bỏ nếu muốn regex scan đạt 0 dòng tuyệt đối.
2. **Ghi chú đường dẫn router:** Monorepo hiện dùng cấu trúc Expo Router chuẩn `apps/mobile/src/app/(tabs)/` (khớp `tsconfig.json` và Metro). Các spec sau nên tham chiếu đường dẫn này cho nhất quán.
