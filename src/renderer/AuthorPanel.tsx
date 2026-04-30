import React, { useEffect, useRef, useState } from 'react';
import { invalidatePersonaCache } from '@/llm/DialogueEngine';
import { invalidateWorldCache } from '@/llm/SystemPromptBuilder';
import { useEchoStore } from '@/state/WorldEcho';
import { usePersonaStore, INITIAL_PERSONAS } from '@/state/PersonaState';
import { useSettingsStore } from '@/state/Settings';
import { STRINGS } from '@/i18n/strings';

import { bridge } from '@/lib/bridge';
import {
  parsePersonaSections, joinPersonaSections,
  SECTION_LABELS_ZH, SECTION_LLM_TAGS, type PersonaSections, type SectionKey
} from '@/llm/PersonaSections';
import { ENTITIES } from '@/world/entities';
import { LOCATIONS } from '@/world/locations';
import { useOverridesStore } from '@/state/Overrides';

const SECTION_ORDER: SectionKey[] = ['portrait', 'proactive', 'reactive', 'examples'];

// 统一 scope：entity 取代了原 npc 和 entity 两种，按 entity.npcId 是否存在区分能否编辑 persona
type Scope =
  | { kind: 'entity'; id: string }
  | { kind: 'world'; slot: 'world' | 'target' | 'echo' }
  | { kind: 'location'; id: string };

