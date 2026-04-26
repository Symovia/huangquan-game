// Author Console — VSCode/Linear style dark dev panel.
// Information density, monospace UI, lots of panes.
// This is a visual mock with real state — editing persona.base updates
// the prompt preview pane live.

const { useState, useEffect, useRef } = React;

const AC = {
  bg: '#0f1117',
  panel: '#161922',
  panelHi: '#1c2029',
  border: '#252a36',
  borderHi: '#323848',
  text: '#d4d8e0',
  textDim: '#8088a0',
  textMuted: '#5c6477',
  accent: '#7b8eff',
  accentDim: 'rgba(123,142,255,0.15)',
  warn: '#ffb870',
  danger: '#ff7a8a',
  ok: '#7fe0a8',
  echo: '#c89bff',
  mono: "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace",
  sans: "'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
};

function AuthorConsole() {
  const [selectedPersonaId, setSelectedPersonaId] = useState('linwantang');
  const [personas, setPersonas] = useState(() => JSON.parse(JSON.stringify(window.PERSONAS)));
  const [personaState, setPersonaState] = useState(() => ({ ...window.INITIAL_PERSONA_STATE, 现身: true }));
  const [echoes, setEchoes] = useState(() => [...window.INITIAL_WORLD_ECHO]);
  const [sampledEchoIds, setSampledEchoIds] = useState(['e1', 'e2', 'e6']);
  const [activeTab, setActiveTab] = useState('persona'); // persona | echoes | replay | preview
  const [selectedLog, setSelectedLog] = useState('s2');
  const [testInput, setTestInput] = useState('');
  const [testMessages, setTestMessages] = useState([]);

  const persona = personas[selectedPersonaId];
  const sampledEchoes = echoes.filter(e => sampledEchoIds.includes(e.id));
  const fullPrompt = window.buildSystemPrompt(persona, personaState, sampledEchoes);

  const updatePersona = (field, value) => {
    setPersonas(p => ({ ...p, [selectedPersonaId]: { ...p[selectedPersonaId], [field]: value } }));
  };

  const addBlacklistWord = word => {
    if (!word.trim()) return;
    updatePersona('blacklist', [...persona.blacklist, word.trim()]);
  };

  const removeBlacklistWord = word => {
    updatePersona('blacklist', persona.blacklist.filter(w => w !== word));
  };

  const handleTestSend = () => {
    const text = testInput.trim();
    if (!text) return;
    setTestInput('');
    setTestMessages(m => [...m, { role: 'user', text }]);
    setTimeout(() => {
      const reply = window.getReply(selectedPersonaId, text);
      setTestMessages(m => [...m, { role: 'assistant', text: reply.text, action: reply.action, echoId: reply.echoId }]);
    }, 350);
  };

  const toggleEchoSample = id => {
    setSampledEchoIds(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  };

  const updateEcho = (id, field, value) => {
    setEchoes(es => es.map(e => (e.id === id ? { ...e, [field]: value } : e)));
  };

  const deleteEcho = id => {
    setEchoes(es => es.filter(e => e.id !== id));
    setSampledEchoIds(s => s.filter(x => x !== id));
  };

  const addEcho = () => {
    const id = 'e' + (Math.max(...echoes.map(e => parseInt(e.id.slice(1), 10))) + 1);
    setEchoes(es => [...es, { id, type: 'dream', text: '新的片段……', turn: 1, note: '手动注入' }]);
  };

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: AC.bg,
        color: AC.text,
        fontFamily: AC.sans,
        fontSize: 12.5,
        display: 'grid',
        gridTemplateRows: '36px 1fr 22px',
        overflow: 'hidden',
      }}
    >
      {/* Titlebar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '0 14px',
          borderBottom: `1px solid ${AC.border}`,
          background: AC.panel,
          gap: 14,
          fontFamily: AC.mono,
          fontSize: 11,
          color: AC.textDim,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <div style={{ width: 11, height: 11, borderRadius: '50%', background: '#ff5f56' }} />
          <div style={{ width: 11, height: 11, borderRadius: '50%', background: '#ffbd2e' }} />
          <div style={{ width: 11, height: 11, borderRadius: '50%', background: '#27c93f' }} />
        </div>
        <span style={{ color: AC.text }}>Author Console</span>
        <span style={{ color: AC.textMuted }}>·</span>
        <span>HuangquanGame / 妻子LLM</span>
        <span style={{ color: AC.textMuted, marginLeft: 'auto' }}>
          <span style={{ color: AC.ok }}>●</span> ollama · qwen2.5:7b-instruct-q4_K_M · 127.0.0.1:11434
        </span>
      </div>

      {/* Main grid: sidebar | editor | right rail */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '200px 1fr 360px',
          minHeight: 0,
        }}
      >
        {/* ── NPC sidebar ── */}
        <div
          style={{
            background: AC.panel,
            borderRight: `1px solid ${AC.border}`,
            padding: '10px 0',
            overflowY: 'auto',
            fontFamily: AC.mono,
            fontSize: 11.5,
          }}
        >
          <div style={{ padding: '6px 14px', color: AC.textMuted, letterSpacing: '0.12em', fontSize: 10 }}>
            PERSONAS · {Object.keys(personas).length}
          </div>
          {Object.values(personas).map(p => {
            const selected = p.id === selectedPersonaId;
            return (
              <div
                key={p.id}
                onClick={() => setSelectedPersonaId(p.id)}
                style={{
                  padding: '8px 14px',
                  cursor: 'pointer',
                  background: selected ? AC.accentDim : 'transparent',
                  borderLeft: selected ? `2px solid ${AC.accent}` : '2px solid transparent',
                  color: selected ? AC.text : AC.textDim,
                }}
              >
                <div style={{ fontSize: 12.5, color: selected ? AC.text : AC.text }}>
                  {p.name}
                </div>
                <div style={{ fontSize: 10, color: AC.textMuted, marginTop: 2 }}>
                  {p.id} · T={p.temperature}
                </div>
              </div>
            );
          })}

          <div style={{ padding: '14px 14px 6px', color: AC.textMuted, letterSpacing: '0.12em', fontSize: 10 }}>
            STATE
          </div>
          <div style={{ padding: '0 14px' }}>
            {Object.entries(personaState).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 10.5 }}>
                <span style={{ color: AC.textDim }}>{k}</span>
                {typeof v === 'boolean' ? (
                  <button
                    onClick={() => setPersonaState(s => ({ ...s, [k]: !v }))}
                    style={{
                      background: v ? 'rgba(127,224,168,0.15)' : 'rgba(255,122,138,0.1)',
                      border: `1px solid ${v ? AC.ok : AC.danger}`,
                      color: v ? AC.ok : AC.danger,
                      fontFamily: AC.mono,
                      fontSize: 9.5,
                      padding: '1px 6px',
                      borderRadius: 2,
                      cursor: 'pointer',
                    }}
                  >
                    {String(v)}
                  </button>
                ) : (
                  <span style={{ color: AC.text }}>{String(v)}</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* ── Center editor ── */}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Tabs */}
          <div style={{ display: 'flex', borderBottom: `1px solid ${AC.border}`, background: AC.panel, fontFamily: AC.mono, fontSize: 11 }}>
            {[
              { id: 'persona', label: 'persona.ts', dirty: true },
              { id: 'echoes', label: 'echo.json', dirty: false },
              { id: 'preview', label: 'system.prompt', dirty: false, readonly: true },
              { id: 'replay', label: 'session.log.jsonl', dirty: false },
            ].map(tab => {
              const sel = activeTab === tab.id;
              return (
                <div
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    padding: '9px 16px',
                    cursor: 'pointer',
                    color: sel ? AC.text : AC.textDim,
                    background: sel ? AC.bg : 'transparent',
                    borderRight: `1px solid ${AC.border}`,
                    borderTop: sel ? `1.5px solid ${AC.accent}` : '1.5px solid transparent',
                    marginTop: -1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {tab.label}
                  {tab.dirty && sel && <span style={{ color: AC.warn }}>●</span>}
                  {tab.readonly && <span style={{ color: AC.textMuted, fontSize: 9 }}>RO</span>}
                </div>
              );
            })}
          </div>

          <div style={{ flex: 1, overflow: 'auto', background: AC.bg, minHeight: 0 }}>
            {activeTab === 'persona' && (
              <PersonaTab
                persona={persona}
                updatePersona={updatePersona}
                addBlacklistWord={addBlacklistWord}
                removeBlacklistWord={removeBlacklistWord}
              />
            )}
            {activeTab === 'echoes' && (
              <EchoesTab
                echoes={echoes}
                sampledEchoIds={sampledEchoIds}
                toggleSample={toggleEchoSample}
                updateEcho={updateEcho}
                deleteEcho={deleteEcho}
                addEcho={addEcho}
              />
            )}
            {activeTab === 'preview' && <PromptPreviewTab prompt={fullPrompt} sampledEchoes={sampledEchoes} />}
            {activeTab === 'replay' && (
              <ReplayTab
                logs={window.SESSION_LOG}
                selectedId={selectedLog}
                onSelect={setSelectedLog}
                onBanWord={word => addBlacklistWord(word)}
              />
            )}
          </div>
        </div>

        {/* ── Right rail: live test chat ── */}
        <div
          style={{
            background: AC.panel,
            borderLeft: `1px solid ${AC.border}`,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: '10px 14px',
              borderBottom: `1px solid ${AC.border}`,
              fontFamily: AC.mono,
              fontSize: 10.5,
              color: AC.textDim,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ letterSpacing: '0.12em' }}>LIVE TEST · {persona.name}</span>
            <span style={{ color: AC.textMuted }}>hot-reload ✓</span>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 14, fontSize: 12, lineHeight: 1.6 }}>
            {testMessages.length === 0 && (
              <div style={{ color: AC.textMuted, fontFamily: AC.mono, fontSize: 10.5, lineHeight: 1.7 }}>
                // 向 {persona.name} 发一条消息<br />
                // 请求走当前 system prompt<br />
                // 修改 persona 后立即生效
              </div>
            )}
            {testMessages.map((m, i) => (
              <div key={i} style={{ marginBottom: 14 }}>
                <div
                  style={{
                    fontFamily: AC.mono,
                    fontSize: 9.5,
                    letterSpacing: '0.12em',
                    color: m.role === 'user' ? AC.textDim : AC.accent,
                    marginBottom: 3,
                  }}
                >
                  {m.role === 'user' ? '> USER' : '< ' + persona.name.toUpperCase()}
                </div>
                {m.action && (
                  <div style={{ color: AC.textMuted, fontStyle: 'italic', fontSize: 11, marginBottom: 3 }}>
                    〔{m.action}〕
                  </div>
                )}
                <div style={{ whiteSpace: 'pre-wrap', color: m.role === 'user' ? AC.textDim : AC.text }}>
                  {m.text}
                </div>
                {m.echoId && (
                  <div
                    style={{
                      marginTop: 5,
                      fontFamily: AC.mono,
                      fontSize: 9.5,
                      color: AC.echo,
                      opacity: 0.85,
                    }}
                  >
                    ↳ echo · {m.echoId}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ borderTop: `1px solid ${AC.border}`, padding: 10 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: AC.bg,
                border: `1px solid ${AC.border}`,
                padding: '6px 10px',
                borderRadius: 2,
              }}
            >
              <span style={{ color: AC.textMuted, fontFamily: AC.mono, fontSize: 11 }}>›</span>
              <input
                value={testInput}
                onChange={e => setTestInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleTestSend()}
                placeholder='试试："你是谁" / "为什么在这里" / "那盏灯"'
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: AC.text,
                  fontFamily: AC.mono,
                  fontSize: 11,
                }}
              />
              <button
                onClick={handleTestSend}
                style={{
                  background: AC.accentDim,
                  border: `1px solid ${AC.accent}`,
                  color: AC.accent,
                  fontFamily: AC.mono,
                  fontSize: 10,
                  padding: '3px 8px',
                  borderRadius: 2,
                  cursor: 'pointer',
                  letterSpacing: '0.08em',
                }}
              >
                SEND ⏎
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Statusbar */}
      <div
        style={{
          background: AC.panel,
          borderTop: `1px solid ${AC.border}`,
          display: 'flex',
          alignItems: 'center',
          padding: '0 14px',
          fontFamily: AC.mono,
          fontSize: 10,
          color: AC.textMuted,
          gap: 16,
        }}
      >
        <span style={{ color: AC.ok }}>● connected</span>
        <span>AUTHOR_MODE=1</span>
        <span>chokidar watching src/llm/personas/</span>
        <span style={{ marginLeft: 'auto' }}>echo.json · {echoes.length} entries · sampling {sampledEchoIds.length}</span>
        <span>Ctrl+Shift+A toggle</span>
      </div>
    </div>
  );
}

