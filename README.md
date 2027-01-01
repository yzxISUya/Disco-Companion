# Disco Companion — 《极乐迪斯科》防剧透 AI 伴读浮窗

面向《极乐迪斯科（Disco Elysium）》玩家的**单屏置顶半透明 AI 阅读伴侣**，由只读 **BepInEx 6 (Unity IL2CPP)** 对话导流 Mod 与 **Electron / React / TypeScript** 桌面浮窗组成，帮助在游玩过程中实时理解政治哲学隐喻、意识形态反讽、架空世界观与专有名词，同时尽量避免主线剧透。

## 核心特性

- **实时对话同步与焦点提问**：无感捕获游戏内台词、说话人色标、技能检定结果、当前对话选项及尽可能同步提取的英文原文，选定任意一句即可携带上下文向 AI 提问。
- **存档进度防剧透锚点**：只读监听本地 `.ntwtf.zip` 存档，自动提取当前天数、时间、所在区域、队友与任务进度作为防剧透参考；内置 **适度世界观科普**、**严格零剧透** 与 **自定义 System Prompt** 三档模式。
- **OpenAI 兼容流式回答**：默认适配 DeepSeek（`deepseek-chat` / `deepseek-reasoner`，支持展示思考过程），也可自由切换为任意 OpenAI 兼容 API（如中转站、本地 Ollama 等）。
- **单屏无打扰体验**：
  - 支持 **原版纸带**（复刻游戏胶片纸带与砖红行动条）与 **黑白极简** 双主题，顶栏一键切换；
  - 支持 0–100% 背景底色浓度、字号与窗口尺寸实时调节；
  - 收起后自动变为一枚可拖动的极简圆形悬浮球，点击即可重新展开（不抢游戏焦点）；
  - 支持全局热键（默认 `Alt+D`，可自定义）快速呼出/收起，按 `Esc` 立即停止生成或隐藏窗口。
- **双对话模式**：可在设置中切换 **历史对话**（左侧抽屉边栏，本地保存多会话）与 **极简对话**（临时会话，无侧边栏、关闭不落盘），两种模式均支持当前会话内多轮追问。
- **本地词条本与反向高亮速查**：沉淀灰域、瑞瓦肖、道德国际与人物派系笔记；开启额外功能后可在对话流中自动高亮已收录词条（支持用 `/` 或括号写别名/英文），悬停直接显示本地无剧透速查卡。

---

## 快速开始（普通玩家）

> 适用环境：Windows 10 / 11（64 位），Steam 版《极乐迪斯科》（Unity IL2CPP）。

### 1. 安装 BepInEx 6 (Unity IL2CPP)

> 本 Mod 基于 **BepInEx 6 IL2CPP**（已在 `6.0.0-be.697` `Unity.IL2CPP` `win-x64` 验证），请勿安装 BepInEx 5（Mono）。

