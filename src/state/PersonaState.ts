import { create } from 'zustand';
import type { ChatMessage } from '@/llm/OllamaClient';

export interface PersonaState {
  flags: Record<string, string | boolean | number>;
  history: ChatMessage[];
  // 本轮"实时记忆"——脱离 history 滑动窗口的长效要点。
  // 每条像便利贴一样贴在 NPC 心里，新一轮全部清空。
  memory: string[];
}

interface Store {
  personas: Record<string, PersonaState>;
  init: (npcId: string, initial: PersonaState) => void;
  setFlag: (npcId: string, key: string, value: string | boolean | number) => void;
  pushHistory: (npcId: string, user: string, assistant: string) => void;
  addMemory: (npcId: string, line: string) => void;
  removeMemory: (npcId: string, idx: number) => void;
  clearMemory: (npcId: string) => void;
  resetAll: () => void;
}

const HISTORY_LIMIT = 16;
const MEMORY_LIMIT = 14;

export const INITIAL_PERSONAS: Record<string, PersonaState> = {
  linwantang: {
    flags: { 已现身: false, 已透露契约: false, 情绪: '克制+愧疚', 树下时间: '很久' },
    history: [], memory: []
  },
  wuchang: {
    flags: { 已开口: false, 袍色: '灰', 已提芮汐: false },
    history: [], memory: []
  },
  smuggler: {
    flags: { 已介绍交易: false, 已讲发簪: false, 收到发簪: false },
    history: [], memory: []
  },
  laozhang: { flags: { 已认出沈工: false }, history: [], memory: [] },
  maihuapo: { flags: { 已递花: false }, history: [], memory: [] },
  xiaoyuan: { flags: { 已交朋友: false }, history: [], memory: [] }
};

// 兼容旧 store 数据：补全缺失字段
function ensure(p?: Partial<PersonaState>): PersonaState {
  return { flags: p?.flags ?? {}, history: p?.history ?? [], memory: p?.memory ?? [] };
}

export const usePersonaStore = create<Store>((set) => ({
  personas: structuredClone(INITIAL_PERSONAS),
  init: (npcId, initial) => set((s) => ({
    personas: { ...s.personas, [npcId]: ensure(initial) }
  })),
  setFlag: (npcId, key, value) => set((s) => {
    const cur = ensure(s.personas[npcId]);
    return { personas: { ...s.personas, [npcId]: { ...cur, flags: { ...cur.flags, [key]: value } } } };
  }),
  pushHistory: (npcId, user, assistant) => set((s) => {
    const cur = ensure(s.personas[npcId]);
    const next = [...cur.history, { role: 'user' as const, content: user }, { role: 'assistant' as const, content: assistant }];
    return { personas: { ...s.personas, [npcId]: { ...cur, history: next.slice(-HISTORY_LIMIT) } } };
  }),
  addMemory: (npcId, line) => set((s) => {
    const cur = ensure(s.personas[npcId]);
    const trimmed = line.trim();
    if (!trimmed) return s;
    // 去重：同样一条不重复贴
    if (cur.memory.includes(trimmed)) return s;
    const next = [...cur.memory, trimmed].slice(-MEMORY_LIMIT);
    return { personas: { ...s.personas, [npcId]: { ...cur, memory: next } } };
  }),
  removeMemory: (npcId, idx) => set((s) => {
    const cur = ensure(s.personas[npcId]);
    const next = cur.memory.filter((_, i) => i !== idx);
    return { personas: { ...s.personas, [npcId]: { ...cur, memory: next } } };
  }),
  clearMemory: (npcId) => set((s) => {
    const cur = ensure(s.personas[npcId]);
    return { personas: { ...s.personas, [npcId]: { ...cur, memory: [] } } };
  }),
  resetAll: () => set({ personas: structuredClone(INITIAL_PERSONAS) })
}));
