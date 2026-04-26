# 黄泉引渡 / Huangquan — Claude 协作指南

这是一个中文叙事游戏项目，玩家扮演沈渡在黄泉路上寻找妻子林晚棠。LLM 驱动 6 个 NPC 的对话。

## 技术栈

- Vite + React 18 + TypeScript（**纯前端**，无 Electron 主进程）
- Zustand 状态管理（持久化走 localStorage）
- LLM 双 provider：OpenRouter（默认走 DeepSeek）+ 本地 Ollama 兜底
- 浏览器直连 LLM API，无后端

## 目录结构

```
src/
  llm/                LLM 客户端 + system prompt 组装 + 旁白器
    OllamaClient.ts     provider dispatcher（OpenRouter / Ollama）
    DialogueEngine.ts   speak() 主入口 + narrate() 旁白器 + 实时记忆抽取
    SystemPromptBuilder.ts  组装：world + persona(4 段) + rules + state + memory + echo
    PersonaSections.ts  解析 NPC base.zh.txt 4 段结构
    IntentParser.ts     LLM 意图分类（go/observe/examine/talk/shout）
    OutputGuard.ts      输出黑名单 + 重试 + fallback
  state/              Zustand stores
    Game.ts             位置/visited/inventory/activeNpcId
    PersonaState.ts     每 NPC 的 flags/history/memory（新一轮全清）
    WorldEcho.ts        跨轮 echo（刻字/梦境/未尽之言/八卦）
    Settings.ts         provider/apiKey/model/locale/npcRenames
  world/
    entities.ts         NPC + 物体定义；displayName() 含 unknownName 机制
    locations.ts        场景/出口
  renderer/
    App.tsx             顶层 + 侧栏 + 新一轮按钮
    LocationView.tsx    场景日志 + 单输入框 + 内联改名
    DialogueScene.tsx   双输入框（说/做）+ 流式渲染
    AuthorPanel.tsx     作者控制台（Ctrl+Shift+A）
    public/personas/    6 个 NPC 的 base.zh.txt + rules.zh.txt
    public/world/       world.zh.txt / target.zh.txt / echo.zh.txt
```

## 关键设计原则

1. **persona 4 段结构**（人物画像 / 主动 / 被动 / 示例）—— `base.zh.txt` 第一行起以 `# 标题` 分段。`PersonaSections.parsePersonaSections` 解析，`renderForLLM` 给每段贴 LLM 角色标签。
2. **代称机制**：未交互的 NPC 一律以 `unknownName`（如「树下半蹲的老人」）出现；玩家问"你是谁"或叫真名后 `markKnown` → 切换到真名。改名走 `Settings.npcRenames` 覆盖。
3. **实时记忆**：`PersonaState.memory` 长效便签（cap 14，FIFO，去重）。`autoRecordMemory()` 用关键词正则匹配 user/assistant 消息自动追加。脱离 history 8 轮滑窗。新一轮全清。
4. **新一轮调用链**：`invalidateWorldCache → invalidatePersonaCache → resetPersonas → resetGame → clearEchoes → bumpRun → persistEcho`。
5. **LLM dispatcher**：`OllamaClient.chat()` 根据 `Settings.provider` 走 OpenRouter SSE 或 Ollama NDJSON。新增 provider 在该文件加分支即可。

## 编辑约定

- **不创建无关的 `.md` 文件**（README/CHANGELOG 等不要主动加）
- **不写注释解释显而易见的代码**；中文注释用于解释设计意图
- **persona 文件改动**：`base.zh.txt` 改后需点 AuthorPanel 「保存并热重载」或新一轮才生效（`promptCache` 失效）
- **API key 永远不进 git**：`.env` 已被 `.gitignore`，源码读 `import.meta.env.VITE_OPENROUTER_KEY`
- **TypeScript 严格模式**：宁可加类型 annotation 也不要 `any`
- **Zustand store 改动需要同步 `INITIAL_*` 常量**，否则 `resetAll()` 会漏字段

## 测试

目前没有自动化测试。手动测试路径：
1. `npm run dev` → 浏览器打开 http://localhost:5173
2. Ctrl+Shift+A 打开 AuthorPanel 检查模型接入 + persona
3. 在场景里走向 NPC → 测对话流
4. 「开始新一轮」→ 验证清空链路

## 常见任务

- **新增一个 NPC**：在 `entities.ts` 加 entity + `personas/<id>/base.zh.txt`+`rules.zh.txt` + `INITIAL_PERSONAS` 加条目 + AuthorPanel `NPC_IDS` 加 id
- **新增一个场景**：在 `locations.ts` 加，`entities.ts` 把 NPC 的 `location` 指过去
- **改 LLM 行为**：先改 `rules.zh.txt`（硬规则）；改不动再调 `base.zh.txt`；最后才考虑改 `OllamaClient.ts` 的温度/penalty
