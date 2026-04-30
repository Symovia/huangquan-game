import { create } from 'zustand';
import type { Locale } from '@/i18n/strings';

const LS_KEY = 'huangquan.settings';
const DEFAULT_LOCALE: Locale = 'zh';

export type ProviderId = 'openrouter' | 'deepseek' | 'ollama';

const DEFAULT_PROVIDER: ProviderId = 'openrouter';
const DEFAULT_MODELS: Record<ProviderId, string> = {
  openrouter: 'deepseek/deepseek-chat',
  deepseek:   'deepseek-chat',
  ollama:     'qwen2.5:7b-instruct-q4_K_M'
};

// API key 默认从 .env 读，源码不留明文；没有 .env 时为空，让用户在 AuthorPanel 粘贴
const DEFAULT_KEYS: Record<ProviderId, string> = {
  openrouter: (import.meta as any).env?.VITE_OPENROUTER_KEY ?? '',
  deepseek:   (import.meta as any).env?.VITE_DEEPSEEK_KEY ?? '',
  ollama:     ''
};

interface Persisted {
  selectedModel: string;
  locale: Locale;
  provider: ProviderId;
  // 每个 provider 独立的 key，互不干扰
  apiKeys: Record<ProviderId, string>;
  npcRenames: Record<string, string>;
}

interface Settings extends Persisted {
  setModel: (m: string) => void;
  setLocale: (l: Locale) => void;
  setProvider: (p: ProviderId) => void;
  setApiKey: (provider: ProviderId, k: string) => void;
  renameNpc: (entityId: string, newName: string) => void;
}

function isProvider(x: any): x is ProviderId {
  return x === 'openrouter' || x === 'deepseek' || x === 'ollama';
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const provider: ProviderId = isProvider(p.provider) ? p.provider : DEFAULT_PROVIDER;
      // 兼容旧 schema：以前是单字符串 apiKey；如果检测到，归到 openrouter
      const legacyKey: string | undefined = typeof p.apiKey === 'string' ? p.apiKey : undefined;
      const stored: Partial<Record<ProviderId, string>> = (p.apiKeys && typeof p.apiKeys === 'object') ? p.apiKeys : {};
      const apiKeys: Record<ProviderId, string> = {
        openrouter: stored.openrouter ?? legacyKey ?? DEFAULT_KEYS.openrouter,
        deepseek:   stored.deepseek   ?? DEFAULT_KEYS.deepseek,
        ollama:     stored.ollama     ?? ''
      };
      return {
        selectedModel: p.selectedModel ?? DEFAULT_MODELS[provider],
        locale: p.locale === 'en' ? 'en' : DEFAULT_LOCALE,
        provider,
        apiKeys,
        npcRenames: (p.npcRenames && typeof p.npcRenames === 'object') ? p.npcRenames : {}
      };
    }
  } catch { /* ignore */ }
  return {
    selectedModel: DEFAULT_MODELS[DEFAULT_PROVIDER],
    locale: DEFAULT_LOCALE,
    provider: DEFAULT_PROVIDER,
    apiKeys: { ...DEFAULT_KEYS },
    npcRenames: {}
  };
}

function save(state: Persisted) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

function snapshot(s: Settings): Persisted {
  return {
    selectedModel: s.selectedModel,
    locale: s.locale,
    provider: s.provider,
    apiKeys: s.apiKeys,
    npcRenames: s.npcRenames
  };
}

export const useSettingsStore = create<Settings>((set, get) => ({
  ...load(),
  setModel: (m) => { set({ selectedModel: m }); save(snapshot(get())); },
  setLocale: (l) => { set({ locale: l }); save(snapshot(get())); },
  setProvider: (p) => { set({ provider: p, selectedModel: DEFAULT_MODELS[p] }); save(snapshot(get())); },
  setApiKey: (provider, k) => {
    const next = { ...get().apiKeys, [provider]: k };
    set({ apiKeys: next });
    save(snapshot(get()));
  },
  renameNpc: (entityId, newName) => {
    const trimmed = newName.trim();
    const cur = { ...get().npcRenames };
    if (trimmed) cur[entityId] = trimmed;
    else delete cur[entityId];
    set({ npcRenames: cur });
    save(snapshot(get()));
    // 异步把 base/rules 里的旧名字也物理替换成新名字（写到 localStorage override）。
    // 用动态 import 避免和 entities.ts / DialogueEngine 的循环依赖。
    import('@/llm/RenameOps').then(m => {
      m.applyRenameToBackend(entityId, trimmed).catch(err => {
        console.warn('[rename] backend rewrite failed:', err);
      });
    }).catch(() => { /* 模块缺失就只走 UI 层 */ });
  }
}));

export function t() {
  return useSettingsStore.getState().locale;
}
