import { chat } from './OllamaClient';
import { useSettingsStore } from '@/state/Settings';
import type { LocationId } from '@/world/locations';
import type { EntityDef } from '@/world/entities';

export type IntentResult =
  | { kind: 'go'; to: LocationId }
  | { kind: 'observe' }
  | { kind: 'examine'; entityId: string }
  | { kind: 'talk'; entityId: string }
  | { kind: 'shout'; content: string }
  | { kind: 'unknown'; reason?: string };

export interface IntentContext {
  here: EntityDef[];
  exits: { to: LocationId; label: string }[];
}

const SYSTEM = `你是一个文字冒险游戏的"意图识别器"。
玩家用自然中文/英文输入一句话，你必须把它分类为以下动作之一，并以严格 JSON 输出（仅一行，无解释，无 Markdown 代码块）：

可用动作：
1. {"kind":"go","to":"<locationId>"}            —— 前往某个出口
2. {"kind":"observe"}                            —— 观察四周/环视/打量周围
3. {"kind":"examine","entityId":"<id>"}          —— 看/查看/端详场景中某个具体角色或物体
4. {"kind":"talk","entityId":"<id>"}             —— 找某个 NPC 说话/搭话/聊
5. {"kind":"shout","content":"<玩家喊出的内容>"} —— 喊话、呼喊（无明确对象，向空气/远方/某人喊）
6. {"kind":"unknown"}                            —— 都不像，或玩家在闲聊/胡说

规则（按优先级从高到低）：
- 玩家输入只要含"四周/周围/环境/这里/到处/八方/前后左右/这地方"等"无具体目标的环顾"语义，就一律是 observe，**绝不**输出 examine。例子：「四周观察」「环视一下」「打量这里」「看看四周」「我四下里瞧瞧」全是 observe
- examine 只在玩家明确指向**单个具体在场对象**时才用，例如"看那个老人"、"端详石缸"、"瞧瞧她"
- "和某人说话/聊聊/搭话/喊一声 X 的名字"是 talk；"走向/靠近/凑近/上前/迎上/跟过去/叫住"指向某个 NPC 时也是 talk
- 只有"走/前往/去/回到"明确指向某个出口/地点（locationId 或地名/zone）时才是 go
- 纯粹喊出来一句话（不指向在场某人，或对方藏起来时）是 shout
- 玩家允许带形容词、副词、修饰短语、口语化表达，你必须**先剥离修饰语再判断动作**，例如"我小心翼翼地走过去看那个端着杯子的老头"=examine 老张；"偷偷瞄一眼四周"=observe
- 必须严格使用上下文给出的 locationId / entityId，不能编造；玩家用"老人/婆婆/女孩/瘦子/袍影"等代称时，根据 entities 的 unknownName/name 推断
- 输出只能是一行 JSON，不要任何额外文字、不要 Markdown、不要思考过程`;

export async function parseIntent(input: string, ctx: IntentContext): Promise<IntentResult> {
  const text = input.trim();
  if (!text) return { kind: 'unknown' };

  const entityList = ctx.here.map(e => ({
    id: e.id,
    kind: e.kind,
    name: e.name,
    unknownName: e.unknownName
  }));
  const exitList = ctx.exits.map(ex => ({ to: ex.to, label: ex.label }));

  const userMsg = [
    `当前场景在场对象：${JSON.stringify(entityList, null, 0)}`,
    `当前可用出口：${JSON.stringify(exitList, null, 0)}`,
    `玩家输入：${text}`,
    `请输出一行 JSON。`
  ].join('\n');

  const model = useSettingsStore.getState().selectedModel;

  let raw = '';
  try {
    raw = await chat(
      [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: userMsg }
      ],
      { model, temperature: 0.1, top_p: 0.9 }
    );
  } catch (e) {
    return { kind: 'unknown', reason: 'llm_error: ' + (e as Error).message };
  }

  // 抽取第一个 JSON 对象
  const match = raw.match(/\{[\s\S]*?\}/);
  if (!match) return { kind: 'unknown', reason: 'no_json' };

  let obj: any;
  try { obj = JSON.parse(match[0]); }
  catch { return { kind: 'unknown', reason: 'bad_json' }; }

  // 校验
  switch (obj.kind) {
    case 'go': {
      const ok = ctx.exits.some(ex => ex.to === obj.to);
      return ok ? { kind: 'go', to: obj.to } : { kind: 'unknown', reason: 'bad_exit' };
    }
    case 'observe':
      return { kind: 'observe' };
    case 'examine': {
      const ok = ctx.here.some(e => e.id === obj.entityId);
      return ok ? { kind: 'examine', entityId: obj.entityId } : { kind: 'unknown', reason: 'bad_entity' };
    }
    case 'talk': {
      const e = ctx.here.find(x => x.id === obj.entityId);
      if (!e || e.kind !== 'npc') return { kind: 'unknown', reason: 'bad_npc' };
      return { kind: 'talk', entityId: obj.entityId };
    }
    case 'shout':
      return { kind: 'shout', content: String(obj.content ?? text) };
    default:
      return { kind: 'unknown' };
  }
}
