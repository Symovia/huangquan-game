// Web 版 bridge —— 替换原来 Electron preload 暴露的 window.bridge
// 读：fetch 静态资源（public/personas, public/world）
// 写：localStorage（覆盖层）
// 模型：直接 fetch http://127.0.0.1:11434

type Slot = 'world' | 'target' | 'echo';
type PersonaFile = 'base' | 'rules';
type Locale = 'zh' | 'en';

const LS_PREFIX = 'huangquan.override.';
const LS_ECHO = 'huangquan.echo';
const LS_LOG = 'huangquan.log';
const OLLAMA = 'http://127.0.0.1:11434';

async function fetchText(path: string): Promise<string> {
  const res = await fetch(path);
  if (!res.ok) return '';
  return await res.text();
}

function readOverride(key: string): string | null {
  try { return localStorage.getItem(LS_PREFIX + key); } catch { return null; }
}
function writeOverride(key: string, content: string): void {
  try { localStorage.setItem(LS_PREFIX + key, content); } catch { /* ignore */ }
}

async function readPersona(npcId: string, file: PersonaFile, locale: Locale = 'zh'): Promise<string> {
  const key = `persona:${npcId}:${file}:${locale}`;
  const override = readOverride(key);
  if (override !== null) return override;
  // 优先 locale 文件，再 fallback 到无后缀
  const localized = await fetchText(`/personas/${npcId}/${file}.${locale}.txt`);
  if (localized) return localized;
  return await fetchText(`/personas/${npcId}/${file}.txt`);
}

async function writePersona(npcId: string, file: PersonaFile, content: string, locale: Locale = 'zh'): Promise<void> {
  writeOverride(`persona:${npcId}:${file}:${locale}`, content);
  window.dispatchEvent(new CustomEvent('persona:changed', { detail: `${npcId}/${file}` }));
}

async function readWorld(slot: Slot, locale: Locale = 'zh'): Promise<string> {
  const key = `world:${slot}:${locale}`;
  const override = readOverride(key);
  if (override !== null) return override;
  return await fetchText(`/world/${slot}.${locale}.txt`);
}

async function writeWorld(slot: Slot, content: string, locale: Locale = 'zh'): Promise<void> {
  writeOverride(`world:${slot}:${locale}`, content);
  window.dispatchEvent(new CustomEvent('persona:changed', { detail: `world/${slot}` }));
}

async function readEcho(): Promise<unknown> {
  try {
    const raw = localStorage.getItem(LS_ECHO);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function writeEcho(data: unknown): Promise<void> {
  try { localStorage.setItem(LS_ECHO, JSON.stringify(data)); } catch { /* ignore */ }
}

async function appendLog(entry: unknown): Promise<void> {
  try {
    const raw = localStorage.getItem(LS_LOG);
    const arr: unknown[] = raw ? JSON.parse(raw) : [];
    arr.push({ ts: Date.now(), ...((entry as object) ?? {}) });
    if (arr.length > 200) arr.splice(0, arr.length - 200);
    localStorage.setItem(LS_LOG, JSON.stringify(arr));
  } catch { /* ignore */ }
}

async function authorMode(): Promise<boolean> {
  return import.meta.env.DEV;
}

async function listModels(): Promise<Array<{ name: string; size?: number }> | { error: string }> {
  // 动态读 Settings，按 provider 给不同的模型列表
  const { useSettingsStore } = await import('@/state/Settings');
  const provider = useSettingsStore.getState().provider;

  if (provider === 'openrouter') {
    const curated = [
      'deepseek/deepseek-chat',                   // 路由到最新可用版（推荐）
      'deepseek/deepseek-chat-v3.1',
      'deepseek/deepseek-chat-v3-0324',
      'deepseek/deepseek-r1',
      'deepseek/deepseek-r1-0528'
    ];
    return curated.map(name => ({ name }));
  }

  if (provider === 'deepseek') {
    // DeepSeek 官方直连只对外暴露这两个模型 ID
    return [
      { name: 'deepseek-chat' },      // V3 / 通用对话
      { name: 'deepseek-reasoner' }   // R1 / 推理模型
    ];
  }

  try {
    const res = await fetch(`${OLLAMA}/api/tags`);
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const data = await res.json();
    return (data.models ?? []).map((m: any) => ({ name: m.name, size: m.size }));
  } catch (e) {
    return { error: (e as Error).message };
  }
}

function onPersonaChanged(cb: (p: string) => void): void {
  window.addEventListener('persona:changed', (e: any) => cb(e.detail));
}

export const bridge = {
  readPersona, writePersona,
  readWorld, writeWorld,
  readEcho, writeEcho,
  appendLog,
  authorMode,
  listModels,
  onPersonaChanged
};

// 兼容旧代码 `bridge.xxx` 直接全局调用
(globalThis as any).bridge = bridge;
