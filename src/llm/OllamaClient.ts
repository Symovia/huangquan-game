// LLM 客户端调度器：根据 Settings.provider 走 OpenRouter 或本地 Ollama。
// 文件名保留 OllamaClient 是为了不动到所有 import 路径；实际是多 provider dispatcher。

import { useSettingsStore } from '@/state/Settings';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  model?: string;
  temperature?: number;
  top_p?: number;
  stop?: string[];
  repeat_penalty?: number;
  num_predict?: number;
  signal?: AbortSignal;
  onToken?: (token: string) => void;
}

const OLLAMA_ENDPOINT = 'http://127.0.0.1:11434/api/chat';
const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/chat/completions';

export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string> {
  const s = useSettingsStore.getState();
  if (s.provider === 'openrouter') return chatOpenAICompat(messages, opts, 'openrouter');
  if (s.provider === 'deepseek')   return chatOpenAICompat(messages, opts, 'deepseek');
  return chatOllama(messages, opts);
}

// ── OpenAI 兼容 SSE 流式（OpenRouter / DeepSeek 共用）──────────────────
async function chatOpenAICompat(
  messages: ChatMessage[],
  opts: ChatOptions,
  provider: 'openrouter' | 'deepseek'
): Promise<string> {
  const s = useSettingsStore.getState();
  const apiKey = s.apiKeys[provider]?.trim();
  if (!apiKey) {
    throw new Error(`${provider}: 未设置 API key（在 AuthorPanel · 模型接入填写）`);
  }

  const body = {
    model: opts.model ?? s.selectedModel,
    messages,
    stream: true,
    temperature: opts.temperature ?? 0.7,
    top_p: opts.top_p ?? 0.9,
    max_tokens: opts.num_predict ?? 220,
    stop: opts.stop,
    // 弱化映射：OpenAI 系叫 frequency_penalty，量级和 ollama 的 repeat_penalty 不同
    frequency_penalty: Math.min(1.5, Math.max(0, ((opts.repeat_penalty ?? 1.18) - 1) * 1.2))
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`
  };
  // OpenRouter 推荐填的元数据，DeepSeek 直连不需要
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = location.origin;
    headers['X-Title'] = 'Huangquan';
  }
  const endpoint = provider === 'openrouter' ? OPENROUTER_ENDPOINT : DEEPSEEK_ENDPOINT;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: opts.signal
  });

  if (!res.ok || !res.body) {
    let detail = '';
    try { detail = await res.text(); } catch { /* ignore */ }
    throw new Error(`${provider} ${res.status}: ${detail.slice(0, 300)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // SSE：以 \n\n 切分事件，每个事件由 1+ 行 `data: ...` 组成
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const evt of events) {
      for (const line of evt.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          const token = parsed.choices?.[0]?.delta?.content ?? '';
          if (token) {
            full += token;
            opts.onToken?.(token);
          }
        } catch { /* 心跳/不规范行直接忽略 */ }
      }
    }
  }
  return full;
}

// ── 本地 Ollama（NDJSON 流式）─────────────────────────────────────────
async function chatOllama(messages: ChatMessage[], opts: ChatOptions): Promise<string> {
  const s = useSettingsStore.getState();
  const body = {
    model: opts.model ?? s.selectedModel,
    messages,
    stream: true,
    think: false,
    options: {
      temperature: opts.temperature ?? 0.7,
      top_p: opts.top_p ?? 0.9,
      repeat_penalty: opts.repeat_penalty ?? 1.18,
      num_predict: opts.num_predict ?? 180,
      stop: opts.stop
    }
  };

  const res = await fetch(OLLAMA_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: opts.signal
  });

  if (!res.ok || !res.body) {
    let detail = '';
    try { detail = await res.text(); } catch { /* ignore */ }
    throw new Error(`Ollama error: ${res.status} ${res.statusText} ${detail.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line);
        const token = parsed.message?.content ?? '';
        if (token) {
          full += token;
          opts.onToken?.(token);
        }
      } catch { /* ignore malformed chunk */ }
    }
  }
  return full;
}
