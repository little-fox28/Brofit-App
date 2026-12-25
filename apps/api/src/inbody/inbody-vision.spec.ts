import { INBODY_METRIC_KEYS, type InBodyScanRequest } from '@brofit/shared';
import { vi } from 'vitest';
import { InBodyVisionProviderFactory } from './inbody-vision.factory.js';
import {
    InBodyVisionTimeoutError,
    InBodyVisionUnavailableError,
} from './inbody-vision.port.js';
import { BaseInBodyVisionAdapter } from './providers/base-inbody-vision.adapter.js';
import { GeminiInBodyVisionAdapter } from './providers/gemini-inbody-vision.adapter.js';
import { LocalOpenAiCompatibleVisionAdapter } from './providers/local-vision.adapter.js';

const SAMPLE_REQUEST: InBodyScanRequest = {
    imageBase64: Buffer.from('sample-inbody-jpeg-bytes').toString('base64'),
    mimeType: 'image/jpeg',
};

function buildValidRawJsonObject(): Record<string, unknown> {
    const confidence: Record<string, string> = {};
    for (const key of INBODY_METRIC_KEYS) {
        confidence[key] = 'high';
    }

    return {
        isValidInBodySheet: true,
        extraction: {
            metrics: {
                measuredAt: '24. 12. 2025 07:42',
                weightKg: '74,2',
                skeletalMuscleMassKg: 34.8,
                bodyFatPercentage: 16.5,
                bodyFatMassKg: 12.2,
                visceralFatLevel: 6,
                bmrKcal: 1710,
                inbodyScore: 84,
                bmi: 23.4,
                waistHipRatio: 0.86,
                recommendedCalorieKcal: 2150,
                fatControlKg: '-2,4',
                muscleControlKg: '+3,1',
                deviceModel: 'InBody 270S',
            },
            confidence,
            warnings: [],
        },
    };
}

class StubVisionAdapter extends BaseInBodyVisionAdapter {
    protected readonly providerName = 'StubVisionAdapter';

    constructor(
        private readonly options: {
            configured?: boolean;
            callImpl: (request: InBodyScanRequest, signal: AbortSignal) => Promise<string>;
            timeoutMs?: number;
        },
    ) {
        super(options.timeoutMs);
    }

    protected assertConfigured(): void {
        if (this.options.configured === false) {
            throw new InBodyVisionUnavailableError('Stub provider is unconfigured');
        }
    }

    protected callModel(request: InBodyScanRequest, signal: AbortSignal): Promise<string> {
        return this.options.callImpl(request, signal);
    }
}

describe('BaseInBodyVisionAdapter (Template Method)', () => {
    it('strips markdown ```json fences and normalizes Vietnamese comma decimals', async () => {
        const fencedPayload = `\`\`\`json\n${JSON.stringify(buildValidRawJsonObject())}\n\`\`\``;
        const adapter = new StubVisionAdapter({
            callImpl: () => Promise.resolve(fencedPayload),
        });

        const result = await adapter.extractFromImage(SAMPLE_REQUEST);
        expect(result.isValidInBodySheet).toBe(true);
        if (result.isValidInBodySheet) {
            expect(result.extraction.metrics.weightKg).toBe(74.2);
            expect(result.extraction.metrics.fatControlKg).toBe(-2.4);
            expect(result.extraction.metrics.muscleControlKg).toBe(3.1);
            expect(result.extraction.metrics.deviceModel).toBe('InBody 270S');
        }
    });

    it('maps AbortError / TimeoutError and elapsed timeoutMs to InBodyVisionTimeoutError', async () => {
        const abortAdapter = new StubVisionAdapter({
            callImpl: () => {
                const err = new Error('The operation was aborted');
                err.name = 'AbortError';
                return Promise.reject(err);
            },
        });

        await expect(abortAdapter.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionTimeoutError,
        );

        const slowAdapter = new StubVisionAdapter({
            timeoutMs: 15,
            callImpl: (_req, signal) =>
                new Promise<string>((_resolve, reject) => {
                    signal.addEventListener('abort', () => {
                        reject(signal.reason instanceof Error ? signal.reason : new Error('aborted'));
                    });
                }),
        });

        await expect(slowAdapter.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionTimeoutError,
        );
    });

    it('throws InBodyVisionUnavailableError when unconfigured or when model returns non-JSON output', async () => {
        const unconfigured = new StubVisionAdapter({
            configured: false,
            callImpl: () => Promise.resolve('{}'),
        });

        await expect(unconfigured.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionUnavailableError,
        );

        const malformed = new StubVisionAdapter({
            callImpl: () => Promise.resolve('Sorry, I cannot read this image.'),
        });

        await expect(malformed.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionUnavailableError,
        );
    });
});

