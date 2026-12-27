import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { z } from 'zod';

const appEnvSchema = z.enum(['dev', 'staging', 'prod']);
export type PublicAppEnv = z.infer<typeof appEnvSchema>;

const publicEnvSchema = z.object({
  EXPO_PUBLIC_APP_ENV: appEnvSchema.default('dev'),
  EXPO_PUBLIC_API_URL: z.url().optional(),
});

function resolveDefaultDevApiUrl(): string {
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri && Platform.OS !== 'web') {
    const lanHost = hostUri.split(':')[0];
    if (lanHost && lanHost !== 'localhost' && lanHost !== '127.0.0.1') {
      return `http://${lanHost}:3000`;
    }
  }
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:3000';
  }
  return 'http://localhost:3000';
}

function normalizeExtraEnv(raw: unknown): PublicAppEnv | undefined {
  if (raw === 'development' || raw === 'dev') return 'dev';
  if (raw === 'staging') return 'staging';
  if (raw === 'production' || raw === 'prod') return 'prod';
  return undefined;
}

const extra = (Constants.expoConfig?.extra ?? {}) as {
  appEnv?: unknown;
  apiUrl?: string | null;
};

const rawApiUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  (typeof extra.apiUrl === 'string' && extra.apiUrl.trim().length > 0 ? extra.apiUrl : undefined);

const parsed = publicEnvSchema.safeParse({
  EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV ?? normalizeExtraEnv(extra.appEnv) ?? 'dev',
  EXPO_PUBLIC_API_URL: rawApiUrl,
});

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`[Brofit Env] Invalid public environment configuration — ${issues}`);
}

export const ENV = {
  appEnv: parsed.data.EXPO_PUBLIC_APP_ENV,
  apiUrl: parsed.data.EXPO_PUBLIC_API_URL ?? resolveDefaultDevApiUrl(),
} as const;
