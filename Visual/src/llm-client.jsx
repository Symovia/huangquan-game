// src/llm/OllamaClient.ts — (browser-equivalent, rewritten in JSX for the prototype)
//
// Real implementation will POST to http://localhost:11434/api/chat with
// { model, messages, stream: true, options: { temperature, top_p } }
// and consume NDJSON chunks. Each chunk: { message: { content }, done }.
// AbortController aborts the underlying fetch.
//
// In this prototype:
//   - fetch() is stubbed. We emit the scripted reply token-by-token
//     on a timer, so the UI path is identical.
//   - swap runStreamingChat() with the real fetch loop to go live.

const OLLAMA_ENDPOINT = 'http://localhost:11434/api/chat';
const OLLAMA_MODEL = 'qwen2.5:7b-instruct-q4_K_M';

// Tokenize by character for Chinese — real Ollama sends subword pieces;
// per-char gives a visually similar cadence in the mock.
function mockTokenize(text) {
  return Array.from(text);
}

/**
 * runStreamingChat({ systemPrompt, userText, personaId, config, signal, onToken, onDone, onError })
 *
 * Returns a Promise that resolves when the stream finishes or is aborted.
 * onToken(chunk) fires per token; onDone({fullText, meta}) at end.
 *
 * SWAP POINT for real backend:
 *   const res = await fetch(OLLAMA_ENDPOINT, {
 *     method: 'POST', signal,
 *     headers: {'Content-Type': 'application/json'},
 *     body: JSON.stringify({
 *       model: OLLAMA_MODEL,
 *       messages: [
 *         { role: 'system', content: systemPrompt },
 *         { role: 'user', content: userText },
 *       ],
 *       stream: true,
 *       options: { temperature: config.temperature, top_p: config.top_p },
 *     }),
 *   });
 *   const reader = res.body.getReader();
 *   const decoder = new TextDecoder();
 *   let buf = '';
 *   while (true) {
 *     const { value, done } = await reader.read();
 *     if (done) break;
 *     buf += decoder.decode(value, { stream: true });
 *     const lines = buf.split('\n'); buf = lines.pop();
 *     for (const line of lines) {
 *       if (!line) continue;
 *       const j = JSON.parse(line);
 *       if (j.message?.content) onToken(j.message.content);
 *       if (j.done) onDone({ fullText: full, meta: j });
 *     }
 *   }
 */
async function runStreamingChat({
  systemPrompt,
  userText,
  personaId,
  config,
  signal,
  onToken,
  onDone,
  onError,
}) {
  try {
    // ── MOCK LAYER ──────────────────────────────────
    const reply = window.getReply(personaId, userText);
    const tokens = mockTokenize(reply.text);
    const tokenDelayMs = 22 + Math.floor(Math.random() * 18);

    // First-token latency (network + prompt eval)
    await wait(640 + Math.random() * 380, signal);

    let full = '';
    const t0 = performance.now();
    for (let i = 0; i < tokens.length; i++) {
      if (signal?.aborted) {
        onError && onError({ reason: 'aborted', fullText: full });
        return;
      }
      full += tokens[i];
      onToken(tokens[i]);
      // Occasional brief pause (simulates punctuation / thinking chunk)
      const extra = /[。，\n—]/.test(tokens[i]) ? 120 : 0;
      await wait(tokenDelayMs + extra, signal);
    }

    const meta = {
      model: OLLAMA_MODEL,
      prompt_tokens: estimateTokens(systemPrompt + userText),
      eval_tokens: tokens.length,
      total_ms: Math.round(performance.now() - t0),
      action: reply.action,
      echoId: reply.echoId,
      glow: reply.glow,
    };
    onDone({ fullText: full, meta });
  } catch (e) {
    if (e.name === 'AbortError') {
      onError && onError({ reason: 'aborted' });
    } else {
      onError && onError({ reason: 'error', error: e });
    }
  }
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(id);
        reject(new DOMException('aborted', 'AbortError'));
      }, { once: true });
    }
  });
}

function estimateTokens(s) {
  // rough: 1 token ≈ 1.2 Chinese chars
  return Math.ceil((s || '').length / 1.2);
}

