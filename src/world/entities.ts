import type { LocationId } from './locations';
import type { GameState } from '@/state/Game';
import { useSettingsStore } from '@/state/Settings';
import { entityFieldOf } from '@/state/Overrides';

export type EntityKind = 'npc' | 'object';

export interface EntityDef {
  id: string;
  kind: EntityKind;
  name: string;             // 已知后显示的真名/称号
  unknownName: string;      // 未知时显示的描述化代称
  location: LocationId;
  hint: string;             // 在场提示，如 "远远跟着你"
  npcId?: string;           // kind = npc 时对应 personas/<npcId>
  visible?: (s: GameState) => boolean;
  examineText?: (s: GameState) => string;
  // 玩家在对话中提到这些词 → 视为得知姓名/称号
  nameTriggers?: RegExp[];
}

// 通用：玩家泛问名字 → 也认作"得知"
export const GENERIC_NAME_QUESTIONS = /你叫(什么|啥|谁)|你是谁|怎么称呼|尊姓|贵姓|名字是|怎么叫你/;

export const ENTITIES: EntityDef[] = [
  {
    id: 'laozhang', kind: 'npc',
    name: '老 张', unknownName: '树下半蹲的老人',
    location: 'main_road',
    hint: '远远跟着你，藏蓝劳保服磨得发白，嘴里像在念什么。',
    npcId: 'laozhang',
    nameTriggers: [/老张|姓张|张师傅|张叔/]
  },
  {
    id: 'maihuapo', kind: 'npc',
    name: '卖花婆', unknownName: '青石上的老婆婆',
    location: 'main_road',
    hint: '面前一排灰白纸花摆得整齐，朝你抬了抬手。',
    npcId: 'maihuapo',
    nameTriggers: [/卖花婆|花婆|阿婆|婆婆/]
  },
  {
    id: 'xiaoyuan', kind: 'npc',
    name: '小 圆', unknownName: '台阶上画字的女孩',
    location: 'main_road',
    hint: '蹲在台阶上用树枝画"正"字，画几笔就忘了画到第几个。',
    npcId: 'xiaoyuan',
    nameTriggers: [/小圆|你叫小|圆儿/]
  },
  {
    id: 'smuggler', kind: 'npc',
    name: '偷渡客', unknownName: '石头上的瘦小人',
    location: 'smuggler_path',
    hint: '碗在手边，眼神突然亮了亮，水面晃了一下。',
    npcId: 'smuggler',
    nameTriggers: [/陈三更|三更|忘川先生|偷渡客|蛇头/]
  },
  {
    id: 'water_tank', kind: 'object',
    name: '石水缸', unknownName: '一口青灰石缸',
    location: 'water_tank_path',
    hint: '半人高，裂纹覆青苔，缸壁有刻字。',
    examineText: () => '你伸手摸了摸缸壁的刻字：「若你将被溺死在此，你觉得你会看到什么？」\n缸里是几乎不反光的黑水，看一眼，水面就晃。'
  },
  {
    id: 'wuchang', kind: 'npc',
    name: '无 常', unknownName: '灰袍的身影',
    location: 'wilderness',
    hint: '一缕灰袍。远，沉默。袍角偶尔摆动，但你身上没风。',
    npcId: 'wuchang',
    nameTriggers: [/无常|黑白无常|爷台/]
  },
  {
    id: 'linwantang', kind: 'npc',
    name: '林晚棠', unknownName: '树根里的呼吸声',
    location: 'ancient_tree',
    hint: '树根凹陷里——有人在屏住呼吸。',
    npcId: 'linwantang',
    visible: (s) => (s.observed['ancient_tree'] ?? 0) >= 2 || !!s.flags.linwantang_revealed,
    nameTriggers: [/林晚棠|晚棠|老婆|妻子|阿棠/]
  }
];

export function entitiesAt(loc: LocationId, state: GameState): EntityDef[] {
  return ENTITIES.filter(e => e.location === loc && (e.visible ? e.visible(state) : true));
}

// 没有交互过的 NPC 一律以代称（unknownName）出现；只有玩家通过对话/问名等方式
// 触发 markKnown 之后才会显示真实姓名。物体类直接显示。
// 真名优先取作者在 AuthorPanel 改的名字（Settings.npcRenames），否则用默认 name。
export function displayName(e: EntityDef, known: Record<string, true>): string {
  // 真名优先级：renameNpc 改名 > Overrides.entities[id].name > entities.ts 默认 e.name
  const renameOverride = useSettingsStore.getState().npcRenames?.[e.id];
  const overrideName = entityFieldOf(e.id, 'name', '');
  const realName = (renameOverride && renameOverride.trim())
    || (overrideName && overrideName.trim())
    || e.name;
  if (e.kind !== 'npc') return realName;
  // 代称同样支持 override
  const unknownName = entityFieldOf(e.id, 'unknownName', e.unknownName);
  return known[e.id] ? realName : unknownName;
}

// 给 LLM 看的"在场提示" —— 走 override 优先；narrate / observe 都用这个
export function entityHint(e: EntityDef): string {
  return entityFieldOf(e.id, 'hint', e.hint);
}

export function entityById(id: string): EntityDef | undefined {
  return ENTITIES.find(e => e.id === id);
}

export function entityByNpcId(npcId: string): EntityDef | undefined {
  return ENTITIES.find(e => e.npcId === npcId);
}