// ───── Persona tab ─────
function PersonaTab({ persona, updatePersona, addBlacklistWord, removeBlacklistWord }) {
  const [newWord, setNewWord] = useState('');
  return (
    <div style={{ padding: 18, fontFamily: AC.mono, fontSize: 11.5, lineHeight: 1.6, display: 'grid', gap: 14, color: AC.text }}>
      <FieldLabel path={`personas/${persona.id}/base.txt`} />
      <textarea
        value={persona.base}
        onChange={e => updatePersona('base', e.target.value)}
        rows={8}
        style={editorTextareaStyle}
        spellCheck={false}
      />

      <FieldLabel path={`personas/${persona.id}/rules.txt`} />
      <textarea
        value={persona.rules}
        onChange={e => updatePersona('rules', e.target.value)}
        rows={10}
        style={editorTextareaStyle}
        spellCheck={false}
      />

      <FieldLabel path={`personas/${persona.id}/config.ts`} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <SliderField
          label="temperature"
          min={0} max={1} step={0.05}
          value={persona.temperature}
          onChange={v => updatePersona('temperature', v)}
        />
        <SliderField
          label="top_p"
          min={0} max={1} step={0.05}
          value={persona.top_p}
          onChange={v => updatePersona('top_p', v)}
        />
      </div>

      <FieldLabel path={`personas/${persona.id}/blacklist.txt`} />
      <div
        style={{
          padding: 10,
          background: AC.panel,
          border: `1px solid ${AC.border}`,
          borderRadius: 2,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          minHeight: 40,
        }}
      >
        {persona.blacklist.map(w => (
          <span
            key={w}
            style={{
              padding: '3px 8px',
              background: 'rgba(255,122,138,0.1)',
              border: `1px solid rgba(255,122,138,0.4)`,
              color: AC.danger,
              fontSize: 10.5,
              borderRadius: 2,
              display: 'flex',
              gap: 6,
              alignItems: 'center',
            }}
          >
            {w}
            <span
              onClick={() => removeBlacklistWord(w)}
              style={{ cursor: 'pointer', color: AC.textMuted }}
            >
              ×
            </span>
          </span>
        ))}
        <input
          value={newWord}
          onChange={e => setNewWord(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              addBlacklistWord(newWord);
              setNewWord('');
            }
          }}
          placeholder="+ 词"
          style={{
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: AC.text,
            fontFamily: AC.mono,
            fontSize: 10.5,
            minWidth: 50,
          }}
        />
      </div>
    </div>
  );
}

