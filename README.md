# 黄泉路 (HuangquanGame)

本地 LLM 驱动的叙事游戏。技术栈：**Vite + React + TypeScript + Ollama**（纯 Web 版，已移除 Electron）。

## 快速开始

```bash
cd HuangquanGame
npm install
npm run dev
```

打开 http://127.0.0.1:5173 即可游玩。

### 前置条件

1. Node.js ≥ 18
2. Ollama 已安装并运行：https://ollama.com
3. 至少拉取一个中文模型，例如：
   ```bash
   ollama pull qwen3:8b
   # 或
   ollama pull qwen2.5:7b-instruct-q4_K_M
   ```

### ⚠️ Ollama CORS 设置（必读）

浏览器调 `http://127.0.0.1:11434` 时 Ollama 默认会拒绝跨源请求。**启动 Ollama 之前**先设置环境变量：

**Windows (PowerShell)：**
```powershell
$env:OLLAMA_ORIGINS = "http://127.0.0.1:5173,http://localhost:5173"
ollama serve
```

**Windows 永久设置：**
```powershell
setx OLLAMA_ORIGINS "http://127.0.0.1:5173,http://localhost:5173"
# 然后重启 Ollama 服务
```

**macOS / Linux：**
```bash
OLLAMA_ORIGINS="http://127.0.0.1:5173,http://localhost:5173" ollama serve
```

如果不设这一项，对话和模型列表都会拿到空响应。

## 打包发布（静态站）

```bash
npm run build
```

产物在 `dist/`，是一份纯静态文件，可以放任意 Web 服务器或本地双击 `index.html`（注意：本地双击文件协议下 `fetch` 静态资源会被部分浏览器阻断，建议跑 `npm run preview`）。

## 项目结构

```
src/
  lib/              bridge 替代层（fetch + localStorage）
  llm/              Ollama 客户端 / prompt builder / guard / 对话引擎 / 意图解析
  state/            Zustand store（Game / PersonaState / WorldEcho / Settings）
  renderer/         React UI + AuthorPanel + 入口
    public/         静态资源（personas / world，由 Vite 服务）
  world/            场景图、实体、物品定义
  i18n/             zh / en 字符串
```

## 作者面板

按 `Ctrl+Shift+A` 调出。可在线编辑 NPC persona、世界观、回响 echo，所有改动写入浏览器 `localStorage`（覆盖打包内的默认文件）。清掉浏览器存储即可恢复默认。

## 数据持久化

- **游戏存档** `localStorage["huangquan.game"]`
- **设置/语言/模型** `localStorage["huangquan.settings"]`
- **跨轮回响** `localStorage["huangquan.echo"]`
- **作者面板覆盖** `localStorage["huangquan.override.*"]`
- **请求日志** `localStorage["huangquan.log"]`（最近 200 条）
