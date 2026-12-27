# Disco Companion — 《极乐迪斯科》防剧透 AI 阅读伴侣

基于 **BepInEx 6 (Unity IL2CPP)** 只读对话导流插件 + **Electron / React / TypeScript** 单屏置顶半透明小窗，专为解决《极乐迪斯科》政治哲学隐喻、意识形态反讽与架空世界观专有名词难以理解/记忆的痛点。

## 项目结构

- `mod/DiscoCompanion.Mod/`：C# 只读 Harmony 插件，捕获游戏内完整台词、说话人色标、检定结果、对话选项与（尽可能同步提取的）英文原文，非阻塞推送至本地 `http://127.0.0.1:17890/events`。
- `companion/`：单屏置顶半透明伴侣窗口，集成：
  - 实时对话流同步与焦点句选择，自动携带当前对话上下文与选项向 DeepSeek 自由提问
  - 只读监听游戏存档（`.ntwtf.zip`）提取当前天数/区域/任务作为防剧透锚点
  - DeepSeek（OpenAI 兼容协议，支持 `deepseek-chat` 与 `deepseek-reasoner`）流式输出
  - **主题风格**（顶栏一键切换）：**原版纸带**（复刻极乐迪斯科胶片纸带与砖红行动条）与 **黑白极简**（纯黑高透明无装饰），支持独立调节底色浓度
  - **界面样式**（设置中切换）：**历史对话**（左侧抽屉边栏、支持新建与本地持久化回看历史会话）与 **极简对话**（无侧边栏、仅当前临时会话，关闭或清屏后不落盘）；两种模式均支持当前会话内连续多轮追问
  - 收起窗口后自动保留一枚可拖动的极简圆形悬浮球，点击即可重新展开（不抢游戏焦点）
  - 本地可检索词条本（沉淀灰域、瑞瓦肖、道德国际、各派系与人物笔记）

## 日常使用

1. **配置游戏显示模式**：在《极乐迪斯科》游戏设置中将画面设为 **无边框窗口化（Borderless Windowed）**，确保小窗可稳定置顶叠放。
2. **启动伴侣小窗**：
   ```powershell
   cd d:\myProjects\Disco_Elysium\companion
   pnpm start
   ```
   - 首次启动点击右上角 **设置（齿轮）**，填入你的 DeepSeek API Key（默认地址 `https://api.deepseek.com/v1`，默认模型 `deepseek-chat`）。API Key 仅保存在本机 `%APPDATA%\disco-companion\settings.json`，不会写入项目仓库。
3. **正常通过 Steam 启动游戏**：
   - 进入游戏后，小窗左上角会自动变为绿灯 `Mod 已连接`。
   - 游玩时按 **`Alt+D`** 呼出/隐藏小窗，按 **`Esc`** 立刻隐藏并交还焦点给游戏。

## 重新编译 Mod（如需修改 C# 插件）

```powershell
cd d:\myProjects\Disco_Elysium\mod\DiscoCompanion.Mod
dotnet build -c Release
```
编译后会自动将 `DiscoCompanion.Mod.dll` 复制到 `D:\steam\steamapps\common\Disco Elysium\BepInEx\plugins\DiscoCompanion\`。

## 安全与完全卸载

- 插件仅使用只读 Harmony `Postfix` 钩子，不修改任何游戏原始文件、游戏逻辑或存档。
- **临时禁用 Mod**：将游戏根目录下的 `winhttp.dll` 改名（如 `winhttp.dll.bak`）或修改 `doorstop_config.ini` 中 `enabled = false`。
- **彻底卸载 Mod**：删除游戏目录下的 `BepInEx/`、`dotnet/`、`winhttp.dll`、`doorstop_config.ini`、`.doorstop_version`。
