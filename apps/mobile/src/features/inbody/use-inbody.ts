import {
  InBodyExtractionSchema,
  mapInBodyScanError,
  type InBodyExtractionDto,
  type InBodyRecordInput,
  type InBodyScanRequest,
  type MappedInBodyScanError,
} from '@brofit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ENV } from '@/config/env';
import { queryKeys } from '@/lib/query-client';
import {
  getLatestInBodyRecord,
  listInBodyRecords,
  saveInBodyRecordAtomic,
} from './inbody.repository';

const CLIENT_SCAN_TIMEOUT_MS = 95_000;

export interface ScanInBodyVariables {
  payload: InBodyScanRequest;
  signal?: AbortSignal;
}

export class InBodyScanHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'InBodyScanHttpError';
    this.status = status;
    this.code = code;
  }
}

interface RawApiErrorBody {
  code?: unknown;
  message?: unknown;
}

function resolveErrorCodeFromStatus(status: number, rawCode: unknown): string {
  if (typeof rawCode === 'string' && rawCode.length > 0) {
    return rawCode;
  }
  if (status === 422) return 'INVALID_INBODY_IMAGE';
  if (status === 504 || status === 408) return 'AI_TIMEOUT';
  return 'AI_SERVICE_UNAVAILABLE';
}

async function scanInBodySheet({
  payload,
  signal,
}: ScanInBodyVariables): Promise<InBodyExtractionDto> {
  const timeoutController = new AbortController();
  let timedOut = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, CLIENT_SCAN_TIMEOUT_MS);

  const handleExternalAbort = () => {
    timeoutController.abort();
  };

  if (signal?.aborted) {
    clearTimeout(timeoutId);
    const abortError = new Error('InBody scan cancelled');
    abortError.name = 'AbortError';
    throw abortError;
  }

  signal?.addEventListener('abort', handleExternalAbort, { once: true });

  try {
    const response = await fetch(`${ENV.apiUrl}/api/v1/inbody/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: timeoutController.signal,
    });

    if (!response.ok) {
      let body: RawApiErrorBody = {};
      try {
        body = (await response.json()) as RawApiErrorBody;
      } catch {
        // Non-JSON error body; fall back to HTTP status mapping.
      }
      const code = resolveErrorCodeFromStatus(response.status, body.code);
      const message =
        typeof body.message === 'string'
          ? body.message
          : `InBody scan failed with HTTP ${response.status}`;
      throw new InBodyScanHttpError(response.status, code, message);
    }

    const rawJson: unknown = await response.json();
    const parsed = InBodyExtractionSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new InBodyScanHttpError(
        503,
        'AI_SERVICE_UNAVAILABLE',
        'InBody API returned an unexpected payload.',
      );
    }

    return parsed.data;
  } catch (error: unknown) {
    if (timedOut) {
      const timeoutError = new Error('InBody scan timed out');
      timeoutError.name = 'TimeoutError';
      throw timeoutError;
    }
    if (signal?.aborted) {
      const abortError = new Error('InBody scan cancelled');
      abortError.name = 'AbortError';
      throw abortError;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', handleExternalAbort);
  }
}

export function useInBodyRecordsQuery(limit = 50) {
  return useQuery({
    queryKey: [...queryKeys.inbodyRecords, limit] as const,
    queryFn: () => listInBodyRecords(limit),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useLatestInBodyRecordQuery() {
  return useQuery({
    queryKey: [...queryKeys.inbodyRecords, 'latest'] as const,
    queryFn: getLatestInBodyRecord,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useScanInBodyMutation() {
  return useMutation<InBodyExtractionDto, MappedInBodyScanError, ScanInBodyVariables>({
    mutationFn: async (variables) => {
      try {
        return await scanInBodySheet(variables);
      } catch (error: unknown) {
        throw mapInBodyScanError(error);
      }
    },
  });
}

export function useSaveInBodyRecordMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: InBodyRecordInput) => saveInBodyRecordAtomic(input),
    onSuccess: (result) => {
      if (result.updatedProfile) {
        queryClient.setQueryData(queryKeys.profile, result.updatedProfile);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inbodyRecords });
    },
  });
}
