// Game scene — B variant only (粒子氛围), refined for production-feel.
// - Intro curtain (black → wind → title fade)
// - Token streaming via runStreamingChat + AbortController
// - iMessage-style typing indicator before tokens arrive
// - Warm edge glow when echo triggers
// - Full-screen immersive layout

const { useState, useEffect, useRef, useMemo } = React;

// ─────────────────────────────────────────────
// Huai tree silhouette (reused, simplified inline)
// ─────────────────────────────────────────────
function HuaiTree({ width = 900, height = 520, opacity = 0.45, glowCarvings = [] }) {
  const carvings = [
    { id: 'e1', x: 438, y: 340, text: '桥可以等', size: 9 },
    { id: 'e6', x: 452, y: 250, text: '槐', size: 11 },
  ];
  return (
    <svg viewBox="0 0 900 520" width={width} height={height} style={{ opacity, display: 'block' }}>
      <defs>
        <radialGradient id="huai-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="rgba(255,200,120,0.55)" />
          <stop offset="100%" stopColor="rgba(255,200,120,0)" />
        </radialGradient>
      </defs>
      <path
        d="M 440 520 C 430 420, 420 360, 440 300 C 455 260, 450 230, 470 200 C 490 175, 485 140, 495 110 L 500 60 C 510 40, 525 30, 540 40 C 530 60, 530 90, 540 120 C 555 160, 560 200, 555 240 L 565 280 C 580 260, 605 245, 640 245 C 670 250, 690 270, 700 295 M 540 120 C 560 95, 585 85, 615 90 C 640 100, 655 120, 660 150 M 495 110 C 470 95, 440 95, 415 110 C 395 125, 385 150, 385 180 M 440 300 C 395 310, 365 335, 345 370 C 330 400, 330 440, 345 475 M 420 360 C 380 365, 345 355, 315 340 M 460 430 C 490 430, 525 440, 555 465 M 440 480 C 405 485, 370 495, 340 510"
        fill="none" stroke="#0d0d10" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"
      />
      <path
        d="M 500 60 L 495 20 M 540 40 L 560 8 M 615 90 L 640 58 M 660 150 L 695 140 M 385 180 L 360 165 M 415 110 L 390 80 M 555 240 L 590 215"
        fill="none" stroke="#0d0d10" strokeWidth="1.6" strokeLinecap="round"
      />
      {carvings.map(c => {
        const glow = glowCarvings.includes(c.id);
        return (
          <g key={c.id} transform={`translate(${c.x}, ${c.y})`} opacity={glow ? 1 : 0.55}>
            {glow && <circle cx={c.text.length * 3} cy={-2} r={28} fill="url(#huai-glow)" />}
            <text x={0} y={0} fontSize={c.size} fontFamily="'Noto Serif SC', serif"
              fill={glow ? '#ffd08a' : '#3a3330'}
              style={glow ? { filter: 'drop-shadow(0 0 4px rgba(255,200,120,0.8))' } : undefined}
            >
              {c.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ─────────────────────────────────────────────
// Particles — gentle upward motes + rare petals
// ─────────────────────────────────────────────
function Particles({ area, count = 55, petals = 4 }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = area.w * dpr;
    canvas.height = area.h * dpr;
    canvas.style.width = area.w + 'px';
    canvas.style.height = area.h + 'px';
    ctx.scale(dpr, dpr);

    const motes = Array.from({ length: count }, () => ({
      x: Math.random() * area.w,
      y: Math.random() * area.h,
      r: 0.5 + Math.random() * 1.6,
      vx: (Math.random() - 0.5) * 0.12,
      vy: -0.06 - Math.random() * 0.18,
      life: Math.random(),
      lifeSpeed: 0.0015 + Math.random() * 0.003,
    }));
    const petalList = Array.from({ length: petals }, () => ({
      x: Math.random() * area.w,
      y: Math.random() * area.h,
      vx: -0.15 - Math.random() * 0.15,
      vy: 0.25 + Math.random() * 0.15,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.02,
      size: 3 + Math.random() * 2.5,
    }));

    let raf;
    const tick = () => {
      ctx.clearRect(0, 0, area.w, area.h);
      // motes
      for (const m of motes) {
        m.x += m.vx;
        m.y += m.vy;
        m.life += m.lifeSpeed;
        if (m.y < -5) { m.y = area.h + 5; m.x = Math.random() * area.w; m.life = 0; }
        const alpha = Math.max(0, Math.sin(m.life * Math.PI)) * 0.8;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,210,160,${alpha.toFixed(2)})`;
        ctx.shadowBlur = 6;
        ctx.shadowColor = 'rgba(255,200,140,0.9)';
        ctx.fill();
      }
      // petals
      ctx.shadowBlur = 0;
      for (const p of petalList) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        if (p.y > area.h + 10 || p.x < -10) {
          p.x = area.w + 10;
          p.y = -10 - Math.random() * 50;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = 'rgba(240,220,200,0.55)';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [count, petals, area.w, area.h]);
  return <canvas ref={ref} style={{ display: 'block' }} />;
}

// ─────────────────────────────────────────────
// Intro curtain — 3 phases: black → title fade in → fade out
// ─────────────────────────────────────────────
function IntroCurtain({ onDone }) {
  const [phase, setPhase] = useState(0); // 0=black, 1=title in, 2=out, 3=gone
  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 700);
    const t2 = setTimeout(() => setPhase(2), 3400);
    const t3 = setTimeout(() => { setPhase(3); onDone && onDone(); }, 4700);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);
  if (phase >= 3) return null;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: '#000',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: phase === 2 ? 0 : 1,
        transition: 'opacity 1.3s ease',
        pointerEvents: phase === 2 ? 'none' : 'auto',
      }}
    >
      <div
        style={{
          textAlign: 'center',
          opacity: phase === 1 ? 1 : 0,
          transition: 'opacity 1.4s ease',
          fontFamily: "'Noto Serif SC', serif",
          color: '#e8d9b8',
        }}
      >
        <div style={{ fontSize: 11, letterSpacing: '0.6em', color: 'rgba(232,217,184,0.55)', marginBottom: 24 }}>
          黄 泉 路
        </div>
        <div style={{ fontSize: 34, letterSpacing: '0.3em', fontWeight: 300 }}>
          古槐树下
        </div>
        <div style={{
          width: 40, height: 1, background: 'rgba(232,217,184,0.35)',
          margin: '28px auto 0'
        }} />
        <div style={{ fontSize: 10, color: 'rgba(232,217,184,0.4)', marginTop: 20, letterSpacing: '0.3em' }}>
          第 三 章
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Typing indicator (iMessage-style dots)
// ─────────────────────────────────────────────
function TypingDots({ color = '#ede6d6' }) {
  const dotStyle = (delay) => ({
    width: 5, height: 5, borderRadius: '50%',
    background: color,
    animation: `typing-pulse 1.2s ${delay}s infinite ease-in-out`,
  });
  return (
    <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', opacity: 0.7 }}>
      <span style={dotStyle(0)} />
      <span style={dotStyle(0.18)} />
      <span style={dotStyle(0.36)} />
    </div>
  );
}

// ─────────────────────────────────────────────
// Main GameScene
// ─────────────────────────────────────────────
function GameScene({ tweaks }) {
  const [introDone, setIntroDone] = useState(false);
  const [messages, setMessages] = useState(() => [...window.OPENING_LINES]);
  const [streaming, setStreaming] = useState(null); // { text, echoId, glow, action } live chunk
  const [waiting, setWaiting] = useState(false); // first-token latency indicator
  const [personaState, setPersonaState] = useState(() => ({ ...window.INITIAL_PERSONA_STATE, 现身: true }));
  const [activeEcho, setActiveEcho] = useState(null);
  const [edgeGlow, setEdgeGlow] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const abortRef = useRef(null);
  const scrollRef = useRef(null);

  const fontSize = tweaks.fontSize;
  const authorView = tweaks.mode === 'author';
  const devMode = tweaks.showDevBadges;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length, streaming?.text?.length, waiting]);

  // Forced echo (Tweaks button)
  useEffect(() => {
    if (tweaks.forceEchoTick > 0) {
      const echoReplies = window.LINWANTANG_SCRIPTED.filter(r => r.echoId);
      const pick = echoReplies[Math.floor(Math.random() * echoReplies.length)];
      setMessages(m => [...m, { speaker: 'linwantang', text: pick.text, action: pick.action, echoId: pick.echoId, glow: true }]);
      triggerEcho(pick.echoId);
    }
  }, [tweaks.forceEchoTick]);

  const triggerEcho = (id) => {
    setActiveEcho(id);
    setEdgeGlow(true);
    setTimeout(() => setActiveEcho(null), 3400);
    setTimeout(() => setEdgeGlow(false), 2400);
  };

  const handleSend = async () => {
    const text = inputValue.trim();
    if (!text || streaming || waiting) return;
    setInputValue('');
    setMessages(m => [...m, { speaker: 'you', text }]);
    setWaiting(true);

    const worldEcho = window.loadWorldEcho();
    const { prompt, sampledEchoes, config } = window.buildPrompt('linwantang', personaState, worldEcho);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    let liveText = '';
    let liveMeta = {};
    await window.runStreamingChat({
      systemPrompt: prompt,
      userText: text,
      personaId: 'linwantang',
      config,
      signal: ctrl.signal,
      onToken: (tok) => {
        if (waiting) setWaiting(false);
        liveText += tok;
        setWaiting(false);
        setStreaming(prev => ({ ...(prev || {}), text: liveText, echoId: liveMeta.echoId, action: liveMeta.action, glow: liveMeta.glow }));
      },
      onDone: ({ fullText, meta }) => {
        liveMeta = meta;
        const persona = window.PERSONAS.linwantang;
        const check = window.checkOutput(fullText, persona.blacklist);
        const finalMsg = {
          speaker: 'linwantang',
          text: fullText,
          action: meta.action,
          echoId: meta.echoId,
          glow: meta.glow,
          flagged: !check.ok,
          flaggedWords: check.hits,
        };
        setMessages(m => [...m, finalMsg]);
        setStreaming(null);
        setWaiting(false);
        setPersonaState(s => ({ ...s, 对话轮次: s.对话轮次 + 1 }));
        if (meta.echoId) triggerEcho(meta.echoId);
      },
      onError: ({ reason, fullText }) => {
        if (reason === 'aborted' && fullText) {
          setMessages(m => [...m, { speaker: 'linwantang', text: fullText + '——', action: '〔被打断〕', aborted: true }]);
        }
        setStreaming(null);
        setWaiting(false);
      },
    });

    // Also add the opening line for the streamed response as it arrives — show it inline under "streaming"
    abortRef.current = null;
  };

  const handleAbort = () => {
    if (abortRef.current) abortRef.current.abort();
  };

  // Update streaming block while tokens flow
  useEffect(() => {
    // Attach the live streaming message to the UI tail by pushing it as pseudo-message
    // via separate render branch below. Nothing to do in the effect — kept here in case
    // you want to checkpoint into history for replay.
  }, [streaming?.text]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: '#07080c',
        color: '#ece3d0',
        fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
        fontSize: fontSize,
        lineHeight: 1.85,
        overflow: 'hidden',
      }}
    >
      <style>{`
        @keyframes typing-pulse {
          0%,60%,100% { opacity: 0.25; transform: translateY(0); }
          30% { opacity: 1; transform: translateY(-2px); }
        }
        @keyframes caret-blink { 50% { opacity: 0; } }
        .ln-caret::after {
          content: '▍';
          display: inline-block;
          color: oklch(0.82 0.09 68);
          margin-left: 2px;
          animation: caret-blink 0.85s step-end infinite;
        }
      `}</style>

      {/* Vignette */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at center, rgba(255,200,120,0.04) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.75) 100%)',
        pointerEvents: 'none',
      }} />

      {/* Warm edge glow on echo */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(255,190,110,0.18) 100%)',
        opacity: edgeGlow ? 1 : 0,
        transition: 'opacity 1.1s ease',
        pointerEvents: 'none',
        mixBlendMode: 'screen',
      }} />

      {/* Tree */}
      <div style={{
        position: 'absolute', left: '50%', top: '40%',
        transform: 'translate(-50%, -15%) scale(1.1)',
        transformOrigin: 'center top', pointerEvents: 'none',
      }}>
        <HuaiTree width={900} height={520} opacity={0.45} glowCarvings={activeEcho ? [activeEcho] : []} />
      </div>

      {/* Particles */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: 'screen' }}>
        <Particles area={{ w: 1400, h: 900 }} count={60} petals={5} />
      </div>

      {/* Top bar */}
      <div style={{
        position: 'absolute', top: 22, left: 32, right: 32,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11, color: 'rgba(236,227,208,0.5)',
        letterSpacing: '0.14em', pointerEvents: 'none', zIndex: 2,
      }}>
        <span>黄泉路 · 古槐树下</span>
        <span>第 {personaState.对话轮次} 轮</span>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        className="game-scroll"
        style={{
          position: 'absolute',
          left: '50%', bottom: 120,
          transform: 'translateX(-50%)',
          width: 'min(680px, calc(100% - 80px))',
          maxHeight: 'calc(100% - 220px)',
          overflowY: 'auto',
          zIndex: 3,
          paddingTop: 40,
          maskImage: 'linear-gradient(180deg, transparent 0, #000 48px, #000 100%)',
          WebkitMaskImage: 'linear-gradient(180deg, transparent 0, #000 48px, #000 100%)',
        }}
      >
        {messages.map((m, i) => (
          <MessageBlock key={i} msg={m} authorView={authorView} fontSize={fontSize} />
        ))}

        {/* Live streaming block */}
        {streaming && (
          <StreamingBlock streaming={streaming} fontSize={fontSize} />
        )}

        {/* Waiting for first token */}
        {waiting && (
          <div style={{ margin: '18px 0' }}>
            <div style={{ color: 'oklch(0.82 0.09 68)', fontSize: '0.78em', marginBottom: 6, letterSpacing: '0.18em' }}>
              林晚棠
            </div>
            <TypingDots color="#ece3d0" />
          </div>
        )}
      </div>

      {/* Input */}
      <div style={{
        position: 'absolute',
        left: '50%', bottom: 32,
        transform: 'translateX(-50%)',
        width: 'min(680px, calc(100% - 80px))',
        zIndex: 4,
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '14px 18px',
          background: 'rgba(10,10,12,0.7)',
          border: '1px solid rgba(236,227,208,0.18)',
          borderRadius: 2,
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
        }}>
          <span style={{ color: 'rgba(236,227,208,0.5)', fontSize: fontSize * 0.85 }}>
            你：
          </span>
          <input
            type="text"
            value={inputValue}
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder="说点什么，或什么也不说……"
            disabled={!!streaming || waiting}
            style={{
              flex: 1, background: 'transparent', border: 'none', outline: 'none',
              color: '#ece3d0',
              fontFamily: "'Noto Serif SC', serif",
              fontSize: fontSize,
            }}
          />
          {(streaming || waiting) ? (
            <button
              onClick={handleAbort}
              style={{
                background: 'transparent',
                border: '1px solid #ff7a8a',
                color: '#ff7a8a',
                padding: '5px 14px',
                fontFamily: "'Noto Serif SC', serif",
                fontSize: fontSize * 0.82,
                cursor: 'pointer',
                borderRadius: 2,
                letterSpacing: '0.12em',
              }}
            >
              打断
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!inputValue.trim()}
              style={{
                background: 'transparent',
                border: '1px solid oklch(0.82 0.09 68)',
                color: 'oklch(0.82 0.09 68)',
                padding: '5px 14px',
                fontFamily: "'Noto Serif SC', serif",
                fontSize: fontSize * 0.82,
                cursor: inputValue.trim() ? 'pointer' : 'not-allowed',
                opacity: inputValue.trim() ? 1 : 0.4,
                borderRadius: 2,
                letterSpacing: '0.12em',
              }}
            >
              开口
            </button>
          )}
        </div>

        {devMode && (
          <div style={{
            marginTop: 8,
            padding: '6px 10px',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 10,
            color: 'rgba(160,180,200,0.7)',
            background: 'rgba(20,25,35,0.6)',
            border: '1px solid rgba(80,100,140,0.3)',
            borderRadius: 2,
            display: 'flex', gap: 16, flexWrap: 'wrap',
          }}>
            <span>PersonaState:</span>
            {Object.entries(personaState).map(([k, v]) => (
              <span key={k} style={{ color: 'rgba(180,210,255,0.9)' }}>
                {k}=<span style={{ color: '#c5a3ff' }}>{String(v)}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Author-mode echo card */}
      {authorView && activeEcho && <AuthorEchoCard echoId={activeEcho} />}
      {authorView && (
        <div style={{
          position: 'absolute', top: 22, left: '50%', transform: 'translateX(-50%)',
          padding: '4px 12px',
          background: 'rgba(120,80,220,0.15)',
          border: '1px solid rgba(160,120,255,0.4)',
          color: '#d4bfff',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 10, letterSpacing: '0.18em',
          borderRadius: 2, zIndex: 5,
        }}>
          AUTHOR MODE
        </div>
      )}

      {/* Intro curtain last so it sits on top */}
      {!introDone && <IntroCurtain onDone={() => setIntroDone(true)} />}
    </div>
  );
}

function MessageBlock({ msg, authorView, fontSize }) {
  if (msg.speaker === 'narrator') {
    return (
      <div style={{
        textAlign: 'center', color: 'rgba(236,227,208,0.5)',
        fontStyle: 'italic', margin: '18px 0', fontSize: '0.9em',
      }}>
        {msg.text}
      </div>
    );
  }
  if (msg.speaker === 'you') {
    return (
      <div style={{ margin: '14px 0', textAlign: 'right' }}>
        <div style={{ color: 'rgba(236,227,208,0.5)', fontSize: '0.75em', marginBottom: 4, letterSpacing: '0.12em' }}>
          你
        </div>
        <div style={{ color: '#ece3d0', opacity: 0.85 }}>{msg.text}</div>
      </div>
    );
  }
  const glowStyle = msg.glow
    ? { color: 'oklch(0.9 0.12 68)', textShadow: '0 0 12px rgba(255,200,120,0.6), 0 0 3px rgba(255,200,120,0.9)' }
    : { color: '#ece3d0' };
  return (
    <div style={{ margin: '18px 0', position: 'relative' }}>
      <div style={{ color: 'oklch(0.82 0.09 68)', fontSize: '0.78em', marginBottom: 6, letterSpacing: '0.18em' }}>
        林晚棠
      </div>
      {msg.action && (
        <div style={{ color: 'rgba(236,227,208,0.5)', fontStyle: 'italic', fontSize: '0.82em', marginBottom: 4 }}>
          〔{msg.action}{msg.aborted ? '' : ''}〕
        </div>
      )}
      <div style={{ ...glowStyle, whiteSpace: 'pre-wrap' }}>{msg.text}</div>
      {authorView && msg.echoId && (
        <div style={{
          marginTop: 10, padding: '8px 12px',
          background: 'rgba(120,80,220,0.1)',
          borderLeft: '2px solid rgba(160,120,255,0.6)',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 10, color: 'rgba(200,180,240,0.85)',
          letterSpacing: '0.02em', lineHeight: 1.5,
        }}>
          <div style={{ color: '#b490ff', marginBottom: 2, fontSize: 9, letterSpacing: '0.15em' }}>
            ↳ ECHO · {msg.echoId}
          </div>
          {getEchoText(msg.echoId)}
        </div>
      )}
      {authorView && msg.flagged && (
        <div style={{
          marginTop: 8, padding: '6px 10px',
          background: 'rgba(255,122,138,0.08)',
          borderLeft: '2px solid rgba(255,122,138,0.5)',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 10, color: '#ffb3be',
        }}>
          ⚠ BLACKLIST HIT · {msg.flaggedWords.join(' · ')}
        </div>
      )}
    </div>
  );
}

function StreamingBlock({ streaming, fontSize }) {
  const glowStyle = streaming.glow
    ? { color: 'oklch(0.9 0.12 68)', textShadow: '0 0 12px rgba(255,200,120,0.6)' }
    : { color: '#ece3d0' };
  return (
    <div style={{ margin: '18px 0', position: 'relative' }}>
      <div style={{ color: 'oklch(0.82 0.09 68)', fontSize: '0.78em', marginBottom: 6, letterSpacing: '0.18em' }}>
        林晚棠
      </div>
      {streaming.action && (
        <div style={{ color: 'rgba(236,227,208,0.5)', fontStyle: 'italic', fontSize: '0.82em', marginBottom: 4 }}>
          〔{streaming.action}〕
        </div>
      )}
      <div style={{ ...glowStyle, whiteSpace: 'pre-wrap' }} className="ln-caret">
        {streaming.text}
      </div>
    </div>
  );
}

function getEchoText(id) {
  const e = window.loadWorldEcho().find(x => x.id === id) || window.INITIAL_WORLD_ECHO.find(x => x.id === id);
  return e ? `${e.type} · ${e.text}` : id;
}

function AuthorEchoCard({ echoId }) {
  const echo = window.loadWorldEcho().find(e => e.id === echoId) || window.INITIAL_WORLD_ECHO.find(e => e.id === echoId);
  if (!echo) return null;
  return (
    <div style={{
      position: 'absolute', right: 24, top: 80, width: 240, padding: 14,
      background: 'rgba(18,14,28,0.92)',
      border: '1px solid rgba(160,120,255,0.45)',
      borderRadius: 3, color: '#d4bfff',
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 10.5, lineHeight: 1.55, letterSpacing: '0.02em',
      boxShadow: '0 8px 32px rgba(80,30,160,0.4)',
      zIndex: 6,
    }}>
      <div style={{ fontSize: 9, letterSpacing: '0.18em', color: '#a080ff', marginBottom: 8 }}>
        ECHO TRIGGERED · {echo.id}
      </div>
      <div style={{ color: '#ffb870', fontSize: 11, marginBottom: 6 }}>「{echo.text}」</div>
      <div style={{ color: 'rgba(200,180,240,0.7)' }}>
        type = {echo.type}<br />
        from turn = {echo.turn}<br />
        — {echo.note}
      </div>
    </div>
  );
}

Object.assign(window, { GameScene });
