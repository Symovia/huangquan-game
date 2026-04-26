import type { PersonaState } from '@/state/PersonaState';
import type { WorldEcho, EchoEntry } from '@/state/WorldEcho';
import type { Locale } from '@/i18n/strings';

import { bridge } from '@/lib/bridge';
import { parsePersonaSections, renderForLLM } from './PersonaSections';

export interface BuiltPrompt {
  system: string;
  usedEchoes: EchoEntry[];
}

const LABELS: Record<Locale, { identity: string; rules: string; state: string; memory: string; empty: string }> = {
  zh: {
    identity: '[身份 — 你自己是谁]',
    rules: '[硬规则]',
    state: '[本轮状态]',
    memory: '[本轮记忆 — 这一轮你已经听过/答应过的关键事，绝不能忘记或自相矛盾]',
    empty: '  - (无)'
  },
  en: {
    identity: '[IDENTITY — who you are]',
    rules: '[HARD RULES]',
    state: '[THIS RUN]',
    memory: '[MEMORY — key things you have already heard or said this run; do not forget or contradict]',
    empty: '  - (none)'
  }
};

const worldCache = new Map<string, string>();

async function loadWorldSlot(slot: 'world' | 'target' | 'echo', locale: Locale): Promise<string> {
  const key = `${locale}:${slot}`;
  if (worldCache.has(key)) return worldCache.get(key)!;
  const v = await bridge.readWorld(slot, locale);
  worldCache.set(key, v ?? '');
  return v ?? '';
}

export function invalidateWorldCache(slot?: 'world' | 'target' | 'echo', locale?: Locale) {
  if (!slot) { worldCache.clear(); return; }
  if (locale) worldCache.delete(`${locale}:${slot}`);
  else { worldCache.delete(`zh:${slot}`); worldCache.delete(`en:${slot}`); }
}

function sampleEchoes(echo: WorldEcho, npcId: string, k = 3): EchoEntry[] {
  const pool: EchoEntry[] = [];
  for (const c of echo.tree_carvings) pool.push({ type: 'carving', text: c.text, turn: c.turn });
  for (const w of echo.unfinished_words) pool.push({ type: 'unfinished', text: w });
  for (const d of echo.dream_fragments) pool.push({ type: 'dream', text: d });
  const gossip = echo.npc_gossip[npcId] ?? [];
  for (const g of gossip) pool.push({ type: 'gossip', text: g });
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(k, shuffled.length));
}

function echoesToXml(entries: EchoEntry[], intro: string): string {
  if (!entries.length) return '';
  const tags = entries.map(e => `  <echo type="${e.type}">${e.text}</echo>`).join('\n');
  return `\n${intro.trim()}\n${tags}\n`;
}

export async function buildSystemPrompt(
  base: string,
  rules: string,
  state: PersonaState,
  echo: WorldEcho,
  npcId: string,
  locale: Locale = 'zh'
): Promise<BuiltPrompt> {
  const [worldBlock, targetBlock, echoIntro] = await Promise.all([
    loadWorldSlot('world', locale),
    loadWorldSlot('target', locale),
    loadWorldSlot('echo', locale)
  ]);
  const L = LABELS[locale];
  const usedEchoes = sampleEchoes(echo, npcId);
  const stateBlock = Object.entries(state.flags)
    .map(([k, v]) => `  - ${k}: ${v}`).join('\n');
  const memoryBlock = (state.memory ?? []).length
    ? (state.memory as string[]).map(m => `  - ${m}`).join('\n')
    : L.empty;
  const system = [
    worldBlock.trim(),
    '',
    targetBlock.trim(),
    '',
    L.identity,
    locale === 'zh' ? renderForLLM(parsePersonaSections(base)) : base.trim(),
    '',
    L.rules,
    rules.trim(),
    '',
    L.state,
    stateBlock || L.empty,
    '',
    L.memory,
    memoryBlock,
    echoesToXml(usedEchoes, echoIntro)
  ].join('\n');
  return { system, usedEchoes };
}
