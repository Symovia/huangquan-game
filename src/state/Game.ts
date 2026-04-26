import { create } from 'zustand';
import { type LocationId, STARTING_LOCATION } from '@/world/locations';
import type { ItemId } from '@/world/items';

const LS_KEY = 'huangquan.game';

export interface GameState {
  currentLocation: LocationId;
  inventory: ItemId[];
  flags: Record<string, boolean | string | number>;
  observed: Partial<Record<LocationId, number>>; // 每个地点观察次数
  visited: Partial<Record<LocationId, true>>;    // 是否进入过
  activeNpcId: string | null;                    // 当前正在对话的 npcId（null = LocationView）
  knownEntities: Record<string, true>;            // 玩家已得知姓名/称号的 entity id
}

interface GameStore extends GameState {
  go: (loc: LocationId) => void;
  observe: () => void;
  setFlag: (k: string, v: boolean | string | number) => void;
  pickUp: (id: ItemId) => void;
  drop: (id: ItemId) => void;
  hasItem: (id: ItemId) => boolean;
  enterDialogue: (npcId: string) => void;
  leaveDialogue: () => void;
  markKnown: (entityId: string) => void;
  reset: () => void;
}

const INITIAL: GameState = {
  currentLocation: STARTING_LOCATION,
  inventory: [],
  flags: {},
  observed: {},
  visited: { [STARTING_LOCATION]: true } as any,
  activeNpcId: null,
  knownEntities: {}
};

function load(): GameState {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return { ...INITIAL, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return INITIAL;
}
function save(s: GameState) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export const useGameStore = create<GameStore>((set, get) => ({
  ...load(),
  go: (loc) => set(s => {
    const next = { ...s, currentLocation: loc, visited: { ...s.visited, [loc]: true as const }, activeNpcId: null };
    save(next);
    return next;
  }),
  observe: () => set(s => {
    const cur = s.currentLocation;
    const count = (s.observed[cur] ?? 0) + 1;
    const observed = { ...s.observed, [cur]: count };
    const flags = { ...s.flags };
    // 主路第一次观察 → 听说古槐
    if (cur === 'main_road' && count >= 1) flags.heard_about_tree = true;
    // 古槐二次观察 → 妻子可见（entities.ts 直接读 observed，flag 仅作 fallback/调试）
    if (cur === 'ancient_tree' && count >= 2) flags.linwantang_revealed = true;
    const next = { ...s, observed, flags };
    save(next); return next;
  }),
  setFlag: (k, v) => set(s => { const next = { ...s, flags: { ...s.flags, [k]: v } }; save(next); return next; }),
  pickUp: (id) => set(s => {
    if (s.inventory.includes(id)) return s;
    const next = { ...s, inventory: [...s.inventory, id] }; save(next); return next;
  }),
  drop: (id) => set(s => {
    const next = { ...s, inventory: s.inventory.filter(x => x !== id) }; save(next); return next;
  }),
  hasItem: (id) => get().inventory.includes(id),
  enterDialogue: (npcId) => set(s => { const next = { ...s, activeNpcId: npcId }; save(next); return next; }),
  leaveDialogue: () => set(s => { const next = { ...s, activeNpcId: null }; save(next); return next; }),
  markKnown: (entityId) => set(s => {
    if (s.knownEntities[entityId]) return s;
    const next = { ...s, knownEntities: { ...s.knownEntities, [entityId]: true as const } };
    save(next); return next;
  }),
  reset: () => { save(INITIAL); set(INITIAL); }
}));
