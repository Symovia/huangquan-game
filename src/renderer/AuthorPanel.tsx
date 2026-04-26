import React, { useEffect, useState } from 'react';
import { invalidatePersonaCache } from '@/llm/DialogueEngine';
import { invalidateWorldCache } from '@/llm/SystemPromptBuilder';
import { useEchoStore } from '@/state/WorldEcho';
import { usePersonaStore } from '@/state/PersonaState';
import { useSettingsStore } from '@/state/Settings';
import { STRINGS } from '@/i18n/strings';

import { bridge } from '@/lib/bridge';
import {
  parsePersonaSections, joinPersonaSections,
  SECTION_LABELS_ZH, SECTION_LLM_TAGS, type PersonaSections, type SectionKey
} from '@/llm/PersonaSections';

const NPC_IDS = ['linwantang', 'wuchang', 'smuggler', 'laozhang', 'maihuapo', 'xiaoyuan'];
const SECTION_ORDER: SectionKey[] = ['portrait', 'proactive', 'reactive', 'examples'];

type Scope = { kind: 'npc'; id: string } | { kind: 'world'; slot: 'world' | 'target' | 'echo' };

export const AuthorPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [scope, setScope] = useState<Scope>({ kind: 'npc', id: 'linwantang' });
  const [npc, setNpc] = useState('linwantang');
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
  const apiKey = useSettingsStore(s => s.apiKey);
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

  const useSectionEditor = scope.kind === 'npc' && file === 'base' && locale === 'zh';

  useEffect(() => {
    (async () => {
      if (scope.kind === 'npc') {
        const raw = await bridge.readPersona(scope.id, file, locale);
        setText(raw);
        if (file === 'base' && locale === 'zh') {
          setSections(parsePersonaSections(raw));
        } else {
          setSections(null);
        }
      } else {
        setText(await bridge.readWorld(scope.slot, locale));
        setSections(null);
      }
      setSaved(true);
    })();
  }, [scope, file, locale]);

  const updateSection = (key: SectionKey, body: string) => {
    if (!sections) return;
    const next = { ...sections, [key]: body };
    setSections(next);
    setText(joinPersonaSections(next));
    setSaved(false);
  };

  const save = async () => {
    if (scope.kind === 'npc') {
      const out = useSectionEditor && sections ? joinPersonaSections(sections) : text;
      await bridge.writePersona(scope.id, file, out, locale);
      invalidatePersonaCache(scope.id);
    } else {
      await bridge.writeWorld(scope.slot, text, locale);
      invalidateWorldCache(scope.slot, locale);
    }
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
          <div style={{ ...hint, opacity: 0.5 }}>NPC <span style={{ opacity: 0.55 }}>· 双击改名</span></div>
          {NPC_IDS.map(id => {
            const active = scope.kind === 'npc' && scope.id === id;
            const override = npcRenames[id];
            const label = override ? `${id} → ${override}` : id;
            if (renamingId === id) {
              return (
                <input key={id}
                  autoFocus
                  value={renameDraft}
                  onChange={e => setRenameDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { renameNpc(id, renameDraft); setRenamingId(null); }
                    else if (e.key === 'Escape') setRenamingId(null);
                  }}
                  onBlur={() => { renameNpc(id, renameDraft); setRenamingId(null); }}
                  placeholder="留空 = 默认"
                  style={{ width: '100%', background: '#111', color: '#d8d4c8', border: '1px solid #555', padding: '4px 6px', fontSize: 12, margin: '2px 0' }}
                />
              );
            }
            return (
              <button key={id}
                onClick={() => { setScope({ kind: 'npc', id }); setNpc(id); }}
                onDoubleClick={() => { setRenameDraft(override ?? ''); setRenamingId(id); }}
                title="单击切换 · 双击改名"
                style={{ ...btn, width: '100%', textAlign: 'left', background: active ? '#1e1a14' : 'transparent' }}>
                {label}
              </button>
            );
          })}
          {scope.kind === 'npc' && <>
            <hr style={{ borderColor: '#222' }} />
            <div style={{ ...hint, opacity: 0.55 }}>真名（可改）</div>
            <input
              value={npcRenames[scope.id] ?? ''}
              onChange={e => renameNpc(scope.id, e.target.value)}
              placeholder="留空 = 用默认名"
              style={{ width: '100%', background: '#111', color: '#d8d4c8', border: '1px solid #333', padding: '3px 6px', fontSize: 12, marginBottom: 6 }}
            />
            <button onClick={() => setFile('base')} style={{ ...btn, width: '100%', background: file === 'base' ? '#1e1a14' : 'transparent' }}>base</button>
            <button onClick={() => setFile('rules')} style={{ ...btn, width: '100%', background: file === 'rules' ? '#1e1a14' : 'transparent' }}>rules</button>
          </>}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {useSectionEditor && sections ? (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: 8, borderBottom: '1px solid #222' }}>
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
          )}
          <div style={{ padding: 8, borderTop: '1px solid #222', display: 'flex', gap: 8 }}>
            <button onClick={save} disabled={saved} style={btn}>保存并热重载</button>
            <span style={{ opacity: 0.6, alignSelf: 'center' }}>{saved ? '已保存' : '未保存'}</span>
            {useSectionEditor && <span style={{ ...hint, marginLeft: 'auto' }}>分段编辑：每段以独立角色注入 system prompt</span>}
          </div>
        </div>
        <div style={{ width: 280, borderLeft: '1px solid #222', padding: 12, overflowY: 'auto' }}>
          <h4 style={{ marginTop: 0 }}>{S.locale}</h4>
          <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
            <button onClick={() => setLocale('zh')} style={{ ...btn, flex: 1, background: locale === 'zh' ? '#1e1a14' : 'transparent' }}>{S.localeZh}</button>
            <button onClick={() => setLocale('en')} style={{ ...btn, flex: 1, background: locale === 'en' ? '#1e1a14' : 'transparent' }}>{S.localeEn}</button>
          </div>
          <h4 style={{ marginTop: 0 }}>模型接入</h4>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
            <button onClick={() => { setProvider('openrouter'); setTimeout(refreshModels, 0); }}
              style={{ ...btn, flex: 1, background: provider === 'openrouter' ? '#1e1a14' : 'transparent' }}>OpenRouter</button>
            <button onClick={() => { setProvider('ollama'); setTimeout(refreshModels, 0); }}
              style={{ ...btn, flex: 1, background: provider === 'ollama' ? '#1e1a14' : 'transparent' }}>本地 Ollama</button>
          </div>
          {provider === 'openrouter' && (
            <div style={{ marginBottom: 6 }}>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  placeholder="sk-or-v1-…"
                  style={{ flex: 1, background: '#111', color: '#d8d4c8', border: '1px solid #333', padding: '2px 4px', fontFamily: 'Consolas, monospace', fontSize: 11 }}
                />
                <button onClick={() => setShowKey(v => !v)} style={btn}>{showKey ? '隐' : '看'}</button>
              </div>
              <div style={hint}>密钥仅存于本机 localStorage，不上传任何地方。</div>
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
        </div>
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