export const AuthorPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [scope, setScope] = useState<Scope>({ kind: 'entity', id: 'linwantang' });
  // 当前选中的 entity（如果有），以及它对应的 npcId（如果是 NPC 类型）
  const currentEntity = scope.kind === 'entity' ? ENTITIES.find(e => e.id === scope.id) : undefined;
  const npc = currentEntity?.npcId ?? '';
  const hasPersona = !!npc;
  const [file, setFile] = useState<'base' | 'rules'>('base');
  const [text, setText] = useState('');
  const [sections, setSections] = useState<PersonaSections | null>(null);
  const [activeSection, setActiveSection] = useState<SectionKey>('portrait');
  const [saved, setSaved] = useState(true);
  const echo = useEchoStore(s => s.data);
  const setEchoData = useEchoStore(s => s.setData);
  const persistEcho = useEchoStore(s => s.persist);
  const personas = usePersonaStore(s => s.personas);
  const setFlag = usePersonaStore(s => s.setFlag);
  const addMemory = usePersonaStore(s => s.addMemory);
  const removeMemory = usePersonaStore(s => s.removeMemory);
  const clearMemory = usePersonaStore(s => s.clearMemory);
  const [memDraft, setMemDraft] = useState('');
  const npcRenames = useSettingsStore(s => s.npcRenames);
  const renameNpc = useSettingsStore(s => s.renameNpc);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const selectedModel = useSettingsStore(s => s.selectedModel);
  const setModel = useSettingsStore(s => s.setModel);
  const locale = useSettingsStore(s => s.locale);
  const setLocale = useSettingsStore(s => s.setLocale);
  const provider = useSettingsStore(s => s.provider);
  const setProvider = useSettingsStore(s => s.setProvider);
  const apiKeys = useSettingsStore(s => s.apiKeys);
  const setApiKey = useSettingsStore(s => s.setApiKey);
  const [showKey, setShowKey] = useState(false);
  const S = STRINGS[locale];
  const [models, setModels] = useState<Array<{ name: string; size?: number }>>([]);
  const [modelErr, setModelErr] = useState<string>('');

  const refreshModels = async () => {
    const res = await bridge.listModels();
    if (Array.isArray(res)) {
      setModels(res);
      setModelErr('');
      if (res.length > 0 && !res.find((m: any) => m.name === selectedModel)) {
        setModel(res[0].name);
      }
    } else {
      setModels([]);
      setModelErr(res?.error ?? '未知错误');
    }
  };

  useEffect(() => { refreshModels(); }, []);

  const useSectionEditor = scope.kind === 'entity' && hasPersona && file === 'base' && locale === 'zh';

  // 切换前的草稿守卫——避免没保存就跳走丢编辑。
  const savedRef = useRef(true);
  useEffect(() => { savedRef.current = saved; }, [saved]);

  useEffect(() => {
    (async () => {
      if (scope.kind === 'entity' && hasPersona) {
        const raw = await bridge.readPersona(npc, file, locale);
        setText(raw);
        if (file === 'base' && locale === 'zh') {
          setSections(parsePersonaSections(raw));
        } else {
          setSections(null);
        }
      } else if (scope.kind === 'world') {
        setText(await bridge.readWorld(scope.slot, locale));
        setSections(null);
      } else {
        // entity / location 走专用编辑器，自己管自己——这里清掉 fallback textarea 状态
        setText('');
        setSections(null);
      }
      setSaved(true);
    })();
  }, [scope, file, locale]);

  // 关闭面板 / 刷新页面前如果还有未保存的修改，浏览器原生提示
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!savedRef.current) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);

  const updateSection = (key: SectionKey, body: string) => {
    if (!sections) return;
    const next = { ...sections, [key]: body };
    setSections(next);
    setText(joinPersonaSections(next));
    setSaved(false);
  };

  const initPersona = usePersonaStore(s => s.init);
  const echoData = useEchoStore(s => s.data);
  const setEcho = useEchoStore(s => s.setData);

  // 把这个 NPC 在所有后端缓存里的痕迹清掉——history / memory / flags / gossip。
  // 用在 save() 之后，以及"彻底重置后端"按钮里。
  const wipeNpcRuntime = (npcId: string) => {
    const fresh = INITIAL_PERSONAS[npcId] ?? { flags: {}, history: [], memory: [] };
    initPersona(npcId, structuredClone(fresh));
    // 清掉这个 NPC 的跨轮 gossip（不动 carvings/dreams/unfinished，那些是世界层共享的）
    if (echoData.npc_gossip[npcId]) {
      const next = { ...echoData, npc_gossip: { ...echoData.npc_gossip } };
      delete next.npc_gossip[npcId];
      setEcho(next);
      persistEcho();
    }
  };

  const save = async () => {
    if (scope.kind === 'entity' && hasPersona) {
      const out = useSectionEditor && sections ? joinPersonaSections(sections) : text;
      await bridge.writePersona(npc, file, out, locale);
      invalidatePersonaCache(npc);
      wipeNpcRuntime(npc);
    } else if (scope.kind === 'world') {
      await bridge.writeWorld(scope.slot, text, locale);
      invalidateWorldCache(scope.slot, locale);
    }
    setSaved(true);
  };

  // "彻底重置后端"按钮：删掉 localStorage 的 override（让 base/rules 回到文件原始版），
  // 同时清掉所有运行时状态。用于"我想完全推翻这个 NPC 的所有改动 + 痕迹"。
  const fullReset = async () => {
    if (scope.kind !== 'entity' || !hasPersona) return;
    const ok = confirm(
      `彻底重置 ${npc}：\n\n` +
      `1. 删除 localStorage 里 base/rules 的所有覆盖（恢复到原始文件版本）\n` +
      `2. 清空 history / memory / flags\n` +
      `3. 清空跨轮 gossip\n\n` +
      `这一步无法撤销。继续吗？`
    );
    if (!ok) return;
    for (const f of ['base', 'rules'] as const) {
      const key = `huangquan.override.persona:${npc}:${f}:${locale}`;
      try { localStorage.removeItem(key); } catch { /* ignore */ }
    }
    invalidatePersonaCache(npc);
    wipeNpcRuntime(npc);
    const raw = await bridge.readPersona(npc, file, locale);
    setText(raw);
    if (useSectionEditor) setSections(parsePersonaSections(raw));
    setSaved(true);
  };

  return (
    <div className="author-panel">
      <header className="author-header">
        <strong>AUTHOR · CONSOLE</strong>
        <span style={{ flex: 1 }} />
        <button onClick={onClose} style={btn}>×</button>
      </header>
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div style={{ width: 180, borderRight: '1px solid #222', padding: 8, overflowY: 'auto' }}>
          <div style={{ ...hint, opacity: 0.5, marginTop: 0 }}>WORLD</div>
          {(['world', 'target', 'echo'] as const).map(slot => {
            const active = scope.kind === 'world' && scope.slot === slot;
            const label = slot === 'world' ? '世界观' : slot === 'target' ? '对话对象' : '回响引介';
            return (
              <button key={slot} onClick={() => setScope({ kind: 'world', slot })}
                style={{ ...btn, width: '100%', textAlign: 'left', background: active ? '#1e1a14' : 'transparent' }}>
                {slot} · {label}
              </button>
            );
          })}
          <hr style={{ borderColor: '#222' }} />
          <div style={{ ...hint, opacity: 0.5 }}>ENTITY <span style={{ opacity: 0.55 }}>· 双击改名</span></div>
          {ENTITIES.map(e => {
            const active = scope.kind === 'entity' && scope.id === e.id;
            const override = npcRenames[e.id];
            // 显示标签：有真名 override 用 override，否则用 id；NPC 类型加个小点
            const label = override || e.id;
            const isNpc = !!e.npcId;
            if (renamingId === e.id) {
              return (
                <input key={e.id}
                  autoFocus
                  value={renameDraft}
                  onChange={ev => setRenameDraft(ev.target.value)}
                  onKeyDown={ev => {
                    if (ev.key === 'Enter') { renameNpc(e.id, renameDraft); setRenamingId(null); }
                    else if (ev.key === 'Escape') setRenamingId(null);
                  }}
                  onBlur={() => { renameNpc(e.id, renameDraft); setRenamingId(null); }}
                  placeholder="留空 = 默认"
                  style={{ width: '100%', background: '#111', color: '#d8d4c8', border: '1px solid #555', padding: '4px 6px', fontSize: 12, margin: '2px 0' }}
                />
              );
            }
            return (
              <button key={e.id}
                onClick={() => setScope({ kind: 'entity', id: e.id })}
                onDoubleClick={() => { setRenameDraft(override ?? ''); setRenamingId(e.id); }}
                title={isNpc ? '单击切换 · 双击改名 · NPC 含 persona 编辑' : '单击切换 · 物体只编辑 entity 字段'}
                style={{ ...btn, width: '100%', textAlign: 'left', background: active ? '#1e1a14' : 'transparent', fontSize: 12 }}>
                <span style={{ color: isNpc ? '#d8d4c8' : '#888', marginRight: 6 }}>{isNpc ? '◆' : '○'}</span>
                {label}
              </button>
            );
          })}
          {scope.kind === 'entity' && hasPersona && <>
            <hr style={{ borderColor: '#222' }} />
            <button onClick={() => setFile('base')} style={{ ...btn, width: '100%', background: file === 'base' ? '#1e1a14' : 'transparent' }}>base · 人物画像</button>
            <button onClick={() => setFile('rules')} style={{ ...btn, width: '100%', background: file === 'rules' ? '#1e1a14' : 'transparent' }}>rules · 硬规则</button>
          </>}
          <hr style={{ borderColor: '#222' }} />
          <div style={{ ...hint, opacity: 0.5 }}>LOCATION <span style={{ opacity: 0.55 }}>· 场景白描</span></div>
          {(Object.keys(LOCATIONS) as Array<keyof typeof LOCATIONS>).map(id => {
            const active = scope.kind === 'location' && scope.id === id;
            return (
              <button key={id} onClick={() => setScope({ kind: 'location', id: id as string })}
                style={{ ...btn, width: '100%', textAlign: 'left', background: active ? '#1e1a14' : 'transparent', fontSize: 12 }}>
                {id}
              </button>
            );
          })}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {scope.kind === 'location' ? (
            <LocationEditor id={scope.id} />
          ) : scope.kind === 'entity' ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              {/* 顶部：永远显示 entity 字段（name/unknownName/hint） */}
              <div style={{ flexShrink: 0, maxHeight: hasPersona ? '40%' : '100%', overflowY: 'auto', borderBottom: hasPersona ? '2px solid #3a2f22' : 'none' }}>
                <EntityEditor id={scope.id} />
              </div>
              {/* 下半：只有 NPC 类型才显示 persona 编辑器 */}
              {hasPersona && (useSectionEditor && sections ? (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: 8, borderBottom: '1px solid #222', background: '#0a0a0a' }}>
                    {SECTION_ORDER.map(k => (
                      <button key={k} onClick={() => setActiveSection(k)}
                        style={{ ...btn, background: activeSection === k ? '#1e1a14' : 'transparent' }}>
                        {SECTION_LABELS_ZH[k]}
                      </button>
                    ))}
                  </div>
                  <div style={{ ...hint, padding: '4px 12px', borderBottom: '1px solid #1a1a1a', opacity: 0.7 }}>
                    LLM 看到的标签：<code style={{ color: '#a89b7a' }}>{SECTION_LLM_TAGS[activeSection]}</code>
                  </div>
                  <textarea value={sections[activeSection]}
                    onChange={e => updateSection(activeSection, e.target.value)}
                    style={{
                      flex: 1, padding: 12, background: '#0e0e0e', color: '#d8d4c8',
                      border: 'none', resize: 'none', fontFamily: 'Consolas, monospace',
                      fontSize: 13, lineHeight: 1.6
                    }} />
                </>
              ) : (
                <textarea value={text}
                  onChange={e => { setText(e.target.value); setSaved(false); }}
                  style={{
                    flex: 1, padding: 12, background: '#0e0e0e', color: '#d8d4c8',
                    border: 'none', resize: 'none', fontFamily: 'Consolas, monospace',
                    fontSize: 13, lineHeight: 1.6
                  }} />
              ))}
            </div>
          ) : (
            // world scope 走老的 textarea
            <textarea value={text}
              onChange={e => { setText(e.target.value); setSaved(false); }}
              style={{
                flex: 1, padding: 12, background: '#0e0e0e', color: '#d8d4c8',
                border: 'none', resize: 'none', fontFamily: 'Consolas, monospace',
                fontSize: 13, lineHeight: 1.6
              }} />
          )}
          {/* 保存按钮：只在 world 或 entity-with-persona 时显示 */}
          {(scope.kind === 'world' || (scope.kind === 'entity' && hasPersona)) && (
            <div style={{ padding: 8, borderTop: '1px solid #222', display: 'flex', gap: 8 }}>
              <button onClick={save} disabled={saved}
                style={{
                  ...btn,
                  background: saved ? '#2a231a' : '#5a3f1f',
                  color: saved ? '#8a8470' : '#ffd896',
                  borderColor: saved ? '#3a2f22' : '#a8893c',
                  fontWeight: saved ? 'normal' : 'bold',
                  animation: saved ? 'none' : 'pulse 1.4s ease-in-out infinite'
                }}>
                {saved ? '已保存' : '● 保存并热重载'}
              </button>
              <span style={{ opacity: 0.6, alignSelf: 'center' }}>{saved ? '已保存' : '未保存'}</span>
              {scope.kind === 'entity' && hasPersona && (
                <button onClick={fullReset}
                  title="删除该 NPC 的所有 override + 运行时状态，恢复到文件原始版"
                  style={{ ...btn, background: '#3a1818', color: '#d8b4b4', borderColor: '#5a2828', marginLeft: 'auto' }}>
                  🗑 彻底重置后端
                </button>
              )}
            </div>
          )}
        </div>
        <div style={{ width: 280, borderLeft: '1px solid #222', padding: 12, overflowY: 'auto' }}>
          <h4 style={{ marginTop: 0 }}>{S.locale}</h4>
          <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
            <button onClick={() => setLocale('zh')} style={{ ...btn, flex: 1, background: locale === 'zh' ? '#1e1a14' : 'transparent' }}>{S.localeZh}</button>
            <button onClick={() => setLocale('en')} style={{ ...btn, flex: 1, background: locale === 'en' ? '#1e1a14' : 'transparent' }}>{S.localeEn}</button>
          </div>
          <h4 style={{ marginTop: 0 }}>模型接入</h4>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6, flexWrap: 'wrap' }}>
            <button onClick={() => { setProvider('openrouter'); setTimeout(refreshModels, 0); }}
              style={{ ...btn, flex: 1, minWidth: 80, background: provider === 'openrouter' ? '#1e1a14' : 'transparent' }}>OpenRouter</button>
            <button onClick={() => { setProvider('deepseek'); setTimeout(refreshModels, 0); }}
              style={{ ...btn, flex: 1, minWidth: 80, background: provider === 'deepseek' ? '#1e1a14' : 'transparent' }}>DeepSeek</button>
            <button onClick={() => { setProvider('ollama'); setTimeout(refreshModels, 0); }}
              style={{ ...btn, flex: 1, minWidth: 80, background: provider === 'ollama' ? '#1e1a14' : 'transparent' }}>Ollama</button>
          </div>
          {(provider === 'openrouter' || provider === 'deepseek') && (
            <div style={{ marginBottom: 6 }}>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKeys[provider] ?? ''}
                  onChange={e => setApiKey(provider, e.target.value)}
                  placeholder={provider === 'openrouter' ? 'sk-or-v1-…' : 'sk-…（DeepSeek 官方 key）'}
                  style={{ flex: 1, background: '#111', color: '#d8d4c8', border: '1px solid #333', padding: '2px 4px', fontFamily: 'Consolas, monospace', fontSize: 11 }}
                />
                <button onClick={() => setShowKey(v => !v)} style={btn}>{showKey ? '隐' : '看'}</button>
              </div>
              <div style={hint}>
                {provider === 'openrouter'
                  ? '密钥仅存本机 localStorage。申请：openrouter.ai/keys'
                  : '密钥仅存本机 localStorage。申请：platform.deepseek.com/api_keys'}
              </div>
            </div>
          )}
          <h4 style={{ marginTop: 8 }}>{S.modelSection}</h4>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
            <select
              value={selectedModel}
              onChange={e => setModel(e.target.value)}
              style={{ flex: 1, background: '#111', color: '#d8d4c8', border: '1px solid #333', padding: '2px 4px' }}
            >
              {!models.find(m => m.name === selectedModel) && (
                <option value={selectedModel}>{selectedModel}（未安装）</option>
              )}
              {models.map(m => (
                <option key={m.name} value={m.name}>
                  {m.name}{m.size ? ` · ${(m.size / 1e9).toFixed(1)}G` : ''}
                </option>
              ))}
            </select>
            <button onClick={refreshModels} style={btn}>刷新</button>
          </div>
          {modelErr && <div style={{ ...hint, color: '#c88' }}>Ollama 连接失败：{modelErr}</div>}
          <div style={hint}>当前：{selectedModel}</div>
          <hr style={{ borderColor: '#222' }} />
          <h4 style={{ marginTop: 0 }}>Echo (run #{echo.run_count})</h4>
          <details open>
            <summary>carvings ({echo.tree_carvings.length})</summary>
            {echo.tree_carvings.map((c, i) => <div key={i} style={hint}>· [{c.turn}] {c.text}</div>)}
          </details>
          <details>
            <summary>dreams ({echo.dream_fragments.length})</summary>
            {echo.dream_fragments.map((d, i) => <div key={i} style={hint}>· {d}</div>)}
          </details>
          <details>
            <summary>unfinished ({echo.unfinished_words.length})</summary>
            {echo.unfinished_words.map((d, i) => <div key={i} style={hint}>· {d}</div>)}
          </details>
          <button onClick={async () => { setEchoData({ ...echo, tree_carvings: [], unfinished_words: [], dream_fragments: [], npc_gossip: {} }); await persistEcho(); }}
            style={{ ...btn, marginTop: 12 }}>清空 echo</button>
          {hasPersona && <>
            <hr style={{ borderColor: '#222' }} />
            <h4>本轮记忆: {npc}</h4>
            <div style={hint}>玩家与 NPC 每次成功对话后，关键事实会自动贴这里；新一轮自动清空。</div>
            {(personas[npc]?.memory ?? []).length === 0 && <div style={hint}>（空）</div>}
            {(personas[npc]?.memory ?? []).map((m, i) => (
              <div key={i} style={{ ...hint, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
                <span style={{ flex: 1 }}>· {m}</span>
                <button onClick={() => removeMemory(npc, i)}
                  style={{ ...btn, padding: '0 6px', margin: 0, fontSize: 11 }}>×</button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
              <input
                value={memDraft}
                onChange={e => setMemDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && memDraft.trim()) { addMemory(npc, memDraft.trim()); setMemDraft(''); } }}
                placeholder="手动加一条……"
                style={{ flex: 1, background: '#111', color: '#d8d4c8', border: '1px solid #333', padding: '2px 4px', fontSize: 11 }}
              />
              <button onClick={() => clearMemory(npc)} style={{ ...btn, padding: '2px 6px', margin: 0, fontSize: 11 }}>清空</button>
            </div>
            <hr style={{ borderColor: '#222' }} />
            <h4>PersonaState: {npc}</h4>
            {Object.entries(personas[npc]?.flags ?? {}).map(([k, v]) => (
              <div key={k} style={hint}>
                {k}: <input
                  value={String(v)}
                  onChange={e => {
                    const val = e.target.value;
                    const parsed = val === 'true' ? true : val === 'false' ? false : val;
                    setFlag(npc, k, parsed);
                  }}
                  style={{ background: '#111', color: '#d8d4c8', border: '1px solid #333', padding: 2, width: 120 }}
                />
              </div>
            ))}
          </>}
        </div>
      </div>
    </div>
  );
};

// 单字段渲染辅助 —— 必须在组件外，否则每次 render 重建会让 input 失焦。
function renderField<T extends string>(opts: {
  label: string; help: string; rows?: number;
  value: string; isOverride: boolean;
  onChange: (v: string) => void;
}) {
  const { label, help, rows = 1, value, isOverride, onChange } = opts;
  return (
    <div style={{ padding: '8px 12px', borderBottom: '1px solid #1a1a1a' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 12, letterSpacing: 1 }}>{label}</strong>
        <span style={{ ...hint, opacity: 0.55 }}>{help}</span>
        {isOverride && <span style={{ fontSize: 10, color: '#a8893c', marginLeft: 'auto' }}>● 已覆盖默认</span>}
      </div>
      {rows > 1
        ? <textarea value={value} onChange={e => onChange(e.target.value)} rows={rows}
            style={{ width: '100%', marginTop: 4, background: '#0e0e0e', color: '#d8d4c8',
              border: '1px solid #2a2218', padding: 8, fontFamily: 'inherit', fontSize: 13, lineHeight: 1.6, resize: 'vertical' }} />
        : <input value={value} onChange={e => onChange(e.target.value)}
            style={{ width: '100%', marginTop: 4, background: '#0e0e0e', color: '#d8d4c8',
              border: '1px solid #2a2218', padding: '6px 8px', fontFamily: 'inherit', fontSize: 13 }} />
      }
    </div>
  );
}

// ── ENTITY 编辑器：name / unknownName / hint 三个文本字段。改动即时落 localStorage。
const EntityEditor: React.FC<{ id: string }> = ({ id }) => {
  const def = ENTITIES.find(e => e.id === id);
  const ov = useOverridesStore(s => s.entities[id]);
  const setEntity = useOverridesStore(s => s.setEntity);
  const resetEntity = useOverridesStore(s => s.resetEntity);
  if (!def) return <div style={{ padding: 16 }}>未知 entity: {id}</div>;

  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      <div style={{ padding: '10px 12px', background: '#1a1410', borderBottom: '1px solid #3a2f22', fontSize: 12 }}>
        ENTITY · <code style={{ color: '#a89b7a' }}>{id}</code> · {def.kind} · @ {def.location}
        <button onClick={() => resetEntity(id)}
          style={{ ...btn, marginLeft: 12, padding: '2px 8px', fontSize: 11 }}>↺ 全部恢复默认</button>
      </div>
      {renderField({
        label: 'name (真名)', help: '玩家已知后显示；也是 LLM 看到的 NPC 真名',
        value: ov?.name ?? def.name, isOverride: ov?.name !== undefined,
        onChange: v => setEntity(id, { name: v })
      })}
      {renderField({
        label: 'unknownName (代称)', help: '未交互时玩家看到的形象描述',
        value: ov?.unknownName ?? def.unknownName, isOverride: ov?.unknownName !== undefined,
        onChange: v => setEntity(id, { unknownName: v })
      })}
      {renderField({
        label: 'hint (在场提示)', help: "进 narrate 旁白器 + LocationView observe；'你在场的还能瞥见'就用这一行",
        rows: 3,
        value: ov?.hint ?? def.hint, isOverride: ov?.hint !== undefined,
        onChange: v => setEntity(id, { hint: v })
      })}
    </div>
  );
};

// ── LOCATION 编辑器：title / zone / ambient / observe[] 四个字段
const LocationEditor: React.FC<{ id: string }> = ({ id }) => {
  const def = (LOCATIONS as any)[id];
  const ov = useOverridesStore(s => s.locations[id]);
  const setLocation = useOverridesStore(s => s.setLocation);
  const resetLocation = useOverridesStore(s => s.resetLocation);
  if (!def) return <div style={{ padding: 16 }}>未知 location: {id}</div>;

  const observeArr: string[] = ov?.observe ?? def.observe ?? [];
  const updateObserveLine = (i: number, v: string) => {
    const next = [...observeArr];
    next[i] = v;
    setLocation(id, { observe: next });
  };
  const addObserveLine = () => setLocation(id, { observe: [...observeArr, ''] });
  const removeObserveLine = (i: number) => {
    const next = observeArr.filter((_, idx) => idx !== i);
    setLocation(id, { observe: next });
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      <div style={{ padding: '10px 12px', background: '#1a1410', borderBottom: '1px solid #3a2f22', fontSize: 12 }}>
        LOCATION · <code style={{ color: '#a89b7a' }}>{id}</code>
        <button onClick={() => resetLocation(id)}
          style={{ ...btn, marginLeft: 12, padding: '2px 8px', fontSize: 11 }}>↺ 全部恢复默认</button>
      </div>
      {renderField({
        label: 'title (标题)', help: 'UI 顶部 + 场景日志分隔符',
        value: ov?.title ?? def.title ?? '', isOverride: ov?.title !== undefined,
        onChange: v => setLocation(id, { title: v })
      })}
      {renderField({
        label: 'zone (副标题)', help: 'UI 副标题',
        value: ov?.zone ?? def.zone ?? '', isOverride: ov?.zone !== undefined,
        onChange: v => setLocation(id, { zone: v })
      })}
      {renderField({
        label: 'ambient (开场白)', help: '进入场景时的开场长描写；玩家进入即看到', rows: 6,
        value: ov?.ambient ?? def.ambient ?? '', isOverride: ov?.ambient !== undefined,
        onChange: v => setLocation(id, { ambient: v })
      })}
      <div style={{ padding: '8px 12px', borderBottom: '1px solid #1a1a1a' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 12, letterSpacing: 1 }}>observe[] (环顾四周条目)</strong>
          <span style={{ ...hint, opacity: 0.55 }}>玩家"环顾四周"时一次性铺出来</span>
          {ov?.observe !== undefined && <span style={{ fontSize: 10, color: '#a8893c', marginLeft: 'auto' }}>● 已覆盖默认</span>}
        </div>
        {observeArr.map((line, i) => (
          <div key={i} style={{ display: 'flex', gap: 4, marginTop: 4, alignItems: 'flex-start' }}>
            <span style={{ ...hint, minWidth: 20, paddingTop: 8 }}>{i + 1}</span>
            <textarea value={line} onChange={e => updateObserveLine(i, e.target.value)} rows={2}
              style={{ flex: 1, background: '#0e0e0e', color: '#d8d4c8',
                border: '1px solid #2a2218', padding: 6, fontFamily: 'inherit', fontSize: 12, lineHeight: 1.5, resize: 'vertical' }} />
            <button onClick={() => removeObserveLine(i)} style={{ ...btn, padding: '0 6px', fontSize: 11 }}>×</button>
          </div>
        ))}
        <button onClick={addObserveLine} style={{ ...btn, marginTop: 6, fontSize: 11 }}>+ 加一条</button>
      </div>
    </div>
  );
};

const panel: React.CSSProperties = {
  position: 'absolute', inset: 40, background: '#0e0e0e',
  border: '1px solid #3a2f22', display: 'flex', flexDirection: 'column',
  boxShadow: '0 8px 32px rgba(0,0,0,0.8)', zIndex: 100
};
const btn: React.CSSProperties = {
  padding: '4px 10px', background: '#2a231a', color: '#d8d4c8',
  border: '1px solid #3a2f22', cursor: 'pointer', fontFamily: 'inherit', margin: '2px 0'
};
const hint: React.CSSProperties = { fontSize: 12, opacity: 0.75, margin: '4px 0' };
