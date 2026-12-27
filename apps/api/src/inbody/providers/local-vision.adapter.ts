import type { InBodyScanRequest } from '@brofit/shared';
import {
  InBodyVisionTimeoutError,
  InBodyVisionUnavailableError,
} from '../inbody-vision.port.js';
import { BaseInBodyVisionAdapter } from './base-inbody-vision.adapter.js';

const DEFAULT_LOCAL_AI_BASE_URL = 'http://localhost:11434/v1';
const DEFAULT_LOCAL_TIMEOUT_MS = 90_000;

export interface LocalVisionAdapterConfig {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

interface OpenAiChatCompletionPart {
  type?: unknown;
  text?: unknown;
}

interface OpenAiChatCompletionsResponse {
  choices?: Array<{
    message?: {
      content?: string | OpenAiChatCompletionPart[] | null;
    };
  }>;
}

/**
 * Concrete Vision LLM adapter compatible with any local OpenAI-compatible runtime
 * (Ollama, LM Studio, vLLM, llama.cpp server) exposing `/v1/chat/completions`.
 */
export class LocalOpenAiCompatibleVisionAdapter extends BaseInBodyVisionAdapter {
  protected readonly providerName = 'LocalOpenAiCompatibleVisionAdapter';

  private readonly baseUrl: string;
  private readonly model: string;
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: LocalVisionAdapterConfig = {}) {
    super(config.timeoutMs ?? DEFAULT_LOCAL_TIMEOUT_MS);
    const rawBaseUrl = (
      config.baseUrl ??
      process.env.LOCAL_AI_BASE_URL ??
      DEFAULT_LOCAL_AI_BASE_URL
    ).trim();
    this.baseUrl = (rawBaseUrl || DEFAULT_LOCAL_AI_BASE_URL).replace(/\/+$/, '');
    this.model = (config.model ?? process.env.LOCAL_AI_MODEL ?? '').trim();
    this.apiKey = (config.apiKey ?? process.env.LOCAL_AI_API_KEY ?? '').trim();
    this.fetchFn = config.fetchFn ?? fetch;
  }

  protected assertConfigured(): void {
    if (!this.baseUrl) {
      throw new InBodyVisionUnavailableError(
        'LOCAL_AI_BASE_URL is not configured for LocalOpenAiCompatibleVisionAdapter.',
      );
    }

    if (!this.model) {
      throw new InBodyVisionUnavailableError(
        'LOCAL_AI_MODEL is required when INBODY_VISION_DRIVER is set to "local".',
      );
    }
  }

  protected async callModel(request: InBodyScanRequest, signal: AbortSignal): Promise<string> {
    const endpoint = `${this.baseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const dataUri = `data:${request.mimeType};base64,${request.imageBase64}`;
    const userInstruction = [
      'Extract all 14 InBody body composition metrics from this image and return ONLY a single JSON object matching this schema:',
      JSON.stringify(this.buildJsonSchema()),
    ].join('\n');

    const messages = [
      {
        role: 'system',
        content: this.buildSystemPrompt(),
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: userInstruction },
          {
            type: 'image_url',
            image_url: {
              url: dataUri,
            },
          },
        ],
      },
    ];

    let response = await this.sendChatCompletion(
      endpoint,
      headers,
      {
        model: this.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        reasoning_effort: 'none',
        chat_template_kwargs: { enable_thinking: false },
        messages,
      },
      signal,
    );

    // LM Studio rejects `response_format.type = "json_object"` with HTTP 400 (expects "json_schema" or "text").
    // Fall back transparently to `{ type: "text" }` when that specific validation error occurs.
    if (response.status === 400) {
      const firstError = await this.readErrorDetail(response);
      if (firstError.includes('response_format')) {
        response = await this.sendChatCompletion(
          endpoint,
          headers,
          {
            model: this.model,
            temperature: 0,
            response_format: { type: 'text' },
            reasoning_effort: 'none',
            chat_template_kwargs: { enable_thinking: false },
            messages,
          },
          signal,
        );
      } else {
        throw new InBodyVisionUnavailableError(
          `${this.providerName} HTTP 400: ${firstError}`,
        );
      }
    }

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

    const payload = (await response.json()) as OpenAiChatCompletionsResponse;
    const text = this.extractMessageContent(payload);
    if (!text) {
      throw new InBodyVisionUnavailableError(
        `${this.providerName} returned an empty chat completion response.`,
      );
    }

    return this.stripThinkingTags(text);
  }

  private sendChatCompletion(
    endpoint: string,
    headers: Record<string, string>,
    body: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<Response> {
    return this.fetchFn(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  }

  private stripThinkingTags(rawText: string): string {
    return rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  }

  private extractMessageContent(payload: OpenAiChatCompletionsResponse): string | null {
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content === 'string') {
      const trimmed = content.trim();
      return trimmed.length > 0 ? trimmed : null;
    }

    if (Array.isArray(content)) {
      const texts = content
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .filter((chunk) => chunk.length > 0);
      return texts.length > 0 ? texts.join('\n') : null;
    }

    return null;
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
