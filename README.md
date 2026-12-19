# Brofit — Offline-First Fitness Monorepo (Windows 11 Native)

High-performance **Expo SDK 58 (React Native New Architecture + Hermes)** mobile client and **NestJS 12** sync backend built inside a **`pnpm` + `Turborepo`** monorepo tuned specifically for **native Windows 11 (PowerShell / Windows Terminal)**.

---

## 1. Monorepo Topology

```text
brofit/
├── apps/
│   ├── mobile/          # @brofit/mobile — Expo SDK 58, Expo Router, NativeWind v4, @expo/ui, Drizzle + expo-sqlite
│   └── api/             # @brofit/api    — NestJS 12 (ESM), Drizzle + PostgreSQL, Zod StandardSchema sync API
├── packages/
│   ├── shared/          # @brofit/shared — Shared Zod v4 DTOs, Push/Pull LWW sync schemas, Volume / 1RM / RTS RPE math
│   └── ui-tokens/       # @brofit/ui-tokens — Semantic dark-first gym palette, 4-pt spacing, typography & Tailwind theme
├── scripts/
│   └── setup-windows.ps1 # Windows 11 doctor (`pnpm doctor:windows`)
├── docker-compose.yml   # Local PostgreSQL 17 & Redis 7 ONLY (Node & Metro stay 100% native on Windows)
├── .npmrc               # node-linker=hoisted (legacy CLI / EAS compatibility)
└── pnpm-workspace.yaml  # nodeLinker: hoisted (authoritative pnpm >= 10 layout config)
```

---

## 2. Windows 11 Anti-Error Guardrails

Run the read-only environment doctor at any time from PowerShell:

```powershell
pnpm doctor:windows
```

To apply admin-level Windows long-path settings (`git config --system core.longpaths true` and `HKLM\...\FileSystem\LongPathsEnabled = 1`), run once from an **Elevated (Administrator) PowerShell**:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1 -Fix
```

Key Windows 11 design safeguards baked into this repo:
1. **Hoisted `node_modules` (`nodeLinker: hoisted`)**: Configured in both `pnpm-workspace.yaml` and `.npmrc` so Metro Bundler never chokes on deep `.pnpm` symlink trees on Windows NTFS.
2. **Developer Mode & Long Paths**: Unprivileged workspace symlinks (`@brofit/shared`, `@brofit/ui-tokens`) work natively when Windows Developer Mode is enabled (*Settings → System → For developers → Developer Mode*).
3. **Line-Ending Hygiene (`.gitattributes`)**: Forces `eol=lf` on source files (preventing Docker / EAS Linux build breakage) while preserving `eol=crlf` for `.ps1`, `.cmd`, and `.bat`.
4. **POSIX Paths for CSS/Tailwind (`metro.config.js` / `tailwind.config.js`)**: Uses `path.resolve` for Metro `watchFolders` and `nodeModulesPaths`, while keeping `./global.css` and Tailwind `content` globs in forward-slash POSIX notation so `fast-glob` and NativeWind's CSS interop cache work reliably on Windows 11.

---

## 3. Quick Start (PowerShell)

```powershell
# 1. Install all workspace dependencies & auto-build shared packages
pnpm install

# 2. (Optional) Start local PostgreSQL 17 + Redis 7 in Docker Desktop
pnpm services:up
pnpm --filter @brofit/api db:migrate

# 3. Start the NestJS Sync API (defaults to port 3000; use SYNC_STORE_DRIVER=memory without Docker)
$env:SYNC_STORE_DRIVER="memory"; pnpm dev:api

# 4. In a second PowerShell tab, launch Expo Metro for Expo Go
pnpm mobile
```

> **Physical Device Tip on Windows 11**: When scanning the QR code in **Expo Go** over Wi-Fi, `apps/mobile/src/config/env.ts` automatically extracts your Windows PC's LAN IP from Metro's `hostUri` (`http://<LAN-IP>:3000`) instead of `localhost:3000`. Make sure Windows Defender Firewall permits Node.js on Private networks (port `3000` and `8081`), or override `EXPO_PUBLIC_API_URL`.

---

## 4. Architecture & Key Trade-Offs

### Offline-First Data & State Flow
1. **Active Session in RAM + `expo-sqlite/kv-store` (`Zustand + persist`)**:
   - Located in `apps/mobile/src/features/workout-logger/store/active-workout.store.ts`.
   - Every weight/rep/RPE tap mutates Zustand in RAM and persists synchronously via `Storage.setItemSync` (`expo-sqlite/kv-store`) for zero-lag crash recovery—achieving MMKV-class ergonomics while staying **100% Expo Go compatible**.
2. **Atomic Relational Commit (`expo-sqlite` + `Drizzle ORM`)**:
   - Upon tapping **Finish & Commit Workout**, `commitActiveWorkoutToSqlite` writes the `workout_sessions` header and all `workout_sets` rows inside a single `expoDb.withTransactionAsync(...)` transaction with `sync_status = 'PENDING'`.
   - Every syncable table carries `id` (client UUID v4), `created_at`, `updated_at`, `deleted_at` (soft-delete tombstone), and device-only `sync_status` (`PENDING` | `SYNCED` | `FAILED`).
3. **Explicit Push → Pull Sync Queue (`TanStack Query` → `NestJS 12`)**:
   - Located in `apps/mobile/src/features/sync/sync-queue.service.ts` and `apps/api/src/sync/`.
   - **Compare-And-Swap Acknowledgement**: Rows transition from `PENDING` → `SYNCED` using `WHERE id = ? AND updated_at = ?`, so offline edits made *while* an HTTP push is in flight remain `PENDING`.
   - **Dual Timestamp Watermark**: Conflict resolution uses client `updated_at` (Last-Write-Wins), whereas incremental `GET /api/v1/sync/pull?since=<cursor>` filters on monotonic server commit time (`server_received_at`) so late-pushed offline workouts are never missed by peer devices.

### "Expo Go First, EAS Ready" (Ports & Adapters)
- **Phase 1 (Current)**: Only libraries bundled in **Expo Go SDK 58** are installed. Always add mobile packages via:
  ```powershell
  cd apps/mobile
  npx expo install <package-name>
  ```
- **Phase 2 (EAS Development Build)**:
  - `apps/mobile/app.config.ts` (`APP_ENV` = `development` | `staging` | `production`) and `apps/mobile/eas.json` (`development`, `preview`, `production`) are pre-configured for side-by-side bundle IDs (`com.brofit.app.dev`, `.staging`, ``).
  - Hardware boundaries (`IHealthService`, `IBackgroundTimerService`, `ICameraService`) live in `apps/mobile/src/services/native/ports.ts`. Swap `ExpoGo*` fallback adapters for native HealthKit / Health Connect / VisionCamera / Live Activity implementations in `apps/mobile/src/services/native/index.tsx` without modifying any screen or domain store.

---

## 5. Verification Commands

```powershell
pnpm build        # Build shared packages & NestJS API via Turborepo
pnpm typecheck    # Strict TypeScript check across all 4 workspaces
pnpm lint         # Type-aware oxlint check
pnpm test         # Unit tests (@brofit/shared domain math + @brofit/api)
pnpm --filter @brofit/api test:e2e
```
