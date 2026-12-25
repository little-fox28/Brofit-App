import type { InBodyScanRequest } from '@brofit/shared';
import {
    InBodyVisionTimeoutError,
    InBodyVisionUnavailableError,
} from '../inbody-vision.port.js';
import { BaseInBodyVisionAdapter } from './base-inbody-vision.adapter.js';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiInBodyVisionConfig {
    apiKey?: string;
    model?: string;
    baseUrl?: string;
    timeoutMs?: number;
    fetchFn?: typeof fetch;
}

interface GeminiGenerateContentResponse {
    candidates?: Array<{
        content?: {
            parts?: Array<{
                text?: unknown;
            }>;
        };
    }>;
    error?: {
        message?: unknown;
    };
}

/**
 * Concrete Vision LLM adapter targeting Google Gemini (`generateContent` REST API)
 * using native Node 24 `fetch` and Structured Outputs (`responseSchema`).
 */
export class GeminiInBodyVisionAdapter extends BaseInBodyVisionAdapter {
    protected readonly providerName = 'GeminiInBodyVisionAdapter';

    private readonly apiKey: string;
    private readonly model: string;
    private readonly baseUrl: string;
    private readonly fetchFn: typeof fetch;

    constructor(config: GeminiInBodyVisionConfig = {}) {
        super(config.timeoutMs);
        this.apiKey = (config.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
        this.model = (config.model ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
        this.baseUrl = (config.baseUrl ?? DEFAULT_GEMINI_BASE_URL).trim().replace(/\/+$/, '');
        this.fetchFn = config.fetchFn ?? fetch;
    }

    protected assertConfigured(): void {
        if (!this.apiKey) {
            throw new InBodyVisionUnavailableError(
                'GEMINI_API_KEY is not configured for GeminiInBodyVisionAdapter.',
            );
        }
    }

    protected async callModel(request: InBodyScanRequest, signal: AbortSignal): Promise<string> {
        const endpoint = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;

        const response = await this.fetchFn(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': this.apiKey,
            },
            body: JSON.stringify({
                systemInstruction: {
                    parts: [{ text: this.buildSystemPrompt() }],
                },
                contents: [
                    {
                        role: 'user',
                        parts: [
                            {
                                text: 'Extract all 14 InBody body composition metrics from this image into the required JSON schema.',
                            },
                            {
                                inline_data: {
                                    mime_type: request.mimeType,
                                    data: request.imageBase64,
                                },
                            },
                        ],
                    },
                ],
                generationConfig: {
                    responseMimeType: 'application/json',
                    responseSchema: this.buildJsonSchema(),
                    temperature: 0,
                },
            }),
            signal,
        });

        if (!response.ok) {
            const detail = await this.readErrorDetail(response);
            if (response.status === 408 || response.status === 504) {
                throw new InBodyVisionTimeoutError(
                    `${this.providerName} upstream timeout (${response.status}): ${detail}`,
                );
            }
            throw new InBodyVisionUnavailableError(
                `${this.providerName} HTTP ${response.status}: ${detail}`,
            );
        }

        const payload = (await response.json()) as GeminiGenerateContentResponse;
        const text = this.extractCandidateText(payload);
        if (!text) {
            throw new InBodyVisionUnavailableError(
                `${this.providerName} returned an empty candidate response.`,
            );
        }

        return text;
    }

    private extractCandidateText(payload: GeminiGenerateContentResponse): string | null {
        const parts = payload.candidates?.[0]?.content?.parts;
        if (!Array.isArray(parts)) {
            return null;
        }

        const texts = parts
            .map((part) => (typeof part.text === 'string' ? part.text : ''))
            .filter((chunk) => chunk.length > 0);

        return texts.length > 0 ? texts.join('\n') : null;
    }

    private async readErrorDetail(response: Response): Promise<string> {
        try {
            const raw = (await response.text()).trim();
            return raw.length > 0 ? raw.slice(0, 300) : response.statusText || 'Upstream error';
        } catch {
            return response.statusText || 'Upstream error';
        }
    }
}