// ─────────────────────────────────────────────
// SystemPromptBuilder — samples 2-3 echoes, composes system prompt.
// Real impl reads persona base/rules from src/llm/personas/{id}/{base,rules}.txt
// ─────────────────────────────────────────────
function buildPrompt(personaId, personaState, worldEcho, options = {}) {
  const persona = window.PERSONAS[personaId];
  const sampleSize = options.sampleSize ?? 3;
  const samples = sampleEchoes(worldEcho, sampleSize);
  const prompt = window.buildSystemPrompt(persona, personaState, samples);
  return { prompt, sampledEchoes: samples, config: {
    temperature: persona.temperature,
    top_p: persona.top_p,
  }};
}

function sampleEchoes(worldEcho, n) {
  // Prefer a mix of types. Weight recent entries a bit higher.
  const pool = [...worldEcho];
  if (pool.length <= n) return pool;
  // naive weighted sample
  const sorted = [...pool].sort((a, b) => (b.turn || 0) - (a.turn || 0));
  const top = sorted.slice(0, Math.min(n + 2, sorted.length));
  const out = [];
  const seen = new Set();
  while (out.length < n && top.length) {
    const idx = Math.floor(Math.random() * top.length);
    const pick = top.splice(idx, 1)[0];
    if (!seen.has(pick.id)) {
      out.push(pick);
      seen.add(pick.id);
    }
  }
  return out;
}

// ─────────────────────────────────────────────
// OutputGuard — blacklist filter + retry
// Real impl: wraps runStreamingChat, retries up to 3 times on blacklist hit,
// falls back to handwritten lines on final failure.
// ─────────────────────────────────────────────
function checkOutput(text, blacklist) {
  const hits = [];
  for (const w of blacklist) {
    if (w && text.includes(w)) hits.push(w);
  }
  return { ok: hits.length === 0, hits };
}

// ─────────────────────────────────────────────
// EchoWriter — cross-run persistence.
// Real impl: writes to Electron app.getPath('userData')/echo.json via IPC.
// Here: localStorage.
// ─────────────────────────────────────────────
const ECHO_KEY = 'huangquan.worldEcho.v1';
const ECHO_CAP = 20;

function loadWorldEcho() {
  try {
    const raw = localStorage.getItem(ECHO_KEY);
    if (!raw) {
      // first run — seed with defaults
      const seed = [...window.INITIAL_WORLD_ECHO];
      localStorage.setItem(ECHO_KEY, JSON.stringify(seed));
      return seed;
    }
    return JSON.parse(raw);
  } catch (e) {
    return [...window.INITIAL_WORLD_ECHO];
  }
}

function saveWorldEcho(echoes) {
  // FIFO cap
  const trimmed = echoes.slice(-ECHO_CAP);
  localStorage.setItem(ECHO_KEY, JSON.stringify(trimmed));
}

// On run-end, extract 3-5 new echoes and append.
function writeRunEndEchoes(runSummary) {
  const current = loadWorldEcho();
  const newEntries = [];
  // top keywords → carvings (deduped)
  for (const kw of (runSummary.topKeywords || []).slice(0, 2)) {
    newEntries.push({
      id: 'e' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: 'carving',
      text: kw,
      turn: runSummary.turn,
      note: '本轮玩家反复说的词',
    });
  }
  // ending emotion → dream
  if (runSummary.endingEmotion) {
    newEntries.push({
      id: 'e' + Date.now() + '_d',
      type: 'dream',
      text: runSummary.endingEmotion,
      turn: runSummary.turn,
      note: '结局情绪回响',
    });
  }
  // her heaviest unfinished line
  if (runSummary.unfinished) {
    newEntries.push({
      id: 'e' + Date.now() + '_u',
      type: 'unfinished',
      text: runSummary.unfinished,
      turn: runSummary.turn,
      note: '她没说完的半句',
    });
  }
  const updated = [...current, ...newEntries];
  saveWorldEcho(updated);
  return newEntries;
}

function clearWorldEcho() {
  localStorage.removeItem(ECHO_KEY);
}

Object.assign(window, {
  runStreamingChat,
  buildPrompt,
  sampleEchoes,
  checkOutput,
  loadWorldEcho,
  saveWorldEcho,
  writeRunEndEchoes,
  clearWorldEcho,
  OLLAMA_ENDPOINT,
  OLLAMA_MODEL,
});