const editorTextareaStyle = {
  background: AC.panel,
  border: `1px solid ${AC.border}`,
  outline: 'none',
  color: AC.text,
  fontFamily: AC.mono,
  fontSize: 11.5,
  lineHeight: 1.6,
  padding: 12,
  borderRadius: 2,
  resize: 'vertical',
  width: '100%',
  boxSizing: 'border-box',
};

function FieldLabel({ path }) {
  return (
    <div style={{ color: AC.textMuted, fontSize: 10, letterSpacing: '0.08em' }}>
      ▸ {path}
    </div>
  );
}

function SliderField({ label, min, max, step, value, onChange }) {
  return (
    <div style={{ background: AC.panel, border: `1px solid ${AC.border}`, padding: 10, borderRadius: 2 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 10.5 }}>
        <span style={{ color: AC.textDim }}>{label}</span>
        <span style={{ color: AC.accent }}>{value}</span>
      </div>
      <input
        type="range"
        min={min} max={max} step={step} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        style={{ width: '100%', accentColor: AC.accent }}
      />
    </div>
  );
}

// ───── Echoes tab ─────
function EchoesTab({ echoes, sampledEchoIds, toggleSample, updateEcho, deleteEcho, addEcho }) {
  const typeColors = {
    carving: '#ffb870',
    dream: '#c89bff',
    unfinished: '#7fb8ff',
    gossip: '#7fe0a8',
  };
  return (
    <div style={{ padding: 18, fontFamily: AC.mono, fontSize: 11 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ color: AC.textDim }}>
          ▸ <span style={{ color: AC.text }}>WorldEchoLayer</span>
          <span style={{ color: AC.textMuted }}> · userData/echo.json · {echoes.length} entries · FIFO cap 20</span>
        </div>
        <button
          onClick={addEcho}
          style={{
            background: 'transparent',
            border: `1px dashed ${AC.borderHi}`,
            color: AC.textDim,
            fontFamily: AC.mono,
            fontSize: 10.5,
            padding: '4px 10px',
            borderRadius: 2,
            cursor: 'pointer',
          }}
        >
          + 注入伪上轮记忆
        </button>
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        {echoes.map(e => {
          const sampled = sampledEchoIds.includes(e.id);
          return (
            <div
              key={e.id}
              style={{
                background: sampled ? 'rgba(123,142,255,0.06)' : AC.panel,
                border: `1px solid ${sampled ? AC.accent : AC.border}`,
                borderLeft: `3px solid ${typeColors[e.type] || AC.accent}`,
                padding: '10px 12px',
                borderRadius: 2,
                display: 'grid',
                gridTemplateColumns: '32px 80px 1fr auto',
                gap: 12,
                alignItems: 'center',
              }}
            >
              <input
                type="checkbox"
                checked={sampled}
                onChange={() => toggleSample(e.id)}
                title="本次 prompt 采样"
                style={{ accentColor: AC.accent }}
              />
              <div>
                <div style={{ color: typeColors[e.type], fontSize: 10 }}>{e.type}</div>
                <div style={{ color: AC.textMuted, fontSize: 9.5 }}>turn {e.turn}</div>
              </div>
              <div>
                <input
                  value={e.text}
                  onChange={ev => updateEcho(e.id, 'text', ev.target.value)}
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: `1px dotted ${AC.border}`,
                    outline: 'none',
                    color: AC.text,
                    fontFamily: AC.mono,
                    fontSize: 11.5,
                    padding: '2px 0',
                  }}
                />
                <div style={{ color: AC.textMuted, fontSize: 9.5, marginTop: 3 }}>// {e.note}</div>
              </div>
              <span
                onClick={() => deleteEcho(e.id)}
                style={{ color: AC.textMuted, cursor: 'pointer', fontSize: 14, padding: 4 }}
                title="delete"
              >
                ×
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ───── Prompt preview tab ─────
function PromptPreviewTab({ prompt, sampledEchoes }) {
  const lines = prompt.split('\n');
  return (
    <div style={{ padding: 18, fontFamily: AC.mono, fontSize: 11.5, lineHeight: 1.65 }}>
      <div style={{ color: AC.textMuted, fontSize: 10, marginBottom: 12 }}>
        ▸ 实时组装 · 下次 LLM 请求将以此作为 system message · 采样 {sampledEchoes.length} 条 echo
      </div>
      <pre
        style={{
          background: AC.panel,
          border: `1px solid ${AC.border}`,
          padding: 16,
          borderRadius: 2,
          color: AC.text,
          margin: 0,
          whiteSpace: 'pre-wrap',
          fontSize: 11.5,
          lineHeight: 1.7,
        }}
      >
        {lines.map((line, i) => {
          let color = AC.text;
          if (/^\[.+\]$/.test(line.trim())) color = AC.accent;
          else if (line.trim().startsWith('<echo')) color = AC.echo;
          else if (line.trim().startsWith('//')) color = AC.textMuted;
          else if (/^\s*[\u4e00-\u9fa5]+ = /.test(line)) color = AC.warn;
          return (
            <div key={i} style={{ color, display: 'flex' }}>
              <span style={{ color: AC.textMuted, width: 28, userSelect: 'none', textAlign: 'right', marginRight: 12 }}>
                {i + 1}
              </span>
              <span style={{ flex: 1 }}>{line || ' '}</span>
            </div>
          );
        })}
      </pre>
    </div>
  );
}

// ───── Replay tab ─────
function ReplayTab({ logs, selectedId, onSelect, onBanWord }) {
  const selected = logs.find(l => l.id === selectedId) || logs[0];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', height: '100%' }}>
      <div
        style={{
          borderRight: `1px solid ${AC.border}`,
          overflowY: 'auto',
          fontFamily: AC.mono,
          fontSize: 10.5,
        }}
      >
        <div style={{ padding: '10px 12px', color: AC.textMuted, fontSize: 10, letterSpacing: '0.08em' }}>
          session.log.jsonl · {logs.length} requests
        </div>
        {logs.map(l => {
          const sel = l.id === selected.id;
          return (
            <div
              key={l.id}
              onClick={() => onSelect(l.id)}
              style={{
                padding: '8px 12px',
                borderLeft: sel ? `2px solid ${AC.accent}` : '2px solid transparent',
                background: sel ? AC.accentDim : 'transparent',
                cursor: 'pointer',
                borderBottom: `1px solid ${AC.border}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', color: AC.textDim }}>
                <span>#{l.turn}</span>
                <span>{l.ts}</span>
              </div>
              <div
                style={{
                  color: l.flagged ? AC.warn : AC.text,
                  marginTop: 3,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {l.flagged && '⚠ '}{l.user}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ padding: 18, overflowY: 'auto', fontFamily: AC.mono, fontSize: 11.5 }}>
        <div style={{ display: 'flex', gap: 12, marginBottom: 14, fontSize: 10.5, color: AC.textMuted }}>
          <span>turn={selected.turn}</span>
          <span>tokens={selected.tokens}</span>
          <span>latency={selected.latency}ms</span>
          {selected.echoUsed && <span style={{ color: AC.echo }}>echo={selected.echoUsed}</span>}
          {selected.flagged && (
            <span style={{ color: AC.warn, marginLeft: 'auto' }}>⚠ {selected.flagReason}</span>
          )}
        </div>

        <div style={{ color: AC.textMuted, fontSize: 9.5, marginBottom: 4, letterSpacing: '0.1em' }}>{'> USER'}</div>
        <div
          style={{
            background: AC.panel,
            padding: 12,
            border: `1px solid ${AC.border}`,
            borderRadius: 2,
            marginBottom: 14,
          }}
        >
          {selected.user}
        </div>

        <div style={{ color: AC.textMuted, fontSize: 9.5, marginBottom: 4, letterSpacing: '0.1em' }}>
          {'< 林晚棠 · response'}
        </div>
        <div
          style={{
            background: AC.panel,
            padding: 12,
            border: `1px solid ${selected.flagged ? AC.warn : AC.border}`,
            borderRadius: 2,
            whiteSpace: 'pre-wrap',
            color: selected.flagged ? AC.warn : AC.text,
            lineHeight: 1.7,
          }}
        >
          {selected.response}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button style={btnStyle(AC.accent)}>↻ 重新生成</button>
          <button style={btnStyle(AC.ok)}>← 对比上次输出</button>
          {selected.flagged && (
            <button
              style={btnStyle(AC.danger)}
              onClick={() => {
                const words = selected.response.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
                if (words.length) onBanWord(words[0]);
              }}
            >
              ⛔ 一键封禁词
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function btnStyle(color) {
  return {
    background: 'transparent',
    border: `1px solid ${color}`,
    color,
    fontFamily: AC.mono,
    fontSize: 10.5,
    padding: '5px 12px',
    borderRadius: 2,
    cursor: 'pointer',
    letterSpacing: '0.08em',
  };
}

Object.assign(window, { AuthorConsole });
