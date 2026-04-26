import { create } from 'zustand';
import type { Locale } from '@/i18n/strings';

const LS_KEY = 'huangquan.settings';
const DEFAULT_LOCALE: Locale = 'zh';

// 默认走 OpenRouter + DeepSeek V3。本地 Ollama 作为兜底。
// OpenRouter 的 deepseek slug 会自动路由到最新可用的 chat 版本。
const DEFAULT_PROVIDER: ProviderId = 'openrouter';
const DEFAULT_MODELS: Record<ProviderId, string> = {
  openrouter: 'deepseek/deepseek-chat',
  ollama: 'qwen2.5:7b-instruct-q4_K_M'
};
// OpenRouter key 从 .env (VITE_OPENROUTER_KEY) 读，源码里不留明文。
// 没有 .env 时为空字符串——用户首次启动后在 AuthorPanel 手动粘贴，写入 localStorage。
const DEFAULT_OPENROUTER_KEY: string = (import.meta as any).env?.VITE_OPENROUTER_KEY ?? '';

export type ProviderId = 'openrouter' | 'ollama';

interface Persisted {
  selectedModel: string;
  locale: Locale;
  provider: ProviderId;
  apiKey: string;
  // 作者级别的"NPC 改名"——key 是 entity.id（如 'laozhang'），value 是新的真名显示。
  // 留空字符串 / 不存在 → 用 entities.ts 里的默认 name。
  // 改名是跨轮持久的（不被新一轮重置）。
  npcRenames: Record<string, string>;
}

interface Settings extends Persisted {
  setModel: (m: string) => void;
  setLocale: (l: Locale) => void;
  setProvider: (p: ProviderId) => void;
  setApiKey: (k: string) => void;
  renameNpc: (entityId: string, newName: string) => void;
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const provider: ProviderId = p.provider === 'ollama' ? 'ollama' : 'openrouter';
      return {
        selectedModel: p.selectedModel ?? DEFAULT_MODELS[provider],
        locale: p.locale === 'en' ? 'en' : DEFAULT_LOCALE,
        provider,
        apiKey: p.apiKey ?? (provider === 'openrouter' ? DEFAULT_OPENROUTER_KEY : ''),
        npcRenames: (p.npcRenames && typeof p.npcRenames === 'object') ? p.npcRenames : {}
      };
    }
  } catch { /* ignore */ }
  return {
    selectedModel: DEFAULT_MODELS[DEFAULT_PROVIDER],
    locale: DEFAULT_LOCALE,
    provider: DEFAULT_PROVIDER,
    apiKey: DEFAULT_OPENROUTER_KEY,
    npcRenames: {}
  };
}

function save(state: Persisted) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

function snapshot(s: Settings): Persisted {
  return {
    selectedModel: s.selectedModel, locale: s.locale, provider: s.provider,
    apiKey: s.apiKey, npcRenames: s.npcRenames
  };
}

export const useSettingsStore = create<Settings>((set, get) => ({
  ...load(),
  setModel: (m) => { set({ selectedModel: m }); save(snapshot(get())); },
  setLocale: (l) => { set({ locale: l }); save(snapshot(get())); },
  setProvider: (p) => { set({ provider: p, selectedModel: DEFAULT_MODELS[p] }); save(snapshot(get())); },
  setApiKey: (k) => { set({ apiKey: k }); save(snapshot(get())); },
  renameNpc: (entityId, newName) => {
    const trimmed = newName.trim();
    const cur = { ...get().npcRenames };
    if (trimmed) cur[entityId] = trimmed;
    else delete cur[entityId];   // 空 = 恢复默认
    set({ npcRenames: cur });
    save(snapshot(get()));
  }
}));

export function t() {
  return useSettingsStore.getState().locale;
}
