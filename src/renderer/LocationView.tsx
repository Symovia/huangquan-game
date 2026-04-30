import React, { useEffect, useRef, useState } from 'react';
import { LOCATIONS, type LocationId } from '@/world/locations';
import { entitiesAt, displayName, entityHint, GENERIC_NAME_QUESTIONS, type EntityDef } from '@/world/entities';
import { locationField } from '@/state/Overrides';
import { ITEMS } from '@/world/items';
import { useGameStore } from '@/state/Game';
import { DialogueScene } from './DialogueScene';
import { SceneBackground } from './SceneBackground';
import { parseIntent, type IntentResult } from '@/llm/IntentParser';
import { useEchoStore } from '@/state/WorldEcho';
import { useSettingsStore } from '@/state/Settings';

interface LogEntry { kind: 'scene' | 'player' | 'system'; text: string; }

type ParseResult =
  | { kind: 'go'; to: LocationId }
  | { kind: 'observe' }
  | { kind: 'examine'; entity: EntityDef }
  | { kind: 'talk'; entity: EntityDef }
  | { kind: 'shout'; content: string }
  | { kind: 'unknown'; original: string };

function strip(s: string) { return s.replace(/\s/g, ''); }

function matchEntity(text: string, list: EntityDef[], known: Record<string, true>): EntityDef | undefined {
  const t = strip(text);
  // 优先匹配真名，其次匹配代称，再次匹配代称中的关键词（"老人"/"婆婆"/"女孩"/"瘦小"/"袍"/"呼吸"/"石缸"）
  for (const e of list) {
    if (t.includes(strip(e.name))) return e;
  }
  for (const e of list) {
    if (t.includes(strip(e.unknownName))) return e;
  }
  // 反向：玩家输入"老人"/"婆婆"/"女孩"等关键词，落在代称内部
  for (const e of list) {
    if (t && strip(e.unknownName).includes(t)) return e;
  }
  // 再 fallback：代称里的 hint 也试一下
  for (const e of list) {
    if (t && strip(e.hint).includes(t)) return e;
  }
  // 最后兜底：把 name+unknownName+hint 拆成 2 字滑窗，只要任何一个 2 字片段出现在输入里就算命中
  for (const e of list) {
    const pool = strip(e.name) + strip(e.unknownName) + strip(e.hint);
    for (let i = 0; i + 2 <= pool.length; i++) {
      const tok = pool.slice(i, i + 2);
      if (/[\u4e00-\u9fa5]{2}/.test(tok) && t.includes(tok)) return e;
    }
  }
  return undefined;
}

function parse(input: string, here: EntityDef[], exits: { to: LocationId; label: string }[], known: Record<string, true>): ParseResult {
  const t = input.trim();
  if (!t) return { kind: 'unknown', original: t };

  if (/^(去|走|前往|往|回|退)/.test(t)) {
    const rest = t.replace(/^(去|走|前往|往|回到?|退回?到?)\s*[→\-—]?\s*/, '');
    const exit = exits.find(ex => {
      const dest = LOCATIONS[ex.to];
      return rest && (
        dest.title.includes(rest) || rest.includes(dest.title) ||
        dest.zone.includes(rest) || rest.includes(dest.zone) ||
        ex.label.includes(rest) || rest.includes(ex.label)
      );
    });
    if (exit) return { kind: 'go', to: exit.to };
    return { kind: 'unknown', original: t };
  }

  if (/^(观察|看看|环视|打量|四下打量)\s*(四周|周围|这里|环境)?\s*$/.test(t) || /^看\s*$/.test(t)) {
    return { kind: 'observe' };
  }

  if (/^(看|查看|端详|瞧|打量)/.test(t)) {
    const rest = t.replace(/^(看|查看|端详|瞧|打量)\s*/, '');
    if (!rest || /^(四周|周围|这里|环境)/.test(rest)) return { kind: 'observe' };
    const ent = matchEntity(rest, here, known);
    if (ent) return { kind: 'examine', entity: ent };
    return { kind: 'unknown', original: t };
  }

  const talkMatch = t.match(/^(搭话|找|对|和|跟|向)\s*(.+?)(说话|说说|聊|聊聊|说|搭话)?$/);
  if (talkMatch) {
    const target = talkMatch[2].trim();
    const ent = matchEntity(target, here.filter(e => e.kind === 'npc'), known);
    if (ent) return { kind: 'talk', entity: ent };
    return { kind: 'unknown', original: t };
  }

  if (/^(喊|呼喊|大声|叫)/.test(t)) {
    const content = t.replace(/^(喊|呼喊|大声|叫)\s*[:：]?\s*/, '').replace(/^["「『]/, '').replace(/["」』]$/, '');
    return { kind: 'shout', content };
  }

  return { kind: 'unknown', original: t };
}

