# Brofit Performance Review — 002 (Near-Native 120fps Standards)

**Date:** 2026-12-21  
**Verdict:** **PASS**  
**Scope:** `.ai/rules/brofit-global.md`, `packages/ui-tokens/src/shadows.ts`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/(tabs)/_layout.tsx`, `apps/mobile/src/components/navigation/navbar.tsx`, and core UI components (`button.tsx`, `soft-card.tsx`, `hero-card.tsx`, `stat-tile.tsx`, `workout-row.tsx`, `bar-chart.tsx`, `rest-timer.tsx`).  
**Expo Go Compatibility:** 100% preserved (no new packages installed).

---

## 1. Static Performance & Guardrail Audit (47 files in `apps/mobile/src`)

| Check | Result | Target |
|---|---|---|
| Layout animations (`width`, `height`, `padding`, `margin`) in `useAnimatedStyle` | `0` | `0` |
| `LinearTransition` usage | `0` | `0` |
| JS-thread `.value` reads (`navbar`, `button`, `soft-card`, `hero-card`) | `0` | `0` |
| `BlurView` files | `navbar.tsx` only (strictly gated by `IS_IOS = Platform.OS === 'ios'`) | iOS only |
| `enableFreeze(true)` in `apps/mobile/src/app/_layout.tsx` | `true` | `true` |
| `lazy: true` & `freezeOnBlur: true` in `apps/mobile/src/app/(tabs)/_layout.tsx` | `true` | `true` |
| Android translucent surface token `floatingNavAndroid` in `navbar.tsx` | `true` | `true` |
| Dynamic `pillWidth` removed from `navbar.tsx` | `true` | `true` |
| `HeroCard` progress fill uses GPU-only `transform: [{ scaleX }]` + `transformOrigin: 'left'` | `true` | `true` |
| React Native `Pressable` removed from `navbar`, `button`, `soft-card` | `true` | `true` |
| Expo Router SDK 58 contract (no `navigation` prop read in `navbar.tsx`) | `true` | `true` |
| `React.memo` on `NavbarTabItem`, `Button`, `SoftCard`, `HeroCard`, `StatTile`, `WorkoutRow`, `BarChart`, `RestTimer` | All `true` | All `true` |
| Hard-coded hex colors | `0` | `0` |
| Arbitrary Tailwind bracket classes | `0` | `0` |
| `any` types | `0` | `0` |
| `console.log` calls | `0` | `0` |
| Emoji icons | `0` | `0` |
| `global.css` ↔ `@brofit/ui-tokens` CSS variable parity errors | `0` | `0` |

---

## 2. Automated Build, Typecheck, Lint, Tests & Metro Bundle

| Command | Exit Code | Details |
|---|---|---|
| `pnpm -r run build` | `0` | `@brofit/ui-tokens`, `@brofit/shared`, `@brofit/api` built cleanly |
| `pnpm -r run typecheck` | `0` | `packages/shared`, `packages/ui-tokens`, `apps/api`, `apps/mobile` (`tsc --noEmit`) passed |
| `pnpm -r run lint` | `0` | `oxlint --type-aware src/ test/`: `0 warnings and 0 errors` (15 files, 111 rules) |
| `pnpm -r run test` | `0` | `@brofit/shared`: 3 files / 16 tests passed; `@brofit/api`: 1 file / 1 test passed |
| `pnpm --filter @brofit/api test:e2e` | `0` | 1 file / 3 tests passed |
| `npx expo export --platform android --output-dir .metro-verify --no-minify` | `0` | Bundled 2186 modules, 34 assets, `entry-078145edb473476548b8f2179c2cb1ee.hbc` (5.7 MB); `.metro-verify` cleaned up |

---

## 3. Manual On-Device Verification Notes

Static, type, lint, test, and Hermes Android bundle checks all pass. Recommended quick check on Expo Go (iOS & Android):
1. Rapidly tap between Home, Workout, Progress, and Profile — verify the pink pill glides smoothly with zero width jitter or frame drops and labels fade cleanly.
2. Verify Android renders the crisp semi-transparent pill surface without `BlurView` GPU overdraw lag, and iOS renders native frosted glass.
3. Press and hold `Button`, `WorkoutRow`, and `StatTile` while scrolling — verify tactile `0.97` UI-thread spring feedback and clean scroll cancellation (`maxDistance(10)`).
