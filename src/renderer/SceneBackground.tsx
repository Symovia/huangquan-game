import React, { useMemo } from 'react';

interface Props { npcId: string; }

// 每个场景对应的背景图路径——文件放 public/images/ 下，缺图就 fallback 纯 CSS 渐变
const SCENE_IMAGES: Record<string, string> = {
  main_road: '/images/main_road.png'
  // 其他场景之后按需加：smuggler_path / water_tank_path / wilderness / ancient_tree
};

/** 每个场景独立的氛围层：背景图 + 记忆碎片、光晕、场景特定元素 */
export const SceneBackground: React.FC<Props> = ({ npcId }) => {
  const particles = useMemo(() => {
    const count = npcId === 'wuchang' ? 8 : npcId === 'linwantang' ? 24 : 16;
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      delay: Math.random() * 20,
      duration: 15 + Math.random() * 25,
      size: 1 + Math.random() * 2
    }));
  }, [npcId]);

  const bgImage = SCENE_IMAGES[npcId];

  return (
    <div className="scene-bg">
      {/* 场景背景图（如果当前场景配了图）—— 放最底，低透明度让文字可读 */}
      {bgImage && <div className="scene-bg-image" style={{ backgroundImage: `url(${bgImage})` }} />}

      {/* 漂浮记忆碎片 */}
      {particles.map(p => (
        <div
          key={p.id}
          className="memory-particle"
          style={{
            left: `${p.left}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`
          }}
        />
      ))}

      {/* 场景特定元素 */}
      {npcId === 'linwantang' && <div className="amber-pool" />}
      {npcId === 'smuggler' && <div className="amber-pool" style={{ left: '30%', opacity: 0.4 }} />}
      {npcId === 'wuchang' && <div className="void-halo" />}
    </div>
  );
};