export const LocationView: React.FC = () => {
  const cur = useGameStore(s => s.currentLocation);
  const flags = useGameStore(s => s.flags);
  const observedCount = useGameStore(s => s.observed[s.currentLocation] ?? 0);
  const inventory = useGameStore(s => s.inventory);
  const activeNpcId = useGameStore(s => s.activeNpcId);
  const known = useGameStore(s => s.knownEntities);
  const go = useGameStore(s => s.go);
  const observe = useGameStore(s => s.observe);
  const setFlag = useGameStore(s => s.setFlag);
  const enterDialogue = useGameStore(s => s.enterDialogue);
  const leaveDialogue = useGameStore(s => s.leaveDialogue);

  const state = useGameStore.getState();
  const loc = LOCATIONS[cur];
  const here = entitiesAt(cur, state);
  const visibleExits = loc.exits.filter(ex => !ex.hiddenUntilFlag || flags[ex.hiddenUntilFlag]);

  const runCount = useEchoStore(s => s.data.run_count);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [input, setInput] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const lastLocRef = useRef<LocationId | null>(null);
  const lastRunRef = useRef<number>(runCount);

  // 新一轮：把所有对话/旁白历史一并清掉，但保留当前场景的开场描述。
  useEffect(() => {
    if (lastRunRef.current === runCount) return;
    lastRunRef.current = runCount;
    lastLocRef.current = cur;
    setInput('');
    setLog([
      { kind: 'system', text: `—— ${locationField(loc.id, 'title', loc.title)} ——` },
      { kind: 'scene', text: locationField(loc.id, 'ambient', loc.ambient) }
    ]);
  }, [runCount]);

  useEffect(() => {
    if (lastLocRef.current === cur) return;
    lastLocRef.current = cur;
    setLog(l => [
      ...l,
      { kind: 'system', text: `—— ${locationField(loc.id, 'title', loc.title)} ——` },
      { kind: 'scene', text: locationField(loc.id, 'ambient', loc.ambient) }
    ]);
  }, [cur]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [log, activeNpcId]);

  const append = (entry: LogEntry) => setLog(l => [...l, entry]);

  const [thinking, setThinking] = useState(false);

  const submit = async () => {
    const text = input.trim();
    if (!text || thinking) return;
    setInput('');
    append({ kind: 'player', text: `> ${text}` });
    setThinking(true);
    let intent: IntentResult;
    try {
      intent = await parseIntent(text, { here, exits: visibleExits });
    } catch (err) {
      console.warn('[parseIntent] failed, falling back to regex:', err);
      const r = parse(text, here, visibleExits, known);
      // 形状归一化：旧 parse() 返回 entity:EntityDef，新 handle 需要 entityId:string
      if (r.kind === 'examine') intent = { kind: 'examine', entityId: r.entity.id };
      else if (r.kind === 'talk') intent = { kind: 'talk', entityId: r.entity.id };
      else if (r.kind === 'go') intent = { kind: 'go', to: r.to };
      else if (r.kind === 'observe') intent = { kind: 'observe' };
      else if (r.kind === 'shout') intent = { kind: 'shout', content: r.content };
      else intent = { kind: 'unknown' };
    }
    setThinking(false);
    console.log('[intent]', text, '→', intent);
    handle(intent, text);
  };

  const handle = (r: IntentResult, original: string) => {
    switch (r.kind) {
      case 'go': go(r.to); return;
      case 'observe': {
        // 环顾四周 = 把这个场景里所有能看见的细节一次性铺给玩家：
        //   1) loc.observe[] 全部条目（无论之前看过几条，都列出，用来看全貌）
        //   2) 在场对象（NPC + 物体）的 hint，用一行一条的代称式概览
        const lines: string[] = [];
        const observeLines = locationField(loc.id, 'observe', loc.observe) as string[];
        for (const line of observeLines) lines.push(line);
        if (here.length > 0) {
          lines.push('——你在场的还能瞥见：');
          for (const e of here) {
            const who = displayName(e, known);
            lines.push(`· ${who}：${entityHint(e)}`);
          }
        }
        // 把 observed 计数推到上限，避免后面"再没什么新东西"的重复提示乱套
        const cnt = useGameStore.getState().observed[cur] ?? 0;
        for (let i = cnt; i < observeLines.length; i++) observe();
        append({ kind: 'scene', text: lines.join('\n') });
        return;
      }
      case 'examine': {
        const e = here.find(x => x.id === r.entityId);
        if (!e) { append({ kind: 'scene', text: '（什么也没看见。）' }); return; }
        if (e.kind === 'object' && e.examineText) {
          append({ kind: 'scene', text: e.examineText(useGameStore.getState()) });
        } else {
          append({ kind: 'scene', text: entityHint(e) });
        }
        return;
      }
      case 'talk': {
        const e = here.find(x => x.id === r.entityId);
        if (e?.npcId) enterDialogue(e.npcId);
        return;
      }
      case 'shout': {
        append({ kind: 'scene', text: '（你的声音在灰雾里散开，像被人按下去。）' });
        if (cur === 'ancient_tree' && /林晚棠|晚棠|老婆|妻子|阿棠/.test(r.content)) {
          setFlag('linwantang_revealed', true);
          useGameStore.getState().markKnown('linwantang');
          append({ kind: 'scene', text: '树根的阴影里有极轻的吸气声——她在的。' });
        }
        return;
      }
      case 'unknown':
      default: {
        // 兜底 1：原话能在 here 里反查到一个 NPC（"老人/婆婆/女孩/瘦子"等代称）→ 直接进对话
        const npcs = here.filter(e => e.kind === 'npc');
        const guessed = matchEntity(original, npcs, known);
        if (guessed?.npcId) {
          enterDialogue(guessed.npcId);
          return;
        }
        // 兜底 2：场上只剩一个 NPC，玩家任何话都默认是冲他说的
        if (npcs.length === 1 && npcs[0].npcId) {
          enterDialogue(npcs[0].npcId);
          return;
        }
        append({ kind: 'scene', text: '（你想了想，没找到该往哪儿走、该看什么、该跟谁说。试试"走向那个老人"、"看看四周"、"找婆婆说话"。）' });
        return;
      }
    }
  };

  const activeEntity = activeNpcId ? here.find(e => e.npcId === activeNpcId) : null;

  return (
    <>
      <SceneBackground npcId={activeEntity?.npcId ?? cur} />
      <div className="dialogue-wrap">
        <header className="scene-title">
          <h2 className="scene-title-zh">{locationField(loc.id, 'title', loc.title)}</h2>
          <p className="scene-title-desc">{locationField(loc.id, 'zone', loc.zone)}</p>
        </header>

        {!activeNpcId && (
          <>
            <div className="dialogue-log" ref={logRef}>
              {log.map((e, i) => (
                <div key={i} style={
                  e.kind === 'player' ? lineUser :
                  e.kind === 'system' ? lineSystem : lineScene
                }>{e.text}</div>
              ))}
              {thinking && (
                <div className="loading-dots">
                  <span /><span /><span />
                </div>
              )}
            </div>

            <div className="input-row">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
                placeholder={thinking ? '在想……' : '想做什么？'}
                disabled={thinking}
                className="input-field"
              />
              <button onClick={submit} disabled={thinking} className="send-btn">{thinking ? '…' : '行动'}</button>
            </div>
          </>
        )}

        {activeNpcId && activeEntity && (
          <>
            <div style={leaveBar}>
              <NpcRename entity={activeEntity} known={known} />
              <button className="send-btn" onClick={leaveDialogue}>← 离开 {displayName(activeEntity, known)}</button>
            </div>
            <DialogueScene entityId={activeEntity.id} onAction={(text) => {
            // 玩家在"做"框输入的是动作 —— 不再走 LLM 意图分类，直接 regex 解析。
            // 大多数动作（看/拿/走/观察）会让玩家离开当前对话，所以先收尾对话再执行。
            const r = parse(text, here, visibleExits, known);
            let intent: IntentResult;
            if (r.kind === 'examine') intent = { kind: 'examine', entityId: r.entity.id };
            else if (r.kind === 'talk') intent = { kind: 'talk', entityId: r.entity.id };
            else if (r.kind === 'go') intent = { kind: 'go', to: r.to };
            else if (r.kind === 'observe') intent = { kind: 'observe' };
            else if (r.kind === 'shout') intent = { kind: 'shout', content: r.content };
            else intent = { kind: 'unknown' };
            // 走/看/观察 这种"远离当前对方"的动作，先离开对话；
            // 仍然指向当前 NPC 的 talk/examine 留在对话里也合理，但简化处理：一律先离开。
            if (intent.kind !== 'unknown') {
              leaveDialogue();
              setTimeout(() => handle(intent, text), 0);
            } else {
              append({ kind: 'scene', text: `（"${text}" —— 想做什么没看明白。试试"看看树根"、"拿起石子"、"走开"。）` });
            }
          }} />
          </>
        )}
      </div>

      {!activeNpcId && inventory.length > 0 && (
        <div style={inventoryBar}>
          <span style={{ opacity: 0.5, marginRight: 8 }}>身上：</span>
          {inventory.map(id => (
            <span key={id} title={ITEMS[id].desc} style={invItem}>{ITEMS[id].name}</span>
          ))}
        </div>
      )}
    </>
  );
};

