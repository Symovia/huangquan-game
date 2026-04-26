import { create } from 'zustand';

export type EchoType = 'carving' | 'unfinished' | 'dream' | 'gossip';

export interface EchoEntry {
  type: EchoType;
  text: string;
  turn?: number;
}

export interface WorldEcho {
  tree_carvings: { turn: number; text: string }[];
  unfinished_words: string[];
  dream_fragments: string[];
  npc_gossip: Record<string, string[]>;
  run_count: number;
}

const EMPTY: WorldEcho = {
  tree_carvings: [],
  unfinished_words: [],
  dream_fragments: [],
  npc_gossip: {},
  run_count: 0
};

const LIMIT = 20;

interface Store {
  data: WorldEcho;
  load: () => Promise<void>;
  persist: () => Promise<void>;
  addCarving: (text: string) => void;
  addUnfinished: (text: string) => void;
  addDream: (text: string) => void;
  addGossip: (npcId: string, text: string) => void;
  bumpRun: () => void;
  clear: () => void;
  clearEchoes: () => void;
  setData: (d: WorldEcho) => void;
}

function cap<T>(arr: T[]): T[] {
  return arr.length > LIMIT ? arr.slice(-LIMIT) : arr;
}

import { bridge } from '@/lib/bridge';

export const useEchoStore = create<Store>((set, get) => ({
  data: EMPTY,
  load: async () => {
    try {
      const d = await bridge.readEcho() as Partial<WorldEcho> | null;
      set({ data: { ...EMPTY, ...(d ?? {}) } });
    } catch { set({ data: EMPTY }); }
  },
  persist: async () => { await bridge.writeEcho(get().data); },
  addCarving: (text) => set((s) => ({
    data: { ...s.data, tree_carvings: cap([...s.data.tree_carvings, { turn: s.data.run_count, text }]) }
  })),
  addUnfinished: (text) => set((s) => ({
    data: { ...s.data, unfinished_words: cap([...s.data.unfinished_words, text]) }
  })),
  addDream: (text) => set((s) => ({
    data: { ...s.data, dream_fragments: cap([...s.data.dream_fragments, text]) }
  })),
  addGossip: (npcId, text) => set((s) => {
    const list = cap([...(s.data.npc_gossip[npcId] ?? []), text]);
    return { data: { ...s.data, npc_gossip: { ...s.data.npc_gossip, [npcId]: list } } };
  }),
  bumpRun: () => set((s) => ({ data: { ...s.data, run_count: s.data.run_count + 1 } })),
  clear: () => set({ data: EMPTY }),
  // 清掉所有跨轮回响（刻字/梦境/未尽之言/八卦）但**保留 run_count**，供 UI 计数用
  clearEchoes: () => set((s) => ({
    data: { ...EMPTY, run_count: s.data.run_count }
  })),
  setData: (d) => set({ data: d })
}));
