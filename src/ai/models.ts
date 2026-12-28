export interface SuggestedModelOption {
  id: string;
  label: string;
  role: 'text' | 'vision' | 'both';
  note: string;
}

export const DEFAULT_TEXT_FALLBACK_MODELS: string[] = [
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-26b-a4b-it:free',
  'recursive/flint-v1.1:free',
  'openrouter/free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'liquid/lfm-3-1.7b:free',
  'prime-intellect/intellect-4:free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
];

export const DEFAULT_VISION_FALLBACK_MODELS: string[] = [
  'particle-ai/particle-1:free',
  'google/gemma-4-26b-a4b-it:free',
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
];

export const SUGGESTED_FREE_MODELS: SuggestedModelOption[] = [
  {
    id: 'particle-ai/particle-1:free',
    label: 'Particle 1',
    role: 'both',
    note: 'Fast reliable free text & vision/OCR model (live-verified)',
  },
  {
    id: 'google/gemma-4-26b-a4b-it:free',
    label: 'Gemma 4 26B A4B IT',
    role: 'both',
    note: 'Fast multilingual text & vision/OCR MoE model',
  },
  {
    id: 'prime-intellect/intellect-4:free',
    label: 'Intellect 4',
    role: 'text',
    note: 'Strong primary model for Bangla/English MCQ, CQ & math',
  },
  {
    id: 'recursive/flint-v1.1:free',
    label: 'Flint v1.1',
    role: 'text',
    note: 'Independent fast free text fallback model',
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    label: 'Nemotron 3.5 Lightning',
    role: 'text',
    note: 'Fast structured JSON generation fallback',
  },
  {
    id: 'google/gemma-4-31b-it:free',
    label: 'Gemma 4 31B IT',
    role: 'both',
    note: 'Multilingual Bangla/English/Arabic text & vision model',
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    label: 'Nemotron 3 Ultra 550B',
    role: 'text',
    note: 'Large model for complex MCQ, CQ & structured JSON papers',
  },
  {
    id: 'z-ai/glm-5.3:free',
    label: 'GLM 5.3',
    role: 'text',
    note: 'Strong multilingual & Bangla/English reasoning fallback',
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl:free',
    label: 'Nemotron 3.5 Super VL',
    role: 'vision',
    note: 'Vision fallback for textbook photo OCR & visual extraction',
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    label: 'Nemotron 3 Nano Omni 30B',
    role: 'both',
    note: 'Reasoning & multimodal backup model',
  },
  {
    id: 'liquid/lfm-3-1.7b:free',
    label: 'LFM 3 1.7B',
    role: 'text',
    note: 'Lightweight ultra-fast fallback when larger models throttle',
  },
  {
    id: 'openrouter/free',
    label: 'OpenRouter Free Auto',
    role: 'both',
    note: 'Automatic OpenRouter free-tier router safety net',
  },
];

const MODEL_SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,119}$/;

export function isValidModelSlug(slug: string): boolean {
  return MODEL_SLUG_RE.test(slug.trim());
}

export function normalizeModelList(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!isValidModelSlug(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
    if (cleaned.length >= 12) break;
  }
  return cleaned.length > 0 ? cleaned : [...fallback];
}

export function parseCsvModelList(csv: string | undefined): string[] {
  if (!csv || !csv.trim()) return [];
  return csv
    .split(/[,|\n]/)
    .map((s) => s.trim())
    .filter((s) => isValidModelSlug(s));
}
