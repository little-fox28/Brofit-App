import { Storage } from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';
import type { StateStorage } from 'zustand/middleware';

/**
 * Shared synchronous-first `expo-sqlite/kv-store` adapter for Zustand `persist`.
 * Uses JSI sync calls on iOS/Android for zero-flash startup hydration and async calls on Web.
 */
export const sqliteKvStorage: StateStorage =
  Platform.OS === 'web'
    ? {
        getItem: (name) => Storage.getItem(name),
        setItem: (name, value) => Storage.setItem(name, value),
        removeItem: (name) => Storage.removeItem(name),
      }
    : {
        getItem: (name) => Storage.getItemSync(name),
        setItem: (name, value) => {
          Storage.setItemSync(name, value);
        },
        removeItem: (name) => {
          Storage.removeItemSync(name);
        },
      };

/** Safely reads and JSON-parses a stored key synchronously (returns null on Web or corruption). */
export function readKvJsonSync(key: string): unknown {
  if (Platform.OS === 'web') return null;
  try {
    const raw = Storage.getItemSync(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