1. 前往 [BepInEx Bleeding Edge 构建页](https://builds.bepinex.dev/projects/bepinex_be)，下载 `BepInEx-Unity.IL2CPP-win-x64-6.0.0-be.*.zip`。
2. 将压缩包内所有文件解压到《极乐迪斯科》安装根目录（与 `disco.exe` 同级，通常位于 `<Steam库>\steamapps\common\Disco Elysium`）。
3. 先通过 Steam 启动一次游戏到主菜单后退出，让 BepInEx 自动生成 `BepInEx\plugins\` 与 `BepInEx\interop\` 目录。

### 2. 安装导流 Mod

1. 前往本仓库的 **Releases** 页面下载最新发行包。
2. 任选一种方式安装 Mod：
   - **直接解压（推荐）**：将 `DiscoCompanion-Mod-v*.zip` 解压到 `<游戏安装目录>`（会自动放置到 `BepInEx\plugins\DiscoCompanion\`）；
   - **手动复制**：将 `DiscoCompanion.Mod.dll` 放到 `<游戏安装目录>\BepInEx\plugins\DiscoCompanion\DiscoCompanion.Mod.dll`（无子目录则手动新建）。

### 3. 设置游戏显示模式

在《极乐迪斯科》画面设置中将显示模式设为 **无边框窗口化（Borderless Windowed）**，确保伴读小窗可稳定置顶叠放在游戏画面上方。

### 4. 启动伴读浮窗并配置 API

1. 运行发行包中的安装程序或解压绿色版后双击 `Disco Companion.exe`。
   > **提示**：个人开源构建未购买商业代码签名证书，首次运行若触发 Windows SmartScreen 蓝色提示框，点击 **「更多信息」→「仍要运行」** 即可。
2. 点击小窗右上角 **设置（齿轮）**，填写你的 API 配置：
   - **API Base URL**：默认 `https://api.deepseek.com/v1`（可改为其他 OpenAI 兼容接口地址）
   - **API Key**：你的密钥（仅保存在本机 `%APPDATA%\disco-companion\settings.json`，不会上传至任何第三方）
   - **模型**：默认 `deepseek-chat`，也可选择 `deepseek-reasoner` 或其他模型名

### 5. 开始游玩

- 通过 Steam 正常启动游戏，进入对话后小窗左上角状态灯自动变为绿灯 **`Mod 已连接`**。
- 游玩快捷键：
  - **`Alt+D`**（可在设置中修改）：呼出 / 收起小窗至悬浮球
  - **`Esc`**：正在生成回答时先停止生成；空闲时立即隐藏小窗并交还焦点给游戏
  - **系统托盘图标**：左键切换显示/收起，右键可完全退出程序

---

## 安全、隐私与卸载

- **只读不改档**：插件仅使用 Harmony `Postfix` 及退出清理钩子监听对话展示，不修改任何游戏原始文件、逻辑或存档。
- **仅限本机通信**：Mod 默认仅向 `http://127.0.0.1:17890/events` 推送台词事件，接收端已拦截跨站浏览器请求；除向你配置的 LLM API 发起提问外无其他外部网络请求。
- **本地数据目录**：设置、词条本与历史会话保存在 `%APPDATA%\disco-companion\`（`settings.json`、`glossary.json`、`sessions.json`），覆盖升级程序不会丢失个人数据。
- **临时禁用 Mod**：将游戏根目录下的 `winhttp.dll` 改名（如 `winhttp.dll.bak`），或修改 `doorstop_config.ini` 中的 `enabled = false`。
- **彻底卸载 Mod**：删除游戏根目录下的 `BepInEx\`、`dotnet\`、`winhttp.dll`、`doorstop_config.ini`、`.doorstop_version` 即可恢复原版游戏目录。

---

## 常见问题

- **浮窗被游戏遮挡**：请确认游戏内设置为「无边框窗口化」，而非独占全屏（Exclusive Fullscreen）。
- **一直显示「等待连接」**：
  1. 确认安装的是 **BepInEx 6 IL2CPP (win-x64)** 而非 BepInEx 5；
  2. 确认首次安装 BepInEx 后已重启过一次游戏，且 `DiscoCompanion.Mod.dll` 位于 `BepInEx\plugins\DiscoCompanion\`；
  3. 检查 `<游戏安装目录>\BepInEx\LogOutput.log` 中是否有 `Disco Companion Exporter` 加载日志或报错。
- **未识别到存档进度**：默认监听 `%USERPROFILE%\AppData\LocalLow\ZAUM Studio\Disco Elysium\SaveGames`，若路径不同可在设置页手动修改并点击「刷新」。

---

## 从源码构建与打包（开发者）

### 项目结构

```text
.
├── companion/                  # Electron + React + TypeScript 桌面伴读浮窗
│   ├── electron/               # 主进程：窗口/悬浮球、本地 HTTP 接收、存档监听、LLM 流式客户端
│   ├── src/                    # 渲染进程：React 界面与原版纸带 / 黑白极简双主题
│   └── scripts/afterPack.cjs   # 打包瘦身钩子（裁剪非中英文 Electron 语言包）
├── mod/DiscoCompanion.Mod/     # C# (.NET 6) BepInEx 6 IL2CPP 只读 Harmony 导流插件
├── scripts/                    # 发行包构建脚本
└── start-companion.bat         # 本地开发/构建后的快捷启动脚本
```

### 环境要求

- Node.js 20+ 与 `pnpm`
- .NET 6+ SDK（目标框架为 `net6.0`，可使用 .NET 6 / 8 SDK 构建）
- 已安装 BepInEx 6 IL2CPP 且启动过一次的《极乐迪斯科》目录（用于提供编译期 `BepInEx\core` 与 `BepInEx\interop` 引用程序集）

### 启动伴读浮窗（开发 / 本地运行）

```powershell
cd companion
pnpm install

# 开发模式（Vite 热更新 + Electron）
pnpm dev

# 生产构建并启动
pnpm start
```

构建完成后也可直接双击仓库根目录的 `start-companion.bat` 启动。

### 编译 C# Mod

默认会自动尝试常见 Steam 路径；若游戏位于其他路径，请通过 `-p:GameDir` 传入：

```powershell
cd mod/DiscoCompanion.Mod
dotnet build -c Release -p:GameDir="E:\Games\Disco Elysium"
```

- 编译成功后默认自动将 `DiscoCompanion.Mod.dll` 复制到 `<GameDir>\BepInEx\plugins\DiscoCompanion\`。
- 若仅需编译产物而不复制到游戏目录，可追加 `-p:CopyToGame=false`。

### 打包发布包（Windows）

```powershell
# 仅打包伴读浮窗（输出至 companion/release/，自动裁剪多余语言包）
cd companion
pnpm run dist

# 或在仓库根目录一键产出包含 Mod DLL 与浮窗成品的 Release 目录
powershell -ExecutionPolicy Bypass -File scripts/build-release.ps1
```

---

## 许可证

本项目源码基于 [MIT License](LICENSE) 开源。

