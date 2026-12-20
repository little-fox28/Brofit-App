# Brofit Project Global Rules

## Environment & Monorepo
- **OS:** Windows 11 Native (PowerShell). All CLI commands and scripts must be 100% Windows-compatible.
- **Stack:** `pnpm` + `Turborepo` monorepo (`apps/mobile`, `apps/api`, `packages/shared`, `packages/ui-tokens`).
- **Mobile Runtime:** Expo (New Architecture + Hermes). Must remain **100% Expo Go compatible** during Phase 1.

## Strict Technical Guardrails
- **FORBIDDEN Libraries (Phase 1):** Do NOT install packages that break Expo Go (e.g., `react-native-mmkv`, `op-sqlite`, `react-native-health`, custom native Bluetooth/Camera modules).
- **Approved Core Stack:** `@expo/ui`, `nativewind`, `expo-router`, `expo-sqlite` + Drizzle ORM, `expo-sqlite/kv-store`, `zustand`, `@tanstack/react-query`, `@shopify/flash-list`, `expo-image`, `react-native-reanimated`, `zod`.
- **Offline-First Rule:** Every workout/fitness database table MUST include `id` (UUID), `updated_at`, `deleted_at` (soft delete), and `sync_status` (`PENDING` | `SYNCED` | `FAILED`).
- **Code Quality:** TypeScript `strict: true`. Never use `any`. Favor explicit, low-magic, readable code over clever abstractions.