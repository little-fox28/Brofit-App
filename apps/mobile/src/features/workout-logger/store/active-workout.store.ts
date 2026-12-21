import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ExerciseRow } from '@/db/schema';
import type { ProgramWithSlots } from '@/features/programs/programs.repository';
import { sqliteKvStorage } from '@/lib/storage/sqlite-kv';

export interface ActiveSetDraft {
  id: string;
  weightKg: number;
  reps: number;
  rpe: number | null;
  isWarmup: boolean;
  completedAt: number | null;
}

export interface ActiveExerciseBlockDraft {
  blockId: string;
  exerciseId: string;
  exerciseName: string;
  restSeconds: number;
  sets: ActiveSetDraft[];
}

export interface ActiveWorkoutDraft {
  id: string;
  programId: string | null;
  name: string;
  startedAt: number;
  notes: string;
  blocks: ActiveExerciseBlockDraft[];
}

export interface ActiveWorkoutState {
  draft: ActiveWorkoutDraft | null;
  autoRestTimer: boolean;
  setAutoRestTimer: (enabled: boolean) => void;
  startBlankWorkout: (name?: string) => void;
  startFromProgram: (program: ProgramWithSlots) => void;
  updateMeta: (patch: Partial<Pick<ActiveWorkoutDraft, 'name' | 'notes'>>) => void;
  addExerciseBlock: (exercise: Pick<ExerciseRow, 'id' | 'name'>, restSeconds?: number) => void;
  removeExerciseBlock: (blockId: string) => void;
  addSet: (blockId: string) => void;
  duplicateSet: (blockId: string, setId: string) => void;
  removeSet: (blockId: string, setId: string) => void;
  updateSet: (
    blockId: string,
    setId: string,
    patch: Partial<Pick<ActiveSetDraft, 'weightKg' | 'reps' | 'rpe' | 'isWarmup'>>,
  ) => void;
  toggleSetComplete: (blockId: string, setId: string) => boolean;
  clearDraft: () => void;
}

function makeDefaultSet(overrides?: Partial<ActiveSetDraft>): ActiveSetDraft {
  return {
    id: Crypto.randomUUID(),
    weightKg: 60,
    reps: 8,
    rpe: 8,
    isWarmup: false,
    completedAt: null,
    ...overrides,
  };
}

export const useActiveWorkoutStore = create<ActiveWorkoutState>()(
  persist(
    (set, get) => ({
      draft: null,
      autoRestTimer: true,

      setAutoRestTimer: (enabled) => set({ autoRestTimer: enabled }),

      startBlankWorkout: (name = 'Freestyle Workout') => {
        set({
          draft: {
            id: Crypto.randomUUID(),
            programId: null,
            name,
            startedAt: Date.now(),
            notes: '',
            blocks: [],
          },
        });
      },

      startFromProgram: (program) => {
        const blocks: ActiveExerciseBlockDraft[] = program.slots.map((slot) => ({
          blockId: Crypto.randomUUID(),
          exerciseId: slot.exerciseId,
          exerciseName: slot.exercise.name,
          restSeconds: slot.restSeconds ?? 120,
          sets: Array.from({ length: slot.targetSets }, () =>
            makeDefaultSet({
              reps: slot.targetRepsMin,
              rpe: slot.targetRpe ?? 8,
            }),
          ),
        }));

        set({
          draft: {
            id: Crypto.randomUUID(),
            programId: program.id,
            name: program.name,
            startedAt: Date.now(),
            notes: '',
            blocks,
          },
        });
      },

      updateMeta: (patch) => {
        const current = get().draft;
        if (!current) return;
        set({ draft: { ...current, ...patch } });
      },

      addExerciseBlock: (exercise, restSeconds = 120) => {
        const current = get().draft;
        if (!current) return;
        const nextBlock: ActiveExerciseBlockDraft = {
          blockId: Crypto.randomUUID(),
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          restSeconds,
          sets: [makeDefaultSet()],
        };
        set({ draft: { ...current, blocks: [...current.blocks, nextBlock] } });
      },

      removeExerciseBlock: (blockId) => {
        const current = get().draft;
        if (!current) return;
        set({
          draft: {
            ...current,
            blocks: current.blocks.filter((b) => b.blockId !== blockId),
          },
        });
      },

      addSet: (blockId) => {
        const current = get().draft;
        if (!current) return;
        set({
          draft: {
            ...current,
            blocks: current.blocks.map((block) => {
              if (block.blockId !== blockId) return block;
              const lastSet = block.sets[block.sets.length - 1];
              return {
                ...block,
                sets: [
                  ...block.sets,
                  makeDefaultSet(
                    lastSet
                      ? {
                          weightKg: lastSet.weightKg,
                          reps: lastSet.reps,
                          rpe: lastSet.rpe,
                          isWarmup: false,
                        }
                      : undefined,
                  ),
                ],
              };
            }),
          },
        });
      },

      duplicateSet: (blockId, setId) => {
        const current = get().draft;
        if (!current) return;
        set({
          draft: {
            ...current,
            blocks: current.blocks.map((block) => {
              if (block.blockId !== blockId) return block;
              const idx = block.sets.findIndex((s) => s.id === setId);
              const source = idx >= 0 ? block.sets[idx] : undefined;
              if (!source) return block;
              const copy = makeDefaultSet({
                weightKg: source.weightKg,
                reps: source.reps,
                rpe: source.rpe,
                isWarmup: source.isWarmup,
              });
              const nextSets = [...block.sets];
              nextSets.splice(idx + 1, 0, copy);
              return { ...block, sets: nextSets };
            }),
          },
        });
      },

      removeSet: (blockId, setId) => {
        const current = get().draft;
        if (!current) return;
        set({
          draft: {
            ...current,
            blocks: current.blocks.map((block) =>
              block.blockId === blockId
                ? { ...block, sets: block.sets.filter((s) => s.id !== setId) }
                : block,
            ),
          },
        });
      },

      updateSet: (blockId, setId, patch) => {
        const current = get().draft;
        if (!current) return;
        set({
          draft: {
            ...current,
            blocks: current.blocks.map((block) =>
              block.blockId === blockId
                ? {
                    ...block,
                    sets: block.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
                  }
                : block,
            ),
          },
        });
      },

      toggleSetComplete: (blockId, setId) => {
        const current = get().draft;
        if (!current) return false;
        let becameComplete = false;
        const now = Date.now();
        set({
          draft: {
            ...current,
            blocks: current.blocks.map((block) =>
              block.blockId === blockId
                ? {
                    ...block,
                    sets: block.sets.map((s) => {
                      if (s.id !== setId) return s;
                      becameComplete = s.completedAt === null;
                      return { ...s, completedAt: becameComplete ? now : null };
                    }),
                  }
                : block,
            ),
          },
        });
        return becameComplete;
      },

      clearDraft: () => set({ draft: null }),
    }),
    {
      name: 'brofit:active-workout-draft:v1',
      storage: createJSONStorage(() => sqliteKvStorage),
    },
  ),
);
