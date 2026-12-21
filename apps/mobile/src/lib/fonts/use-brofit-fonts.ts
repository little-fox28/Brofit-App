export interface BrofitFontsState {
  fontsLoaded: boolean;
  fontError: Error | null;
}

/**
 * Brofit uses native OS system fonts (`SF Pro` on iOS, `Roboto` on Android) with zero custom
 * font assets bundled, ensuring instant startup and authentic platform typography.
 */
export function useBrofitFonts(): BrofitFontsState {
  return {
    fontsLoaded: true,
    fontError: null,
  };
}
