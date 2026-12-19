import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type AppEnv = 'development' | 'staging' | 'production';

function resolveDefaultDevApiUrl(): string {
  // On a physical phone running Expo Go over LAN, `localhost` points to the phone, not the
  // Windows 11 host machine. Extract the LAN IP directly from Metro's `hostUri` when available.
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri && Platform.OS !== 'web') {
    const lanHost = hostUri.split(':')[0];
    if (lanHost) {
      return `http://${lanHost}:3000`;
    }
  }
  return 'http://localhost:3000';
}

const extra = (Constants.expoConfig?.extra ?? {}) as {
  appEnv?: AppEnv;
  apiUrl?: string | null;
};

export const ENV = {
  appEnv: extra.appEnv ?? 'development',
  apiUrl:
    process.env.EXPO_PUBLIC_API_URL ??
    (typeof extra.apiUrl === 'string' && extra.apiUrl.length > 0
      ? extra.apiUrl
      : resolveDefaultDevApiUrl()),
} as const;
