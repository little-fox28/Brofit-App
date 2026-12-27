import type { InBodyExtractionDto } from '@brofit/shared';
import { create } from 'zustand';

export type InBodyReviewMode = 'scan' | 'manual';

interface InBodyDraftState {
  mode: InBodyReviewMode;
  extraction: InBodyExtractionDto | null;
  setScanDraft: (extraction: InBodyExtractionDto) => void;
  setManualDraft: () => void;
  clearDraft: () => void;
}

/**
 * Ephemeral in-memory draft store passing AI extraction results from Profile's scanner hook
 * to `/inbody-review` without serializing large payloads into Expo Router query parameters.
 */
export const useInBodyDraftStore = create<InBodyDraftState>((set) => ({
  mode: 'manual',
  extraction: null,
  setScanDraft: (extraction) => set({ mode: 'scan', extraction }),
  setManualDraft: () => set({ mode: 'manual', extraction: null }),
  clearDraft: () => set({ mode: 'manual', extraction: null }),
}));
