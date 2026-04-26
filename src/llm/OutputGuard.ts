import type { Locale } from '@/i18n/strings';

export interface GuardResult {
  ok: boolean;
  matched?: string;
}

export const BLACKLIST_ZH: RegExp[] = [
  /上(一)?(次|轮|回|局)/,
  /之前你(说|问|提|讲)过/,
  /重(新|来)(一次|玩)/,
  /又(一次|见面|来了)/,
  /再玩一(次|遍|局)/,
  /\bAI\b/i,
  /人工智能/,
  /(游戏|程序|代码|模型|提示词|prompt)/i,
  /大语言模型|LLM/i,
  /第(二|三|四|五|\d+)轮/,
  /存档|读档|重开/
];

export const BLACKLIST_EN: RegExp[] = [
  /\blast (time|turn|round|run|playthrough)\b/i,
  /\byou (said|asked|told me) (that )?before\b/i,
  /\bagain(?:\s+this time)?\b/i,
  /\brestart|replay|reset the (game|run)\b/i,
  /\bAI\b/,
  /\bartificial intelligence\b/i,
  /\b(game|program|code|model|prompt|simulation)\b/i,
  /\bLLM|large language model\b/i,
  /\b(second|third|fourth|fifth|\d+(?:st|nd|rd|th))\s+(run|round|turn|playthrough)\b/i,
  /\bsave (file|slot)|load (save|slot)\b/i
];

export function checkOutput(text: string, extra: RegExp[] = [], locale: Locale = 'zh'): GuardResult {
  const base = locale === 'en' ? BLACKLIST_EN : BLACKLIST_ZH;
  const all = [...base, ...extra];
  for (const rx of all) {
    const m = text.match(rx);
    if (m) return { ok: false, matched: m[0] };
  }
  return { ok: true };
}

export const FALLBACK_LINES: Record<Locale, Record<string, string[]>> = {
  zh: {
    linwantang: ['……你在说什么？', '我只是有点冷。', '风把话吹散了，我没听清。'],
    wuchang:    ['……', '路还在走。'],
    smuggler:   ['公平交易，童叟无欺——不过这话我今天说过几遍了？记不清了。', '我……想想。', '记得的东西，又少了一点。'],
    _default:   ['……']
  },
  en: {
    linwantang: ['...what are you saying?', 'I am only a little cold.', 'The wind scattered the words. I could not catch them.'],
    wuchang:    ['...', 'The road keeps walking.'],
    smuggler:   ['A fair trade, no cheating — though how many times have I said that today? I cannot tell.', 'I... let me think.', 'Something I remembered is a little less now.'],
    _default:   ['...']
  }
};

export function fallback(npcId: string, locale: Locale = 'zh'): string {
  const table = FALLBACK_LINES[locale] ?? FALLBACK_LINES.zh;
  const pool = table[npcId] ?? table._default;
  return pool[Math.floor(Math.random() * pool.length)];
}
