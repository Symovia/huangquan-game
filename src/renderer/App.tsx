import React, { useEffect, useState } from 'react';
import { LocationView } from './LocationView';
import { AuthorPanel } from './AuthorPanel';
import { invalidatePersonaCache } from '@/llm/DialogueEngine';
import { invalidateWorldCache } from '@/llm/SystemPromptBuilder';
import { useEchoStore } from '@/state/WorldEcho';
import { usePersonaStore } from '@/state/PersonaState';
import { useSettingsStore } from '@/state/Settings';
import { useGameStore } from '@/state/Game';
import { LOCATIONS } from '@/world/locations';
import { STRINGS } from '@/i18n/strings';

import { bridge } from '@/lib/bridge';

export const App: React.FC = () => {
  const [authorOpen, setAuthorOpen] = useState(false);
  const [authorMode, setAuthorMode] = useState(false);
  const loadEcho = useEchoStore(s => s.load);
  const bumpRun = useEchoStore(s => s.bumpRun);
  const clearEchoes = useEchoStore(s => s.clearEchoes);
  const persistEcho = useEchoStore(s => s.persist);
  const resetPersonas = usePersonaStore(s => s.resetAll);
  const resetGame = useGameStore(s => s.reset);
  const cur = useGameStore(s => s.currentLocation);
  const visited = useGameStore(s => s.visited);
  const activeNpcId = useGameStore(s => s.activeNpcId);
  const locale = useSettingsStore(s => s.locale);
  const S = STRINGS[locale];

  useEffect(() => {
    (async () => {
      await loadEcho();
      bumpRun();
      await persistEcho();
      setAuthorMode(await bridge.authorMode());
      try {
        const res = await bridge.listModels();
        if (Array.isArray(res) && res.length > 0) {
          const stored = useSettingsStore.getState().selectedModel;
          if (!res.find((m: any) => m.name === stored)) {
            const sorted = [...res].sort((a: any, b: any) => (b.size ?? 0) - (a.size ?? 0));
            useSettingsStore.getState().setModel(sorted[0].name);
          }
        }
      } catch { /* ollama not ready */ }
    })();
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        setAuthorOpen(o => !o);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const newRun = async () => {
    // 新一轮 = 全部重读：把世界设定 / NPC base / NPC rules 三层缓存全部清掉，
    // 这样作者在文件系统直接改了 world.zh.txt 或某个 base.zh.txt，下一轮立刻生效。
    invalidateWorldCache();
    invalidatePersonaCache();
    resetPersonas();
    resetGame();
    clearEchoes();   // 跨轮回响（刻字/梦境/八卦）一并清空，回到完全空白
    bumpRun();
    await persistEcho();
  };

  return (
    <div style={{ display: 'flex', height: '100vh' }}>
      <aside className="sidebar">
        <h1 className="sidebar-title">{S.appTitle}</h1>
        <p className="sidebar-subtitle">{S.appSubtitle}</p>

        <div style={{ marginTop: 16, marginBottom: 8, fontSize: 12, opacity: 0.5, letterSpacing: 2 }}>当前位置</div>
        <div style={{ fontSize: 15, color: '#d8d4c8', marginBottom: 4 }}>{LOCATIONS[cur].title}</div>
        <div style={{ fontSize: 12, opacity: 0.55, marginBottom: 16 }}>{LOCATIONS[cur].zone}</div>

        <div style={{ fontSize: 12, opacity: 0.5, letterSpacing: 2, marginBottom: 6 }}>足迹</div>
        {(Object.keys(LOCATIONS) as Array<keyof typeof LOCATIONS>).map(id => (
          <div key={id} style={{
            fontSize: 12,
            opacity: visited[id] ? (id === cur ? 1 : 0.55) : 0.2,
            color: id === cur ? '#d8b466' : '#d8d4c8',
            padding: '2px 0'
          }}>
            {visited[id] ? (id === cur ? '◆ ' : '· ') : '○ '}{LOCATIONS[id].title}
          </div>
        ))}

        <hr className="divider" />
        <button onClick={newRun} className="action-btn">{S.newRun}</button>
        {authorMode && (
          <button onClick={() => setAuthorOpen(o => !o)} className="action-btn secondary">
            {S.authorPanel}
          </button>
        )}
      </aside>

      <main className="scene" data-npc={activeNpcId ?? cur} style={{ flex: 1 }}>
        <LocationView />
        {authorOpen && authorMode && <AuthorPanel onClose={() => setAuthorOpen(false)} />}
      </main>
    </div>
  );
};
