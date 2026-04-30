import React, { useEffect, useRef, useState } from 'react';
import { speak, narrate } from '@/llm/DialogueEngine';
import { useEchoStore } from '@/state/WorldEcho';
import { useSettingsStore } from '@/state/Settings';
import { useGameStore } from '@/state/Game';
import { entityById, displayName, entityHint, GENERIC_NAME_QUESTIONS } from '@/world/entities';
import { STRINGS } from '@/i18n/strings';

interface Line { role: 'user' | 'npc' | 'action' | 'narration'; text: string; streaming?: boolean; }

// 玩家明确想"离开/走开"的关键字 —— 这种动作直接退出对话，交给 onAction 路由场景。
const LEAVE_HINTS = /(离开|走开|转身|出去|退后|走人|不想说了|不聊了|告辞|告别)/;

export const DialogueScene: React.FC<{ entityId: string; onAction?: (text: string) => void }> = ({ entityId, onAction }) => {
  const entity = entityById(entityId);
  const known = useGameStore(s => s.knownEntities);
  const markKnown = useGameStore(s => s.markKnown);
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState('');
  const [actionInput, setActionInput] = useState('');
  const [busy, setBusy] = useState(false);
  const streamingRef = useRef('');
  const logRef = useRef<HTMLDivElement>(null);
  const persistEcho = useEchoStore(s => s.persist);
  const addCarving = useEchoStore(s => s.addCarving);
  const S = STRINGS[useSettingsStore(s => s.locale)];

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [lines]);

  // 自动开场：玩家走近，NPC 先吭一声/一个动作
  const greetedRef = useRef(false);
  useEffect(() => {
    if (greetedRef.current) return;
    if (!entity || !entity.npcId) return;
    greetedRef.current = true;
    (async () => {
      setBusy(true);
      setLines([{ role: 'npc', text: '', streaming: true }]);
      streamingRef.current = '';
      try {
        const reply = await speak(entity.npcId!, '（玩家走近，没开口，只是站在那儿看着你。请用一个动作或一句很短的招呼回应，不要超过一句。）', {
          onToken: (t) => {
            streamingRef.current += t;
            setLines(ls => {
              const copy = [...ls];
              copy[copy.length - 1] = { role: 'npc', text: streamingRef.current, streaming: true };
              return copy;
            });
          }
        });
        setLines([{ role: 'npc', text: reply }]);
      } catch {
        setLines([]);
      } finally {
        setBusy(false);
      }
    })();
  }, [entity?.npcId]);

  if (!entity || !entity.npcId) {
    return <div className="dialogue-empty">（没有可对话的对象。）</div>;
  }
  const npcId = entity.npcId;
  const speakerName = displayName(entity, known);

  const checkNameReveal = (text: string) => {
    if (known[entityId]) return;
    const triggers = entity.nameTriggers ?? [];
    if (triggers.some(re => re.test(text)) || GENERIC_NAME_QUESTIONS.test(text)) {
      markKnown(entityId);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    checkNameReveal(text);
    setLines(ls => [...ls, { role: 'user', text }, { role: 'npc', text: '', streaming: true }]);
    streamingRef.current = '';
    try {
      const reply = await speak(npcId, text, {
        onToken: (t) => {
          streamingRef.current += t;
          setLines(ls => {
            const copy = [...ls];
            copy[copy.length - 1] = { role: 'npc', text: streamingRef.current, streaming: true };
            return copy;
          });
        }
      });
      setLines(ls => {
        const copy = [...ls];
        copy[copy.length - 1] = { role: 'npc', text: reply };
        return copy;
      });
      if (text.length >= 4 && text.length <= 30) {
        addCarving(text);
        await persistEcho();
      }
    } catch (e) {
      setLines(ls => {
        const copy = [...ls];
        copy[copy.length - 1] = { role: 'npc', text: S.silentError((e as Error).message) };
        return copy;
      });
    } finally {
      setBusy(false);
    }
  };

  const sendAction = async () => {
    const text = actionInput.trim();
    if (!text || busy) return;
    setActionInput('');

    // 玩家想离开 → 直接交给 LocationView 处理，跳出对话。
    if (LEAVE_HINTS.test(text)) {
      setLines(ls => [...ls, { role: 'action', text: `（${text}）` }]);
      if (onAction) onAction(text);
      return;
    }

    // 其余动作 → 留在对话内：先记一行动作，再让 LLM 以"旁白 + 对方反应"的口吻回应。
    setBusy(true);
    setLines(ls => [
      ...ls,
      { role: 'action', text: `（${text}）` },
      { role: 'narration', text: '', streaming: true }
    ]);
    streamingRef.current = '';
    const sceneHint = `玩家正与"${speakerName}"对峙：${entityHint(entity)}`;
    try {
      const reply = await narrate(sceneHint, text, {
        onToken: (t) => {
          streamingRef.current += t;
          setLines(ls => {
            const copy = [...ls];
            copy[copy.length - 1] = { role: 'narration', text: streamingRef.current, streaming: true };
            return copy;
          });
        }
      });
      setLines(ls => {
        const copy = [...ls];
        copy[copy.length - 1] = { role: 'narration', text: reply };
        return copy;
      });
    } catch (e) {
      setLines(ls => {
        const copy = [...ls];
        copy[copy.length - 1] = { role: 'narration', text: '（动作落在灰雾里，没有回应。）' };
        return copy;
      });
    } finally {
      setBusy(false);
    }
  };

  // re-read display name after potential markKnown (zustand subscription will rerender)
  const liveSpeakerName = displayName(entity, useGameStore.getState().knownEntities);

  return (
    <>
        <div className="dialogue-log" ref={logRef}>
          {lines.map((l, i) => (
            <div key={i} className={`line line-${l.role} ${l.streaming ? 'streaming' : ''}`}>
              {l.role === 'action'
                ? <span className="action-tag">动作</span>
                : l.role === 'narration'
                  ? <span className="narration-tag">旁白</span>
                  : <span className="speaker">{l.role === 'user' ? S.playerName : speakerName}</span>}
              {l.text}
            </div>
          ))}
        </div>
        <div className="input-row">
          <span className="input-tag input-tag-talk">说</span>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            disabled={busy}
            placeholder={busy ? S.inputBusy : '对她说点什么……'}
            className="input-field"
          />
          <button onClick={send} disabled={busy} className="send-btn">{S.send}</button>
        </div>
        <div className="input-row">
          <span className="input-tag input-tag-act">做</span>
          <input
            value={actionInput}
            onChange={e => setActionInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAction(); } }}
            disabled={busy}
            placeholder='动作：看看树根 / 拿起石子 / 走开 ……'
            className="input-field"
          />
          <button onClick={sendAction} disabled={busy} className="send-btn">行动</button>
        </div>
    </>
  );
};