describe('GeminiInBodyVisionAdapter', () => {
    it('throws InBodyVisionUnavailableError without calling fetch when GEMINI_API_KEY is missing', async () => {
        const fetchMock = vi.fn<typeof fetch>();
        const adapter = new GeminiInBodyVisionAdapter({
            apiKey: '',
            fetchFn: fetchMock,
        });

        await expect(adapter.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionUnavailableError,
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('calls Gemini generateContent with inline_data, responseSchema, temperature 0, and parses output', async () => {
        const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
            new Response(
                JSON.stringify({
                    candidates: [
                        {
                            content: {
                                parts: [{ text: JSON.stringify(buildValidRawJsonObject()) }],
                            },
                        },
                    ],
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
        );

        const adapter = new GeminiInBodyVisionAdapter({
            apiKey: 'test-gemini-key',
            model: 'gemini-2.5-flash',
            fetchFn: fetchMock,
        });

        const result = await adapter.extractFromImage(SAMPLE_REQUEST);
        expect(result.isValidInBodySheet).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        const [url, init] = fetchMock.mock.calls[0] ?? [];
        expect(typeof url).toBe('string');
        expect(typeof url === 'string' ? url : '').toContain(
            '/models/gemini-2.5-flash:generateContent',
        );
        expect(init?.method).toBe('POST');
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        expect((init?.headers as Record<string, string> | undefined)?.['x-goog-api-key']).toBe(
            'test-gemini-key',
        );

        expect(typeof init?.body).toBe('string');
        const sentBody = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
            contents: Array<{ parts: Array<{ inline_data?: { mime_type: string; data: string } }> }>;
            generationConfig: { responseMimeType: string; responseSchema: unknown; temperature: number };
        };
        expect(sentBody.contents[0]?.parts[1]?.inline_data).toEqual({
            mime_type: SAMPLE_REQUEST.mimeType,
            data: SAMPLE_REQUEST.imageBase64,
        });
        expect(sentBody.generationConfig.responseMimeType).toBe('application/json');
        expect(sentBody.generationConfig.responseSchema).toBeDefined();
        expect(sentBody.generationConfig.temperature).toBe(0);
    });

    it('maps Gemini HTTP 503 to InBodyVisionUnavailableError and HTTP 504 to InBodyVisionTimeoutError', async () => {
        const unavailableFetch = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(new Response('Service overloaded', { status: 503 }));
        const adapter503 = new GeminiInBodyVisionAdapter({
            apiKey: 'test-key',
            fetchFn: unavailableFetch,
        });
        await expect(adapter503.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionUnavailableError,
        );

        const timeoutFetch = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(new Response('Gateway timeout', { status: 504 }));
        const adapter504 = new GeminiInBodyVisionAdapter({
            apiKey: 'test-key',
            fetchFn: timeoutFetch,
        });
        await expect(adapter504.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionTimeoutError,
        );
    });
});

describe('LocalOpenAiCompatibleVisionAdapter', () => {
    it('throws InBodyVisionUnavailableError when LOCAL_AI_MODEL is missing', async () => {
        const fetchMock = vi.fn<typeof fetch>();
        const adapter = new LocalOpenAiCompatibleVisionAdapter({
            baseUrl: 'http://localhost:11434/v1',
            model: '',
            fetchFn: fetchMock,
        });

        await expect(adapter.extractFromImage(SAMPLE_REQUEST)).rejects.toBeInstanceOf(
            InBodyVisionUnavailableError,
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('calls /chat/completions with data URI image_url, json_object format, optional Bearer key, and strips fences', async () => {
        const fencedText = `\`\`\`json\n${JSON.stringify(buildValidRawJsonObject())}\n\`\`\``;
        const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
            new Response(
                JSON.stringify({
                    choices: [{ message: { content: fencedText } }],
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
        );

        const adapter = new LocalOpenAiCompatibleVisionAdapter({
            baseUrl: 'http://localhost:11434/v1/',
            model: 'qwen2.5vl:7b',
            apiKey: 'local-secret',
            fetchFn: fetchMock,
        });

        const result = await adapter.extractFromImage(SAMPLE_REQUEST);
        expect(result.isValidInBodySheet).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        const [url, init] = fetchMock.mock.calls[0] ?? [];
        expect(url).toBe('http://localhost:11434/v1/chat/completions');
        expect((init?.headers as Record<string, string> | undefined)?.Authorization).toBe(
            'Bearer local-secret',
        );
        expect(init?.signal).toBeInstanceOf(AbortSignal);

        expect(typeof init?.body).toBe('string');
        const sentBody = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
            model: string;
            temperature: number;
            response_format: { type: string };
            messages: Array<{
                role: string;
                content: string | Array<{ type: string; image_url?: { url: string } }>;
            }>;
        };
        expect(sentBody.model).toBe('qwen2.5vl:7b');
        expect(sentBody.temperature).toBe(0);
        expect(sentBody.response_format).toEqual({ type: 'json_object' });
        const userContent = sentBody.messages[1]?.content;
        expect(Array.isArray(userContent)).toBe(true);
        if (Array.isArray(userContent)) {
            expect(userContent[1]?.image_url?.url).toBe(
                `data:${SAMPLE_REQUEST.mimeType};base64,${SAMPLE_REQUEST.imageBase64}`,
            );
        }
    });
});

describe('InBodyVisionProviderFactory', () => {
    it('returns GeminiInBodyVisionAdapter by default and for INBODY_VISION_DRIVER=gemini', () => {
        const defaultProvider = InBodyVisionProviderFactory.create({});
        expect(defaultProvider).toBeInstanceOf(GeminiInBodyVisionAdapter);

        const geminiProvider = InBodyVisionProviderFactory.create({
            INBODY_VISION_DRIVER: 'gemini',
            GEMINI_API_KEY: 'test-key',
        });
        expect(geminiProvider).toBeInstanceOf(GeminiInBodyVisionAdapter);
    });

    it('returns LocalOpenAiCompatibleVisionAdapter for INBODY_VISION_DRIVER=local', () => {
        const localProvider = InBodyVisionProviderFactory.create({
            INBODY_VISION_DRIVER: 'local',
            LOCAL_AI_BASE_URL: 'http://localhost:1234/v1',
            LOCAL_AI_MODEL: 'qwen2.5-vl-7b',
        });
        expect(localProvider).toBeInstanceOf(LocalOpenAiCompatibleVisionAdapter);
    });

    it('throws a clear configuration error for unsupported drivers', () => {
        expect(() =>
            InBodyVisionProviderFactory.create({
                INBODY_VISION_DRIVER: 'unknown-provider',
            }),
        ).toThrow(/Unsupported INBODY_VISION_DRIVER "unknown-provider"/);
    });
});