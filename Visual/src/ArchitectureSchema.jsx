// Architecture schema — text-only diagram describing frontend ↔ backend ↔ filesystem
// Rendered as a styled React component. Pure presentation, no state.

function ArchitectureSchema() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: '#0f1117',
        color: '#d4d8e0',
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11.5,
        lineHeight: 1.65,
        padding: '36px 48px',
        boxSizing: 'border-box',
        overflowY: 'auto',
      }}
    >
      <div style={{ color: '#7b8eff', letterSpacing: '0.18em', fontSize: 10, marginBottom: 4 }}>
        HUANGQUAN / 妻子LLM
      </div>
      <div style={{ color: '#ece3d0', fontSize: 22, letterSpacing: '0.04em', marginBottom: 8, fontFamily: "'Inter', sans-serif", fontWeight: 500 }}>
        运行架构
      </div>
      <div style={{ color: '#8088a0', fontSize: 11, marginBottom: 32 }}>
        Electron 主进程 + 渲染进程 · Ollama 本地服务 · 文件系统持久化
      </div>

      <Diagram />

      <div style={{ marginTop: 44, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32 }}>
        <Column
          title="对话请求生命周期"
          steps={[
            '1. 玩家在输入框按 Enter',
            '2. SystemPromptBuilder 从 PersonaRegistry 读取当前 persona',
            '   + 从 PersonaState 读本轮状态 + 从 WorldEcho 采样 2-3 条 echo',
            '3. OllamaClient.runStreamingChat({...}, signal)',
            '4. Ollama 流式返回 NDJSON，onToken 逐片到达',
            '5. UI 渲染为打字机效果，caret 闪烁',
            '6. OutputGuard 检查完整输出命中黑名单则标记 flagged',
            '7. SessionLog.append({user, response, meta})',
            '8. PersonaState.对话轮次 += 1',
          ]}
        />
        <Column
          title="跨轮记忆生命周期"
          steps={[
            '1. 结局触发 → EchoWriter.writeRunEndEchoes(runSummary)',
            '2. 抽取 top 2 关键词 → carvings',
            '   · 结局情绪 → dream',
            '   · 她最重的未竟句 → unfinished',
            '3. 写入 userData/echo.json（FIFO cap 20）',
            '4. 下一次游戏开始：',
            '   · PersonaState 完全重置为初始值',
            '   · WorldEcho 保持，成为"世界的回响"',
            '5. 新一轮第一次对话：SystemPromptBuilder 采样 echo',
            '   → 林晚棠说"我好像梦到过……"',
          ]}
        />
      </div>

      <div style={{ marginTop: 36 }}>
        <ColumnTitle>切换到真后端的唯一改动点</ColumnTitle>
        <pre style={codeBoxStyle}>
{`// src/llm/OllamaClient.ts
// 当前为 mock —— 替换 runStreamingChat 的实现即可

export async function runStreamingChat({ systemPrompt, userText, config, signal, onToken, onDone, onError }) {
  const res = await fetch('http://localhost:11434/api/chat', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'qwen2.5:7b-instruct-q4_K_M',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: userText },
      ],
      stream: true,
      options: { temperature: config.temperature, top_p: config.top_p },
    }),
  });

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', full = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\\n'); buf = lines.pop();
    for (const line of lines) {
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.message?.content) { full += j.message.content; onToken(j.message.content); }
      if (j.done) onDone({ fullText: full, meta: j });
    }
  }
}`}
        </pre>
      </div>

      <div style={{ marginTop: 36 }}>
        <ColumnTitle>文件结构（建议）</ColumnTitle>
        <pre style={{ ...codeBoxStyle, fontSize: 10.5 }}>
{`HuangquanGame/
├─ electron/
│  ├─ main.ts                 ← spawn ollama serve, IPC 路由
│  └─ preload.ts              ← window.huangquan bridge
├─ src/
│  ├─ llm/
│  │  ├─ OllamaClient.ts         ← fetch + NDJSON 流 + AbortController
│  │  ├─ SystemPromptBuilder.ts  ← 采样 echo，拼 prompt
│  │  ├─ OutputGuard.ts          ← 黑名单正则 + 重试 + fallback
│  │  └─ personas/
│  │     ├─ linwantang/{base.txt, rules.txt, config.ts}
│  │     ├─ wuchang/…
│  │     ├─ smuggler/…
│  │     ├─ laozhang/…
│  │     ├─ maihuapo/…
│  │     └─ xiaoyuan/…
│  ├─ state/
│  │  ├─ PersonaState.ts          ← 每轮重置（Zustand store）
│  │  └─ WorldEcho.ts             ← IPC 读写 userData/echo.json
│  ├─ ending/
│  │  └─ EchoWriter.ts            ← 结局触发时抽取 echo 写回
│  ├─ author/
│  │  ├─ AuthorPanel.tsx          ← Ctrl+Shift+A
│  │  ├─ PersonaRegistry.ts       ← chokidar 监听 personas/
│  │  ├─ SessionLog.ts            ← jsonl 日志
│  │  └─ EchoEditor.tsx
│  └─ scenes/
│     └─ WifeScene.tsx            ← 本原型的 GameScene 迁移版
├─ resources/
│  └─ runtime/
│     └─ ollama-setup.ps1
├─ userData/                     ← 运行时创建
│  ├─ echo.json
│  └─ sessions/*.log.jsonl
└─ scripts/
   └─ postbuild-copy-portable.js`}
        </pre>
      </div>

      <div style={{ marginTop: 36 }}>
        <ColumnTitle>本原型 ↔ 真后端 对照</ColumnTitle>
        <MappingTable />
      </div>

      <div style={{ marginTop: 36, color: '#5c6477', fontSize: 10 }}>
        // 本原型用 localStorage 键 <span style={{ color: '#ffb870' }}>huangquan.worldEcho.v1</span> 代替 userData/echo.json
        <br />
        // 用 setTimeout-tokenize 代替 Ollama 流式 · 接口形状、回调顺序、abort 行为与真实一致
      </div>
    </div>
  );
}