// 内联改名小组件：只在玩家已经知道这个 NPC 时显示。
// 显示一个 ✎ 按钮——点开 → 输入框 → 回车保存到 Settings.npcRenames。
const NpcRename: React.FC<{ entity: EntityDef; known: Record<string, true> }> = ({ entity, known }) => {
  const npcRenames = useSettingsStore(s => s.npcRenames);
  const renameNpc = useSettingsStore(s => s.renameNpc);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  // 未知的 NPC 还显示着代称，改名没意义，直接不渲染按钮
  if (!known[entity.id]) return null;

  const commit = () => {
    renameNpc(entity.id, draft);
    setEditing(false);
  };

  if (editing) {
    return (
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <input
          autoFocus
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            else if (e.key === 'Escape') setEditing(false);
          }}
          onBlur={commit}
          placeholder={entity.name}
          style={{
            background: 'rgba(20,22,26,0.7)', color: '#d8d4c8',
            border: '1px solid rgba(138,133,120,0.35)', padding: '3px 8px',
            fontFamily: 'inherit', fontSize: 13, width: 140
          }}
        />
        <span style={{ fontSize: 11, opacity: 0.45 }}>回车保存 · 留空恢复默认</span>
      </div>
    );
  }
  const cur = npcRenames[entity.id] ?? '';
  return (
    <button
      onClick={() => { setDraft(cur); setEditing(true); }}
      title="给 TA 改个名字"
      style={{
        background: 'transparent', color: '#9aa7a8', border: '1px solid rgba(138,133,120,0.2)',
        padding: '4px 10px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, letterSpacing: 2
      }}
    >✎ 改名</button>
  );
};

