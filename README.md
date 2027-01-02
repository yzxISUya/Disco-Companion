# Disco Companion — 《极乐迪斯科》防剧透 AI 伴读浮窗

面向《极乐迪斯科（Disco Elysium）》玩家的**单屏置顶半透明 AI 阅读伴侣**，由只读 **BepInEx 6 (Unity IL2CPP)** 对话导流 Mod 与 **Electron / React / TypeScript** 桌面浮窗组成，帮助在游玩过程中实时理解政治哲学隐喻、意识形态反讽、架空世界观与专有名词，同时尽量避免主线剧透。

## 界面预览

![单屏无边框叠放与系统配置](docs/images/preview-fullscreen-settings.webp)

| 实时台词、选项捕获与隐喻拆解 | 半透明叠加画面与多轮追问 |
| :---: | :---: |
| <img src="docs/images/preview-dialogue-options.webp" alt="实时台词与选项捕获预览" width="380" /> | <img src="docs/images/preview-overlay-transparent.webp" alt="半透明叠放与连续追问预览" width="380" /> |

| 离线美术图鉴（24 项技能原画） | 离线美术图鉴（角色肖像筛选与勾选导出） |
| :---: | :---: |
| <img src="docs/images/preview-art-skills.webp" alt="离线美术图鉴 24 项技能原画预览" width="380" /> | <img src="docs/images/preview-art-portraits.webp" alt="离线美术图鉴角色肖像浏览与批量导出预览" width="380" /> |

## 核心特性

- **实时对话同步与焦点提问**：无感捕获游戏内台词、说话人色标、技能检定结果、当前对话选项及尽可能同步提取的英文原文，选定任意一句即可携带上下文向 AI 提问。
- **存档进度防剧透锚点**：只读监听本地 `.ntwtf.zip` 存档，自动提取当前天数、时间、所在区域、队友与任务进度作为防剧透参考；内置 **适度世界观科普**、**严格零剧透** 与 **自定义 System Prompt** 三档模式。
- **OpenAI 兼容流式回答**：支持任意 OpenAI 兼容 API（DeepSeek、OpenAI、OpenRouter、硅基流动、阿里云百炼、本地 Ollama / LM Studio 等），支持折叠展示推理模型思考过程，并提供 `temperature`、`top_p`、`frequency_penalty`、`presence_penalty`、`max_tokens`、`reasoning_effort` 可选调节参数。
- **单屏无打扰体验**：
  - 支持 **原版纸带**（复刻游戏胶片纸带与砖红行动条）与 **黑白极简** 双主题，顶栏一键切换；
  - 支持 0–100% 背景底色浓度、字号与窗口尺寸实时调节；
  - 收起后自动变为一枚可拖动的极简圆形悬浮球，点击即可重新展开（不抢游戏焦点）；
  - 支持全局热键（默认 `Alt+D`，可自定义）快速呼出/收起，按 `Esc` 立即停止生成或隐藏窗口。
- **双对话模式**：可在设置中切换 **历史对话**（左侧抽屉边栏，本地保存多会话）与 **极简对话**（临时会话，无侧边栏、关闭不落盘），两种模式均支持当前会话内多轮追问。
- **本地词条本与反向高亮速查**：沉淀灰域、瑞瓦肖、道德国际与人物派系笔记；开启额外功能后可在对话流中自动高亮已收录词条（支持用 `/` 或括号写别名/英文），悬停直接显示本地无剧透速查卡。
- **离线美术图鉴与选择性原画导出**：顶栏新增「图鉴」入口，通过内置离线只读提取引擎直接扫描本地游戏美术资源（无需启动游戏），支持分类浏览与检索 **人物肖像、24 项技能原画、剧情/加载插画及物品高清插图**（默认自动折叠重复小图标），支持高清灯箱预览、多选批量导出无损 PNG 以及「导出时按分类建子文件夹」。

---

## 快速开始（普通玩家）

