import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { usePreferencesStore } from '@/lib/preferences/preferences.store';

function shouldTriggerHaptics(): boolean {
  if (Platform.OS === 'web') return false;
  return usePreferencesStore.getState().hapticsEnabled;
}

/**
 * Safe `expo-haptics` wrapper respecting the user's `hapticsEnabled` preference.
 * Silently no-ops on Web or hardware without a haptic engine.
 */
export async function hapticLight(): Promise<void> {
  if (!shouldTriggerHaptics()) return;
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Ignore on unsupported devices / emulators.
  }
}

export async function hapticMedium(): Promise<void> {
  if (!shouldTriggerHaptics()) return;
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  } catch {
    // Ignore on unsupported devices / emulators.
  }
}

export async function hapticSuccess(): Promise<void> {
  if (!shouldTriggerHaptics()) return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Ignore on unsupported devices / emulators.
  }
}

export async function hapticError(): Promise<void> {
  if (!shouldTriggerHaptics()) return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {
    // Ignore on unsupported devices / emulators.
  }
}
