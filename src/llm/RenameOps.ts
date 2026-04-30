// 改名时：把 NPC 的 base.zh.txt + rules.zh.txt 里的旧名字物理替换成新名字，
// 落进 localStorage override —— 让"后端"（LLM 看到的）真正只有新名字。

import { bridge } from '@/lib/bridge';
import { ENTITIES, type EntityDef } from '@/world/entities';
import { useSettingsStore } from '@/state/Settings';
import { usePersonaStore, INITIAL_PERSONAS } from '@/state/PersonaState';
import { useEchoStore } from '@/state/WorldEcho';
import { invalidatePersonaCache } from './DialogueEngine';

// 给一个名字生成"可能在文本里出现的写法变体"，包括带空格和不带空格的。
// 例如 "老 张" → ["老 张", "老张"]。
function nameVariants(name: string): string[] {
  const compact = name.replace(/\s+/g, '');
  const spaced = name;
  const out = new Set<string>();
  if (compact) out.add(compact);
  if (spaced && spaced !== compact) out.add(spaced);
  return [...out].filter(s => s.length > 0);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 单文件：读 → 替换所有 oldName 变体为 newName → 写回 override。
async function rewriteOne(
  npcId: string, file: 'base' | 'rules', locale: 'zh' | 'en',
  oldNames: string[], newName: string
): Promise<boolean> {
  const text = await bridge.readPersona(npcId, file, locale);
  if (!text) return false;
  let out = text;
  for (const old of oldNames) {
    if (!old || old === newName) continue;
    out = out.replace(new RegExp(escapeRegex(old), 'g'), newName);
  }
  if (out === text) return false;
  await bridge.writePersona(npcId, file, out, locale);
  return true;
}

// 入口：把 entityId 的所有 persona 文本里旧名字替换成新名字。
// 旧名字 = 当前 npcRenames[id] 或 entity.name（看哪个有效），新名字留空时用 entity.name 复原。
export async function applyRenameToBackend(entityId: string, newName: string): Promise<void> {
  const entity: EntityDef | undefined = ENTITIES.find(e => e.id === entityId);
  if (!entity || !entity.npcId) return;

  const settings = useSettingsStore.getState();
  const currentEffective = settings.npcRenames[entityId] || entity.name;
  const trimmedNew = newName.trim();
  // 如果新名字为空，意味着"撤销改名" → 把所有出现过的旧改名变体替换回 entity.name
  const effectiveNew = trimmedNew || entity.name;

  // 收集所有要替换的旧名字变体：当前生效名 + entity.name 本身 + entity.unknownName 不动
  const oldNames: string[] = [];
  for (const v of nameVariants(currentEffective)) oldNames.push(v);
  for (const v of nameVariants(entity.name)) oldNames.push(v);
  // 去重
  const uniqueOldNames = [...new Set(oldNames)].filter(n => n !== effectiveNew);

  // 同时改两个文件，两种语言（如果存在）
  const npcId = entity.npcId;
  for (const locale of ['zh', 'en'] as const) {
    for (const file of ['base', 'rules'] as const) {
      try {
        await rewriteOne(npcId, file, locale, uniqueOldNames, effectiveNew);
      } catch { /* 文件不存在就跳过 */ }
    }
  }
  invalidatePersonaCache(npcId);

  // 清掉这个 NPC 的运行时状态：history（旧名字会在历史里继续传染）、memory、flags、gossip
  const personaStore = usePersonaStore.getState();
  const fresh = INITIAL_PERSONAS[npcId] ?? { flags: {}, history: [], memory: [] };
  personaStore.init(npcId, structuredClone(fresh));

  const echoStore = useEchoStore.getState();
  if (echoStore.data.npc_gossip[npcId]) {
    const next = { ...echoStore.data, npc_gossip: { ...echoStore.data.npc_gossip } };
    delete next.npc_gossip[npcId];
    echoStore.setData(next);
    echoStore.persist().catch(() => { /* ignore */ });
  }
}
