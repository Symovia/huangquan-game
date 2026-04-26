import { chat, ChatMessage } from './OllamaClient';
import { buildSystemPrompt } from './SystemPromptBuilder';
import { checkOutput, fallback } from './OutputGuard';
import { usePersonaStore } from '@/state/PersonaState';
import { useEchoStore } from '@/state/WorldEcho';
import { useSettingsStore } from '@/state/Settings';

import { bridge } from '@/lib/bridge';

const promptCache = new Map<string, { base: string; rules: string }>();

async function loadPersona(npcId: string, locale: 'zh' | 'en') {
  const key = `${locale}:${npcId}`;
  if (promptCache.has(key)) return promptCache.get(key)!;
  const [base, rules] = await Promise.all([
    bridge.readPersona(npcId, 'base', locale),
    bridge.readPersona(npcId, 'rules', locale)
  ]);
  const p = { base, rules };
  promptCache.set(key, p);
  return p;
}

export function invalidatePersonaCache(npcId?: string) {
  if (!npcId) { promptCache.clear(); return; }
  for (const k of Array.from(promptCache.keys())) {
    if (k.endsWith(`:${npcId}`)) promptCache.delete(k);
  }
}

export interface SpeakOptions {
  onToken?: (t: string) => void;
  temperature?: number;
  maxRetries?: number;
}

export async function speak(
  npcId: string,
  userText: string,
  opts: SpeakOptions = {}
): Promise<string> {
  const locale = useSettingsStore.getState().locale;
  const { base, rules } = await loadPersona(npcId, locale);
  const stateStore = usePersonaStore.getState();
  const state = stateStore.personas[npcId] ?? { flags: {}, history: [] };
  const echo = useEchoStore.getState().data;

  const { system, usedEchoes } = await buildSystemPrompt(base, rules, state, echo, npcId, locale);

  // 仅保留最近 4 轮对话，防止模型自我模仿导致越来越机器人
  const recentHistory = state.history.slice(-8);
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    ...recentHistory,
    { role: 'user', content: userText }
  ];

  const maxRetries = opts.maxRetries ?? 3;
  let lastText = '';
  let lastMatch = '';

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const text = await chat(messages, {
      model: useSettingsStore.getState().selectedModel,
      temperature: opts.temperature ?? 0.7,
      onToken: attempt === 0 ? opts.onToken : undefined
    });
    const check = checkOutput(text, [], locale);
    lastText = text;
    await bridge.appendLog({
      ts: Date.now(), npcId, attempt,
      user: userText, assistant: text,
      ok: check.ok, matched: check.matched,
      echoes: usedEchoes
    });
    if (check.ok) {
      stateStore.pushHistory(npcId, userText, text);
      autoRecordMemory(npcId, userText, text);
      return text;
    }
    lastMatch = check.matched ?? '';
  }

  const fb = fallback(npcId, locale);
  stateStore.pushHistory(npcId, userText, fb);
  console.warn(`[guard] ${npcId} fell back after ${maxRetries} retries, last match: ${lastMatch}`);
  return fb;
}

// 实时记忆抽取：从最近一轮 user/assistant 文本里挑出"关键事实"贴到 NPC 的便利贴上。
// 走纯规则不调 LLM——便宜、稳定、玩家无感。
const KEY_TOKENS = /(媳妇|老婆|妻子|林晚棠|晚棠|沈渡|沈工|桥|工地|保温杯|热水|戒指|火锅|追忆似水年华|扉页|建筑工人|发簪|无常|契约|签|船票|缸|轮回|忘川|小圆|老张|卖花婆|偷渡客|瘦子|古槐|树根|芮汐)/;

function autoRecordMemory(npcId: string, userText: string, assistantText: string) {
  const stateStore = usePersonaStore.getState();
  const u = userText.trim();
  const a = assistantText.trim();

  // 玩家说的：只要含关键词或长度足够（≥6 字）且不是单纯的疑问句，就记一笔。
  if (u && (KEY_TOKENS.test(u) || (u.length >= 6 && !/^[^一-龥]*[？?]?$/.test(u) && !/^(你好|嗨|嘿|喂)/.test(u)))) {
    stateStore.addMemory(npcId, `玩家说过："${u.slice(0, 40)}"`);
  }
  // 自己说的：只挑含关键剧情词的那一句，截前 40 字。避免每条 AI 回复都记。
  if (a && KEY_TOKENS.test(a)) {
    // 切到第一句结束（句号 / 问号 / 感叹号 / 中文句号），最长 50 字
    const firstSentence = a.split(/[。？！?!]/)[0].slice(0, 50);
    if (firstSentence.length >= 4) {
      stateStore.addMemory(npcId, `你刚说过："${firstSentence}"`);
    }
  }
}

// 旁白器：与 NPC 人格无关。给一段第三人称的场景白描——
// 玩家做的动作会引起的画面、声响、空气、光线、对方身上的细微变化。
// 不替任何角色说话，不解释心理，不引导剧情。
export async function narrate(
  sceneHint: string,
  actionText: string,
  opts: SpeakOptions = {}
): Promise<string> {
  const locale = useSettingsStore.getState().locale;
  const sys = locale === 'zh'
    ? [
        '你是《黄泉引渡》这部叙事的"旁白"。冷、克制、像老电影的字幕。',
        '只描写**外部场景**：画面、声响、空气、光线、物件、对方身上肉眼可见的细微变化。',
        '硬规则：',
        '- 用第三人称。不要替任何角色说话，不要写"他想……"、"她以为……"这类心理。',
        '- 不解释剧情，不预告下一步，不给玩家提示。',
        '- 一到两句，最多两行。停顿用「——」或省略号。',
        '- 不复述玩家的动作原文，写它**落在场景里**之后的那一瞬。',
        '- 没事就少写。空气、风、灰、湿，是你的常用词。'
      ].join('\n')
    : [
        'You are the narrator of Huangquan. Cold, restrained, like an old film subtitle.',
        'Describe ONLY the external scene: images, sounds, air, light, objects, visible micro-changes on the other person.',
        'Rules: third-person; no inner thoughts; no plot exposition; one to two short lines; do not echo the action verbatim — write the moment AFTER it lands.'
      ].join('\n');

  const user = locale === 'zh'
    ? `场景：${sceneHint}\n玩家刚刚做的动作："${actionText}"\n请用一两句旁白白描这一瞬。`
    : `Scene: ${sceneHint}\nThe player just did: "${actionText}"\nWrite a one or two-line narration of this moment.`;

  const messages: ChatMessage[] = [
    { role: 'system', content: sys },
    { role: 'user', content: user }
  ];
  return chat(messages, {
    model: useSettingsStore.getState().selectedModel,
    temperature: opts.temperature ?? 0.6,
    onToken: opts.onToken
  });
}
