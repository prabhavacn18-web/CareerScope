import { GoogleGenAI } from '@google/genai';

export const GEMINI_MODEL = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI agents.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export interface GroundedSource {
  title: string;
  url: string;
  sourceName?: string;
}

export function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 950);
    }
    return '';
  } catch {
    return '';
  }
}

export function hostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Web Source';
  }
}

export function extractCitations(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{
        type?: string;
        url?: string;
        title?: string;
      }>;
    }>;
  }>;
}): GroundedSource[] {
  const map = new Map<string, GroundedSource>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url) {
              const safe = sanitizeHttpUrl(ann.url);
              if (safe && !map.has(safe)) {
                map.set(safe, {
                  title: (ann.title || hostnameLabel(safe)).slice(0, 140),
                  url: safe,
                  sourceName: hostnameLabel(safe),
                });
              }
            }
          }
        }
      }
    }
  }
  return Array.from(map.values()).slice(0, 35);
}

export function parseJsonFromOutput<T>(raw: string | undefined): T {
  const text = (raw || '').trim();
  if (!text) {
    throw new Error('The AI model returned an empty response. Please try again.');
  }

  // Try direct parse first
  try {
    return JSON.parse(text) as T;
  } catch {
    // Strip markdown code fences if present
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      try {
        return JSON.parse(fenceMatch[1].trim()) as T;
      } catch {
        // Fall through
      }
    }
    // Extract first JSON object or array
    const firstObj = text.indexOf('{');
    const lastObj = text.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      return JSON.parse(text.slice(firstObj, lastObj + 1)) as T;
    }
    const firstArr = text.indexOf('[');
    const lastArr = text.lastIndexOf(']');
    if (firstArr !== -1 && lastArr > firstArr) {
      return JSON.parse(text.slice(firstArr, lastArr + 1)) as T;
    }
    throw new Error('Could not parse structured data from the AI response.');
  }
}

export function isQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 429 ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('429') ||
    raw.toLowerCase().includes('exceeded your current quota')
  );
}

export async function runWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 1,
  baseDelayMs = 800
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const raw = err instanceof Error ? err.message : String(err);
      const isHardQuota = raw.toLowerCase().includes('check your plan and billing details');
      if (attempt < maxRetries && isQuotaError(err) && !isHardQuota) {
        await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 502,
      message: 'Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (isQuotaError(err)) {
    return {
      status: 429,
      message:
        'AI quota limit reached on your current API key tier. Wait a moment to retry, or switch to a billed key in Settings > Secrets.',
    };
  }
  return { status: 500, message: raw.slice(0, 300) };
}