> 适用环境：Windows 10 / 11（64 位），Steam 版《极乐迪斯科》（Unity IL2CPP）。

### 1. 安装前置框架：BepInEx 6 (Unity IL2CPP)

> 本 Mod 基于 **BepInEx 6 IL2CPP**（已在 `6.0.0-be.697` `Unity.IL2CPP` `win-x64` 验证），请勿下载 BepInEx 5（Mono）或 x86 版本。

1. 前往 [BepInEx Bleeding Edge 构建页](https://builds.bepinex.dev/projects/bepinex_be)，下载文件名包含 **`Unity.IL2CPP-win-x64`** 的压缩包（如 `BepInEx-Unity.IL2CPP-win-x64-6.0.0-be.*.zip`）。
2. 将压缩包内所有文件解压到《极乐迪斯科》安装根目录（与 `disco.exe` 同级，通常位于 `<Steam库>\steamapps\common\Disco Elysium`）。
3. 先通过 Steam 启动一次游戏到主菜单后退出，让 BepInEx 自动生成 `BepInEx\plugins\` 与 `BepInEx\interop\` 目录（可顺手在游戏画面设置中切到 **无边框窗口化**）。

### 2. 下载并安装本项目（需从 Releases 下载 2 个文件）

前往本仓库的 **Releases** 页面，下载最新版本的以下 **2 个文件**：

1. **游戏导流 Mod（必装）**：下载 `DiscoCompanion-Mod-v*.zip`，直接解压到 `<游戏安装目录>`（解压后确认存在 `BepInEx\plugins\DiscoCompanion\DiscoCompanion.Mod.dll`）。
2. **伴读浮窗客户端（二选一）**：
   - `DiscoCompanion-v*-win-x64-Setup.exe`：标准安装包（推荐，自动创建快捷方式，无需管理员权限）；
   - `DiscoCompanion-v*-win-x64-Portable.zip`：免安装绿色版（解压后运行 `Disco Companion.exe`）。

### 3. 启动伴读浮窗并配置 API

1. 运行刚安装好的 **Disco Companion**（或绿色版中的 `Disco Companion.exe`）。
   > **提示**：个人开源构建未购买商业代码签名证书，首次运行若触发 Windows SmartScreen 蓝色提示框，点击 **「更多信息」→「仍要运行」** 即可。
2. 点击小窗右上角 **设置**，填写你的模型接口配置：
   - **API Base URL**：任意 OpenAI 兼容接口地址（默认 `https://api.deepseek.com/v1`）
   - **API Key**：你的密钥（仅保存在本机 `%APPDATA%\disco-companion\settings.json`，不会上传至任何第三方；本机 Ollama / LM Studio 地址可留空）
   - **模型名称**：按服务商文档填写准确模型 ID（默认 `deepseek-flash`，如切换其他服务商可填 `gpt-4o-mini`、`qwen-plus` 等）
   - **生成参数（可选）**：支持自定义 `temperature`、`top_p`、`frequency_penalty`、`presence_penalty`、`max_tokens` 与 `reasoning_effort`（留空则不传，直接沿用模型默认，避免不兼容接口报错）

### 4. 设置无边框窗口化并开始游玩

1. 通过 Steam 正常启动游戏，并在《极乐迪斯科》画面设置中确认显示模式为 **无边框窗口化（Borderless Windowed）**，确保伴读小窗可稳定置顶叠放在游戏画面上方。
2. 进入游戏后，小窗左上角状态标识会自动由 **`WAIT`** 变为 **`LIVE`**。
3. 常用快捷键：
   - **`Alt+D`**（可在设置中修改）：呼出 / 收起小窗至悬浮球
   - **`Esc`**：正在生成回答时先停止生成；空闲时立即隐藏小窗并交还焦点给游戏
   - **系统托盘图标**：左键切换显示/收起，右键可完全退出程序

---

## 安全、隐私与卸载

- **只读不改档**：插件仅使用 Harmony `Postfix` 及退出清理钩子监听对话展示，美术图鉴仅对本地 `disco_Data` 执行只读解析，不修改任何游戏原始文件、逻辑或存档；安装包本身不含任何游戏版权原画素材，所有图片均在本地即时提取（仅供个人欣赏）。
- **仅限本机通信**：Mod 默认仅向 `http://127.0.0.1:17890/events` 推送台词事件，接收端已拦截跨站浏览器请求；除向你配置的 LLM API 发起提问外无其他外部网络请求。
- **本地数据目录**：设置、词条本、历史会话与图鉴缩略图缓存保存在 `%APPDATA%\disco-companion\`（`settings.json`、`glossary.json`、`sessions.json`、`art-cache\`），覆盖升级程序不会丢失个人数据。
- **临时禁用 Mod**：将游戏根目录下的 `winhttp.dll` 改名（如 `winhttp.dll.bak`），或修改 `doorstop_config.ini` 中的 `enabled = false`。
- **彻底卸载 Mod**：删除游戏根目录下的 `BepInEx\`、`dotnet\`、`winhttp.dll`、`doorstop_config.ini`、`.doorstop_version`、`changelog.txt` 即可恢复原版游戏目录。

---

## 常见问题

- **浮窗被游戏遮挡**：请确认游戏内设置为「无边框窗口化」，而非独占全屏（Exclusive Fullscreen）。
- **左上角一直显示 `WAIT`**：
  1. 确认安装的是 **BepInEx 6 IL2CPP (win-x64)** 而非 BepInEx 5；
  2. 确认首次安装 BepInEx 后已重启过一次游戏，且 `DiscoCompanion.Mod.dll` 位于 `BepInEx\plugins\DiscoCompanion\`；
  3. 检查 `<游戏安装目录>\BepInEx\LogOutput.log` 中是否有 `Disco Companion Exporter` 加载日志或报错。
- **未识别到存档进度**：默认监听 `%USERPROFILE%\AppData\LocalLow\ZAUM Studio\Disco Elysium\SaveGames`，若路径不同可在设置页手动修改并点击「刷新」。
- **图鉴未识别到游戏目录**：默认自动探测 Steam 库路径；若游戏安装在自定义或 GOG/Epic 路径，可在「图鉴」页右上角点击「目录」或在设置页修改「游戏安装目录」（选择含 `disco_Data` 的根目录）。

---

## 从源码构建与打包（开发者）

### 项目结构

```text
.
├── companion/                  # Electron + React + TypeScript 桌面伴读浮窗
│   ├── electron/               # 主进程：窗口/悬浮球、本地 HTTP 接收、存档监听、LLM 流式客户端、离线图鉴调度
│   ├── src/                    # 渲染进程：React 界面（伴侣 / 词条 / 图鉴）与原版纸带 / 黑白极简双主题
│   └── scripts/afterPack.cjs   # 打包瘦身钩子（裁剪非中英文 Electron 语言包）
├── mod/DiscoCompanion.Mod/     # C# (.NET 6) BepInEx 6 IL2CPP 只读 Harmony 导流插件
├── tools/DiscoArtExtractor/    # C# (.NET 8 + AssetsTools.NET) 离线 Unity 美术资源提取边车
├── scripts/                    # 发行包构建脚本
└── start-companion.bat         # 本地开发/构建后的快捷启动脚本
```

### 环境要求

- Node.js 20+ 与 `pnpm`
- .NET 8+ SDK（用于构建 `net6.0` 游戏 Mod 与 `net8.0` 离线资源提取边车）
- 已安装 BepInEx 6 IL2CPP 且启动过一次的《极乐迪斯科》目录（用于提供编译期 `BepInEx\core` 与 `BepInEx\interop` 引用程序集）

### 启动伴读浮窗（开发 / 本地运行）

```powershell
cd companion
pnpm install

# 编译离线图鉴提取边车（首次开发运行图鉴功能前需执行一次）
pnpm run build:extractor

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

