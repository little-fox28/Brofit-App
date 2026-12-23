import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Dynamic app config: one codebase, three side-by-side installable variants.
 *
 *   APP_ENV=development  → "Brofit (Dev)"      com.brofit.app.dev
 *   APP_ENV=staging      → "Brofit (Staging)"  com.brofit.app.staging
 *   APP_ENV=production   → "Brofit"            com.brofit.app
 *
 * APP_ENV is set per profile in eas.json. Locally it defaults to `development`.
 * PowerShell:  $env:APP_ENV="staging"; pnpm mobile
 */
type AppEnv = 'development' | 'staging' | 'production';

const APP_ENV: AppEnv = (() => {
  const value = process.env.APP_ENV ?? 'development';
  if (value === 'development' || value === 'staging' || value === 'production') return value;
  throw new Error(`Invalid APP_ENV "${value}". Expected development | staging | production.`);
})();

const VARIANTS: Record<AppEnv, { name: string; idSuffix: string; scheme: string }> = {
  development: { name: 'Brofit (Dev)', idSuffix: '.dev', scheme: 'brofit-dev' },
  staging: { name: 'Brofit (Staging)', idSuffix: '.staging', scheme: 'brofit-staging' },
  production: { name: 'Brofit', idSuffix: '', scheme: 'brofit' },
};

const BASE_BUNDLE_ID = 'com.brofit.app';
const variant = VARIANTS[APP_ENV];

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: variant.name,
  slug: 'brofit',
  owner: process.env.EXPO_OWNER, // set once you run `npx eas-cli@latest init`
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: variant.scheme,
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: `${BASE_BUNDLE_ID}${variant.idSuffix}`,
  },
  android: {
    package: `${BASE_BUNDLE_ID}${variant.idSuffix}`,
    adaptiveIcon: {
      backgroundColor: '#000000',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    bundler: 'metro',
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-image',
    'expo-localization',
    'expo-font',
    'expo-splash-screen',
    [
      'expo-image-picker',
      {
        photosPermission: 'Allow Brofit to select InBody sheets from your photo library.',
        cameraPermission: 'Allow Brofit to photograph your InBody sheet.',
      },
    ],
    // Phase 2 (EAS dev build) native plugins go here, e.g. health / background tasks.
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    appEnv: APP_ENV,
    /** Optional override. When unset in development, the app derives the API host from Metro. */
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? null,
    eas: {
      projectId: process.env.EAS_PROJECT_ID,
    },
  },
});
