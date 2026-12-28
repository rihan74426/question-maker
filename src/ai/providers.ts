import { AIProviderId } from '../types';

export interface AIProviderInfo {
  id: AIProviderId;
  name: string;
  style: 'openai' | 'anthropic';
  endpoint: string;
  defaultModel: string;
  supportsVision: boolean;
  note: string;
  keyUrl: string;
}

export const AI_PROVIDERS: AIProviderInfo[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter (Default)',
    style: 'openai',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'openrouter/free',
    supportsVision: true,
    note: 'Auto-routes to live free models for JSON, Bangla/Arabic, and textbook photos.',
    keyUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    style: 'openai',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    defaultModel: 'gemini-helium',
    supportsVision: true,
    note: 'Strong Bangla, Arabic, and photo OCR support. Server-side Gemini is automatic when configured.',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    style: 'openai',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    supportsVision: true,
    note: 'Reliable JSON and vision support.',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    style: 'anthropic',
    endpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-3-5-sonnet-latest',
    supportsVision: true,
    note: 'Uses browser-direct header.',
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'groq',
    name: 'Groq',
    style: 'openai',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    defaultModel: 'llama-3.3-70b-versatile',
    supportsVision: false,
    note: 'Very fast inference with a free tier.',
    keyUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    style: 'openai',
    endpoint: 'https://api.deepseek.com/chat/completions',
    defaultModel: 'deepseek-chat',
    supportsVision: false,
    note: 'Affordable text-only generation.',
    keyUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    style: 'openai',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    defaultModel: 'mistral-small-latest',
    supportsVision: false,
    note: 'Good multilingual performance.',
    keyUrl: 'https://console.mistral.ai/api-keys/',
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    style: 'openai',
    endpoint: 'https://api.x.ai/v1/chat/completions',
    defaultModel: 'grok-4.6',
    supportsVision: true,
    note: 'Fast Grok 4.6 model with text, JSON, and vision OCR support.',
    keyUrl: 'https://console.x.ai/',
  },
  {
    id: 'custom',
    name: 'Custom (OpenAI-compatible)',
    style: 'openai',
    endpoint: '',
    defaultModel: '',
    supportsVision: true,
    note: 'Any OpenAI-compatible gateway URL.',
    keyUrl: '',
  },
];

export function getProviderInfo(id: AIProviderId): AIProviderInfo {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0];
}
