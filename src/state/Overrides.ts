// 把"以前写死在 entities.ts / locations.ts 里"的所有 LLM 可见文本搬出来
// 让 AuthorPanel 能编辑。读取通过 getter 函数走 override → 默认值的优先级。

import { create } from 'zustand';

const LS_KEY = 'huangquan.overrides';

export interface EntityOverride {
  name?: string;          // 真名（已知后显示）—— 与 npcRenames 重叠，这里取最高优先
  unknownName?: string;   // 代称（未知时显示）
  hint?: string;          // 在场提示，进入旁白器和 observe
}

export interface LocationOverride {
  title?: string;
  zone?: string;
  ambient?: string;
  observe?: string[];     // 整列覆盖
}

interface Persisted {
  entities: Record<string, EntityOverride>;
  locations: Record<string, LocationOverride>;
}

interface Store extends Persisted {
  setEntity: (id: string, patch: EntityOverride) => void;
  resetEntity: (id: string) => void;
  setLocation: (id: string, patch: LocationOverride) => void;
  resetLocation: (id: string) => void;
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        entities: (p.entities && typeof p.entities === 'object') ? p.entities : {},
        locations: (p.locations && typeof p.locations === 'object') ? p.locations : {}
      };
    }
  } catch { /* ignore */ }
  return { entities: {}, locations: {} };
}

function persist(s: Persisted) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export const useOverridesStore = create<Store>((set, get) => ({
  ...load(),
  setEntity: (id, patch) => {
    const cur = { ...get().entities };
    cur[id] = { ...(cur[id] ?? {}), ...patch };
    // 空字符串 / undefined 全去掉，避免污染默认值回退
    for (const k of Object.keys(cur[id]) as (keyof EntityOverride)[]) {
      const v = cur[id][k];
      if (v === '' || v === undefined) delete cur[id][k];
    }
    if (Object.keys(cur[id]).length === 0) delete cur[id];
    set({ entities: cur });
    persist({ entities: cur, locations: get().locations });
  },
  resetEntity: (id) => {
    const cur = { ...get().entities };
    delete cur[id];
    set({ entities: cur });
    persist({ entities: cur, locations: get().locations });
  },
  setLocation: (id, patch) => {
    const cur = { ...get().locations };
    cur[id] = { ...(cur[id] ?? {}), ...patch };
    for (const k of Object.keys(cur[id]) as (keyof LocationOverride)[]) {
      const v = cur[id][k];
      if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) delete cur[id][k];
    }
    if (Object.keys(cur[id]).length === 0) delete cur[id];
    set({ locations: cur });
    persist({ entities: get().entities, locations: cur });
  },
  resetLocation: (id) => {
    const cur = { ...get().locations };
    delete cur[id];
    set({ locations: cur });
    persist({ entities: get().entities, locations: cur });
  }
}));

// 读时合并：默认值（来自 entities.ts/locations.ts）+ override
export function entityFieldOf<T extends keyof EntityOverride>(
  id: string, field: T, defaultVal: string
): string {
  const ov = useOverridesStore.getState().entities[id];
  const v = ov?.[field];
  return (typeof v === 'string' && v.trim()) ? v : defaultVal;
}

export function locationField<T extends keyof LocationOverride>(
  id: string, field: T, defaultVal: any
): any {
  const ov = useOverridesStore.getState().locations[id];
  const v = ov?.[field];
  if (Array.isArray(v) && v.length > 0) return v;
  if (typeof v === 'string' && v.trim()) return v;
  return defaultVal;
}