function Diagram() {
  const box = (title, sub, color = '#7b8eff', bg = 'rgba(123,142,255,0.08)') => (
    <div
      style={{
        border: `1px solid ${color}`,
        background: bg,
        padding: '12px 16px',
        borderRadius: 3,
        textAlign: 'center',
        minWidth: 160,
      }}
    >
      <div style={{ color, fontSize: 11, letterSpacing: '0.1em' }}>{title}</div>
      {sub && <div style={{ color: '#8088a0', fontSize: 9.5, marginTop: 4 }}>{sub}</div>}
    </div>
  );

  const arrow = (label, vert = false) => (
    <div
      style={{
        color: '#5c6477',
        fontSize: 10,
        textAlign: 'center',
        whiteSpace: 'nowrap',
        padding: vert ? '4px 0' : '0 8px',
      }}
    >
      {vert ? '↕' : '↔'} {label}
    </div>
  );

  return (
    <div style={{
      background: '#161922',
      border: '1px solid #252a36',
      borderRadius: 4,
      padding: 28,
    }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto 1fr', alignItems: 'center', gap: 4 }}>
        {/* Column 1: UI */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {box('GameScene.tsx', '输入 · 打字机 · caret')}
          {box('AuthorPanel.tsx', 'Ctrl+Shift+A', '#c89bff', 'rgba(200,155,255,0.08)')}
        </div>

        {arrow('调用')}

        {/* Column 2: core layer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {box('SystemPromptBuilder', '采样 echo · 拼 prompt', '#ffb870', 'rgba(255,184,112,0.08)')}
          {box('OllamaClient', 'fetch stream · AbortController', '#ffb870', 'rgba(255,184,112,0.08)')}
          {box('OutputGuard', '黑名单 · 重试 · fallback', '#ffb870', 'rgba(255,184,112,0.08)')}
          {box('EchoWriter', '结局抽取 · FIFO', '#ffb870', 'rgba(255,184,112,0.08)')}
        </div>

        {arrow('HTTP / IPC')}

        {/* Column 3: external */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {box('Ollama 服务', '127.0.0.1:11434', '#7fe0a8', 'rgba(127,224,168,0.08)')}
          {box('userData/echo.json', 'JSON · FIFO 20', '#7fe0a8', 'rgba(127,224,168,0.08)')}
          {box('sessions/*.jsonl', '请求日志 · 可回放', '#7fe0a8', 'rgba(127,224,168,0.08)')}
          {box('personas/*.txt', 'chokidar 监听', '#7fe0a8', 'rgba(127,224,168,0.08)')}
        </div>
      </div>
      <div style={{ marginTop: 16, color: '#5c6477', fontSize: 10, textAlign: 'center' }}>
        ↑ 所有跨进程通信经 Electron preload bridge · 渲染进程无文件系统直访权
      </div>
    </div>
  );
}

const codeBoxStyle = {
  background: '#161922',
  border: '1px solid #252a36',
  padding: 16,
  borderRadius: 3,
  color: '#d4d8e0',
  fontSize: 10.5,
  lineHeight: 1.7,
  margin: 0,
  whiteSpace: 'pre',
  overflowX: 'auto',
};

function Column({ title, steps }) {
  return (
    <div>
      <ColumnTitle>{title}</ColumnTitle>
      <div style={{
        background: '#161922', border: '1px solid #252a36',
        padding: 16, borderRadius: 3, color: '#d4d8e0',
      }}>
        {steps.map((s, i) => (
          <div key={i} style={{ marginBottom: 4, fontSize: 10.5, color: s.startsWith('   ') ? '#8088a0' : '#d4d8e0' }}>
            {s}
          </div>
        ))}
      </div>
    </div>
  );
}

function ColumnTitle({ children }) {
  return (
    <div style={{ color: '#7b8eff', letterSpacing: '0.14em', fontSize: 10, marginBottom: 10 }}>
      ▸ {children}
    </div>
  );
}

function MappingTable() {
  const rows = [
    ['本原型', '真后端', 'swap point'],
    ['setTimeout tokenize', 'fetch stream NDJSON', 'OllamaClient.runStreamingChat'],
    ['localStorage "huangquan.worldEcho.v1"', 'userData/echo.json', 'WorldEcho.load/save'],
    ['window.PERSONAS（内存对象）', 'personas/*/base.txt + rules.txt', 'PersonaRegistry + chokidar'],
    ['内存 SESSION_LOG 数组', 'userData/sessions/*.log.jsonl', 'SessionLog.append'],
    ['scripted getReply() 字典', 'Qwen2.5-7B-Instruct-Q4_K_M', 'llama.cpp · Ollama'],
    ['window.parent.postMessage tweaks', 'Electron IPC + AuthorPanel', 'preload bridge'],
  ];
  return (
    <div style={{
      background: '#161922', border: '1px solid #252a36', borderRadius: 3,
      overflow: 'hidden',
    }}>
      {rows.map((r, i) => (
        <div
          key={i}
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            borderBottom: i === rows.length - 1 ? 'none' : '1px solid #252a36',
            padding: '10px 16px',
            fontSize: 10.5,
            background: i === 0 ? '#1c2029' : 'transparent',
            color: i === 0 ? '#7b8eff' : '#d4d8e0',
            letterSpacing: i === 0 ? '0.1em' : 'normal',
          }}
        >
          <div>{r[0]}</div>
          <div>{r[1]}</div>
          <div style={{ color: i === 0 ? '#7b8eff' : '#8088a0' }}>{r[2]}</div>
        </div>
      ))}
    </div>
  );
}

Object.assign(window, { ArchitectureSchema });
