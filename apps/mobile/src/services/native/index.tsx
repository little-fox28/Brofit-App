import React, { createContext, useContext } from 'react';
import {
  ExpoGoBackgroundTimerService,
  ExpoGoCameraService,
  ExpoGoHealthService,
} from './expo-go.adapters';
import type { NativeServices } from './ports';

export * from './ports';
export * from './expo-go.adapters';

/**
 * Single composition root for hardware adapters.
 * When transitioning to Phase 2 (EAS Development Build), replace these three instantiations with
 * their native counterparts — feature screens and Zustand/Query logic remain untouched.
 */
export const defaultNativeServices: NativeServices = {
  health: new ExpoGoHealthService(),
  backgroundTimer: new ExpoGoBackgroundTimerService(),
  camera: new ExpoGoCameraService(),
};

const NativeServicesContext = createContext<NativeServices>(defaultNativeServices);

export function NativeServicesProvider({
  services = defaultNativeServices,
  children,
}: {
  services?: NativeServices;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <NativeServicesContext.Provider value={services}>{children}</NativeServicesContext.Provider>
  );
}

export function useNativeServices(): NativeServices {
  return useContext(NativeServicesContext);
}
