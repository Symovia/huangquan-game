export type Locale = 'zh' | 'en';

export const STRINGS = {
  zh: {
    appTitle: '黄泉',
    appSubtitle: 'HUANGQUAN · YIN DU',
    newRun: '开 始 新 一 轮',
    authorPanel: '作者面板 · Ctrl+Shift+A',
    playerName: '沈 渡',
    inputPlaceholder: '说些什么',
    inputBusy: '……',
    send: '说',
    silentError: (msg: string) => `（此处一片寂静。${msg}）`,
    ambient: '（空气里有灰雾。）',
    authorConsole: 'AUTHOR · CONSOLE',
    save: '保存并热重载',
    saved: '已保存',
    unsaved: '未保存',
    modelSection: '模型 (Ollama)',
    refresh: '刷新',
    current: '当前',
    ollamaFail: 'Ollama 连接失败',
    locale: '语言',
    localeZh: '中文',
    localeEn: 'English',
    clearEcho: '清空 echo'
  },
  en: {
    appTitle: 'Huangquan',
    appSubtitle: 'HUANGQUAN · YIN DU',
    newRun: 'Start a new run',
    authorPanel: 'Author Panel · Ctrl+Shift+A',
    playerName: 'Shen Du',
    inputPlaceholder: 'Say something',
    inputBusy: '...',
    send: 'Speak',
    silentError: (msg: string) => `(A silence here. ${msg})`,
    ambient: '(Grey mist in the air.)',
    authorConsole: 'AUTHOR · CONSOLE',
    save: 'Save & hot reload',
    saved: 'Saved',
    unsaved: 'Unsaved',
    modelSection: 'Model (Ollama)',
    refresh: 'Refresh',
    current: 'Current',
    ollamaFail: 'Ollama connection failed',
    locale: 'Language',
    localeZh: '中文',
    localeEn: 'English',
    clearEcho: 'Clear echo'
  }
} as const;

export type StringsOf<L extends Locale> = typeof STRINGS[L];