const lineScene: React.CSSProperties  = { fontSize: 14, lineHeight: 1.85, opacity: 0.88, margin: '8px 0', color: '#d8d4c8', whiteSpace: 'pre-wrap' };
const lineUser: React.CSSProperties   = { fontSize: 14, lineHeight: 1.85, color: '#9aa39a', margin: '10px 0', fontStyle: 'italic' };
const lineSystem: React.CSSProperties = { fontSize: 12, opacity: 0.4, letterSpacing: 4, textAlign: 'center', margin: '16px 0' };
const presenceBlock: React.CSSProperties = { borderTop: '1px dashed #2a2218', marginTop: 18, paddingTop: 12 };
const presenceLine: React.CSSProperties  = { fontSize: 13, padding: '3px 0' };
const leaveBar: React.CSSProperties = { display: 'flex', justifyContent: 'flex-end', padding: '0 12px 4px', gap: 8, alignItems: 'center' };
const inventoryBar: React.CSSProperties = {
  position: 'absolute', left: 16, bottom: 12, display: 'flex', gap: 6,
  fontSize: 12, color: '#d8d4c8', opacity: 0.85, zIndex: 50
};
const invItem: React.CSSProperties = {
  padding: '2px 8px', background: '#1a1410', border: '1px solid #3a2f22', borderRadius: 2
};
