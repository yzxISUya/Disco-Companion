import React, { useEffect, useState } from 'react';
import type {
  AppSettings,
  ChatMode,
  ReasoningEffort,
  SaveProgress,
  SystemPromptMode,
  ThemeId,
  WindowSizeMode,
} from '../../electron/types';

const REASONING_EFFORTS: Array<{ id: ReasoningEffort; label: string }> = [
  { id: '', label: '默认' },
  { id: 'none', label: '关闭' },
  { id: 'low', label: '低' },
  { id: 'medium', label: '中' },
  { id: 'high', label: '高' },
];

function formatOptionalParam(value: number | null): string {
  return value === null || value === undefined ? '' : String(value);
}

function parseOptionalInput(
  raw: string,
  min: number,
  max: number,
  roundInt = false,
): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  const clamped = Math.min(max, Math.max(min, num));
  return roundInt ? Math.round(clamped) : Math.round(clamped * 1000) / 1000;
}

interface SettingsModalProps {
  settings: AppSettings;
  saveProgress: SaveProgress | null;
  onPreviewAppearance: (
    theme: ThemeId,
    chatMode: ChatMode,
    bgAlpha: number,
    fontSize: number,
  ) => void;
  onSave: (patch: Partial<AppSettings>) => Promise<{ hotkeyError?: string } | void>;
  onRefreshSave: () => void;
  onClose: () => void;
}

const THEMES: Array<{ id: ThemeId; name: string; desc: string }> = [
  { id: 'disco', name: '原版纸带', desc: '复刻极乐迪斯科胶片纸带 · 悬挂缩进与砖红行动条' },
  { id: 'mono', name: '黑白极简', desc: '纯黑高透明浮层 · 彻底零彩色、零装饰' },
];

const CHAT_MODES: Array<{ id: ChatMode; name: string; desc: string }> = [
  { id: 'history', name: '历史对话', desc: '带左侧抽屉历史边栏，自动本地保存多会话，支持新建与回看' },
  { id: 'minimal', name: '极简对话', desc: '仅保留当前临时对话，无侧边栏；关闭或清屏后不保存（不删旧历史）' },
];

const SYSTEM_PROMPT_MODES: Array<{ id: SystemPromptMode; name: string; desc: string }> = [
  { id: 'moderate', name: '适度世界观科普', desc: '可解释政治哲学隐喻与无剧透世界观常识，严禁剧透案情与反转' },
  { id: 'strict', name: '严格零剧透', desc: '仅基于已出现台词拆解字面与现实隐喻，不主动扩展背景' },
  { id: 'custom', name: '自定义', desc: '使用下方自定义 System Prompt（运行时仍自动附带存档进度与对话流）' },
];

const DEFAULT_CUSTOM_PROMPT_TEMPLATE = `你是《极乐迪斯科（Disco Elysium）》的阅读伴侣。
请直接、简洁地回答玩家关于当前台词的提问：
1. 先用 1~2 句大白话说明核心意思；
2. 再拆解涉及的政治哲学隐喻、历史文化梗或专有名词；
3. 严禁剧透凶案真相、人物隐藏身份与后续章节反转。`;

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  saveProgress,
  onPreviewAppearance,
  onSave,
  onRefreshSave,
  onClose,
}) => {
  const [theme, setTheme] = useState<ThemeId>(settings.theme);
  const [chatMode, setChatMode] = useState<ChatMode>(settings.chatMode);
  const [bgAlpha, setBgAlpha] = useState<number>(settings.bgAlpha);
  const [fontSize, setFontSize] = useState<number>(settings.fontSize);
  const [windowSizeMode, setWindowSizeMode] = useState<WindowSizeMode>(settings.windowSizeMode);
  const [customWidth, setCustomWidth] = useState<string>(String(settings.customWindowWidth));
  const [customHeight, setCustomHeight] = useState<string>(String(settings.customWindowHeight));
  const [apiBaseUrl, setApiBaseUrl] = useState(settings.apiBaseUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(settings.model);
  const [temperature, setTemperature] = useState(formatOptionalParam(settings.temperature));
  const [topP, setTopP] = useState(formatOptionalParam(settings.topP));
  const [frequencyPenalty, setFrequencyPenalty] = useState(
    formatOptionalParam(settings.frequencyPenalty),
  );
  const [presencePenalty, setPresencePenalty] = useState(
    formatOptionalParam(settings.presencePenalty),
  );
  const [maxTokens, setMaxTokens] = useState(formatOptionalParam(settings.maxTokens));
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort>(settings.reasoningEffort);
  const [hotkey, setHotkey] = useState(settings.hotkey);
  const [hotkeyError, setHotkeyError] = useState<string | null>(null);
  const [spoilerMode, setSpoilerMode] = useState<SystemPromptMode>(settings.spoilerMode);
  const [customSystemPrompt, setCustomSystemPrompt] = useState(settings.customSystemPrompt);
  const [glossaryHighlight, setGlossaryHighlight] = useState<boolean>(settings.glossaryHighlight);
  const [saveDir, setSaveDir] = useState(settings.saveDir);
  const [gameDir, setGameDir] = useState(settings.gameDir);
  const [gameDirError, setGameDirError] = useState<string | null>(null);

  useEffect(() => {
    setTheme(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    setHotkey(settings.hotkey);
  }, [settings.hotkey]);

  useEffect(() => {
    setGlossaryHighlight(settings.glossaryHighlight);
  }, [settings.glossaryHighlight]);

  useEffect(() => {
    setGameDir(settings.gameDir);
  }, [settings.gameDir]);

  const handleSelectTheme = (nextTheme: ThemeId) => {
    setTheme(nextTheme);
    onPreviewAppearance(nextTheme, chatMode, bgAlpha, fontSize);
  };

  const handleSelectChatMode = (nextMode: ChatMode) => {
    setChatMode(nextMode);
    onPreviewAppearance(theme, nextMode, bgAlpha, fontSize);
  };

  const handleAlphaChange = (nextAlpha: number) => {
    setBgAlpha(nextAlpha);
    onPreviewAppearance(theme, chatMode, nextAlpha, fontSize);
  };

  const handleFontSizeChange = (nextSize: number) => {
    setFontSize(nextSize);
    onPreviewAppearance(theme, chatMode, bgAlpha, nextSize);
  };

  const handleUseCurrentWindowSize = () => {
    setCustomWidth(String(Math.round(window.outerWidth || window.innerWidth || 450)));
    setCustomHeight(String(Math.round(window.outerHeight || window.innerHeight || 760)));
  };

  const handleCancel = () => {
    onPreviewAppearance(settings.theme, settings.chatMode, settings.bgAlpha, settings.fontSize);
    onClose();
  };

  const handleConfirm = async () => {
    const parsedW = Math.min(1400, Math.max(360, Math.round(Number(customWidth) || 450)));
    const parsedH = Math.min(1400, Math.max(460, Math.round(Number(customHeight) || 760)));

    setHotkeyError(null);
    const res = await onSave({
      theme,
      chatMode,
      bgAlpha: Math.min(1, Math.max(0, bgAlpha)),
      fontSize: Math.min(22, Math.max(11, Math.round(fontSize))),
      windowSizeMode,
      customWindowWidth: parsedW,
      customWindowHeight: parsedH,
      apiBaseUrl: apiBaseUrl.trim() || 'https://api.deepseek.com/v1',
      apiKey: apiKey.trim(),
      model: model.trim() || 'deepseek-flash',
      temperature: parseOptionalInput(temperature, 0, 2),
      topP: parseOptionalInput(topP, 0, 1),
      frequencyPenalty: parseOptionalInput(frequencyPenalty, -2, 2),
      presencePenalty: parseOptionalInput(presencePenalty, -2, 2),
      maxTokens: parseOptionalInput(maxTokens, 64, 131072, true),
      reasoningEffort,
      hotkey: hotkey.trim() || 'Alt+D',
      spoilerMode,
      customSystemPrompt,
      glossaryHighlight,
      saveDir: saveDir.trim(),
      gameDir: gameDir.trim(),
    });

    if (res?.hotkeyError) {
      setHotkeyError(res.hotkeyError);
      setHotkey(settings.hotkey);
      return;
    }
    onClose();
  };

  const isDisco = theme === 'disco';

  return (
    <section className="settings-pane">
      <div className="settings-scroll">
        <div className="settings-head">
          <span>{isDisco ? '系统配置' : '设置'}</span>
          <button type="button" className="text-action" onClick={handleCancel}>
            返回
          </button>
        </div>

        <div className="sheet-form">
          <div className="field-row">
            <div className="field-label">
              <span>主题风格（顶栏也可一键切换）</span>
            </div>
            <div className="choice-row">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`choice-link ${theme === t.id ? 'active' : ''}`}
                  onClick={() => handleSelectTheme(t.id)}
                  title={t.desc}
                >
                  {t.name}
                </button>
              ))}
            </div>
            <span className="hint-text">{THEMES.find((t) => t.id === theme)?.desc}</span>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>界面样式</span>
            </div>
            <div className="choice-row">
              {CHAT_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`choice-link ${chatMode === m.id ? 'active' : ''}`}
                  onClick={() => handleSelectChatMode(m.id)}
                  title={m.desc}
                >
                  {m.name}
                </button>
              ))}
            </div>
            <span className="hint-text">{CHAT_MODES.find((m) => m.id === chatMode)?.desc}</span>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>背景底色浓度（实时生效 · 文字保持 100% 锐度）</span>
              <span>{Math.round(bgAlpha * 100)}%</span>
            </div>
            <input
              className="range-slider"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={bgAlpha}
              onChange={(e) => handleAlphaChange(Number(e.target.value))}
            />
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>字体大小（实时生效）</span>
              <span>{fontSize}px</span>
            </div>
            <input
              className="range-slider font-size-slider"
              type="range"
              min={11}
              max={22}
              step={1}
              value={fontSize}
              onChange={(e) => handleFontSizeChange(Number(e.target.value))}
            />
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>默认窗口大小</span>
              {windowSizeMode === 'custom' && (
                <button
                  type="button"
                  className="text-action"
                  onClick={handleUseCurrentWindowSize}
                >
                  读取当前尺寸
                </button>
              )}
            </div>
            <div className="choice-row">
              <button
                type="button"
                className={`choice-link ${windowSizeMode === 'default' ? 'active' : ''}`}
                onClick={() => setWindowSizeMode('default')}
              >
                默认（450 × 760）
              </button>
              <button
                type="button"
                className={`choice-link ${windowSizeMode === 'custom' ? 'active' : ''}`}
                onClick={() => setWindowSizeMode('custom')}
              >
                自定义
              </button>
            </div>
            {windowSizeMode === 'custom' && (
              <div className="size-input-row">
                <label className="size-input-field">
                  <span className="hint-text">宽</span>
                  <input
                    className="line-input"
                    type="number"
                    min={360}
                    max={1400}
                    value={customWidth}
                    onChange={(e) => setCustomWidth(e.target.value)}
                  />
                </label>
                <span className="hint-text">×</span>
                <label className="size-input-field">
                  <span className="hint-text">高</span>
                  <input
                    className="line-input"
                    type="number"
                    min={460}
                    max={1400}
                    value={customHeight}
                    onChange={(e) => setCustomHeight(e.target.value)}
                  />
                </label>
              </div>
            )}
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>System Prompt</span>
              {spoilerMode === 'custom' && (
                <button
                  type="button"
                  className="text-action"
                  onClick={() => setCustomSystemPrompt(DEFAULT_CUSTOM_PROMPT_TEMPLATE)}
                >
                  填入默认模板
                </button>
              )}
            </div>
            <div className="choice-row">
              {SYSTEM_PROMPT_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`choice-link ${spoilerMode === m.id ? 'active' : ''}`}
                  onClick={() => {
                    setSpoilerMode(m.id);
                    if (m.id === 'custom' && !customSystemPrompt.trim()) {
                      setCustomSystemPrompt(DEFAULT_CUSTOM_PROMPT_TEMPLATE);
                    }
                  }}
                >
                  {m.name}
                </button>
              ))}
            </div>
            <span className="hint-text">
              {SYSTEM_PROMPT_MODES.find((m) => m.id === spoilerMode)?.desc}
            </span>
            {spoilerMode === 'custom' && (
              <textarea
                className="line-input custom-prompt-area"
                rows={5}
                value={customSystemPrompt}
                onChange={(e) => setCustomSystemPrompt(e.target.value)}
                placeholder="输入自定义 System Prompt…"
              />
            )}
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>API Base URL（OpenAI 兼容协议）</span>
            </div>
            <input
              className="line-input"
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
            />
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>API Key（仅存于本机；本地服务可留空）</span>
              <button type="button" className="text-action" onClick={() => setShowKey((v) => !v)}>
                {showKey ? '隐藏' : '显示'}
              </button>
            </div>
            <input
              className="line-input"
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-...（Ollama / LM Studio 等本地地址可留空）"
            />
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>模型名称</span>
            </div>
            <input
              className="line-input"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="deepseek-flash / gpt-4o-mini / qwen-plus"
            />
            <span className="hint-text">
              支持任意 OpenAI 兼容模型，按服务商文档填写准确模型 ID。
            </span>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>生成参数（留空则不传，使用模型默认）</span>
              <button
                type="button"
                className="text-action"
                onClick={() => {
                  setTemperature('');
                  setTopP('');
                  setFrequencyPenalty('');
                  setPresencePenalty('');
                  setMaxTokens('');
                  setReasoningEffort('');
                }}
              >
                重置默认
              </button>
            </div>
            <div className="param-grid">
              <label className="param-field">
                <span className="hint-text">temperature (0~2)</span>
                <input
                  className="line-input"
                  type="text"
                  inputMode="decimal"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  placeholder="默认"
                />
              </label>
              <label className="param-field">
                <span className="hint-text">top_p (0~1)</span>
                <input
                  className="line-input"
                  type="text"
                  inputMode="decimal"
                  value={topP}
                  onChange={(e) => setTopP(e.target.value)}
                  placeholder="默认"
                />
              </label>
              <label className="param-field">
                <span className="hint-text">frequency_penalty (-2~2)</span>
                <input
                  className="line-input"
                  type="text"
                  inputMode="decimal"
                  value={frequencyPenalty}
                  onChange={(e) => setFrequencyPenalty(e.target.value)}
                  placeholder="默认"
                />
              </label>
              <label className="param-field">
                <span className="hint-text">presence_penalty (-2~2)</span>
                <input
                  className="line-input"
                  type="text"
                  inputMode="decimal"
                  value={presencePenalty}
                  onChange={(e) => setPresencePenalty(e.target.value)}
                  placeholder="默认"
                />
              </label>
              <label className="param-field">
                <span className="hint-text">max_tokens (64~131072)</span>
                <input
                  className="line-input"
                  type="text"
                  inputMode="numeric"
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(e.target.value)}
                  placeholder="默认"
                />
              </label>
              <div className="param-field">
                <span className="hint-text">reasoning_effort（思考强度）</span>
                <div className="choice-row param-choice-row">
                  {REASONING_EFFORTS.map((item) => (
                    <button
                      key={item.id || 'default'}
                      type="button"
                      className={`choice-link ${reasoningEffort === item.id ? 'active' : ''}`}
                      onClick={() => setReasoningEffort(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <span className="hint-text">
              部分推理模型（如 o3/gpt-5 或开启思考模式时）不支持采样参数，留空可避免接口报 400；DeepSeek 选“关闭”可关闭深度思考加快响应。
            </span>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>呼出/收起全局热键</span>
            </div>
            <input
              className="line-input"
              value={hotkey}
              onChange={(e) => {
                setHotkey(e.target.value);
                if (hotkeyError) setHotkeyError(null);
              }}
              placeholder="Alt+D"
            />
            {hotkeyError && <span className="field-error">{hotkeyError}</span>}
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>存档目录（只读进度锚点）</span>
              <button type="button" className="text-action" onClick={onRefreshSave}>
                刷新
              </button>
            </div>
            <input
              className="line-input"
              value={saveDir}
              onChange={(e) => setSaveDir(e.target.value)}
            />
            <span className="hint-text">
              {saveProgress
                ? `已读取: D${saveProgress.day} ${saveProgress.timeFormatted} · ${saveProgress.areaLabel}`
                : '尚未读取到 .ntwtf.zip 存档'}
            </span>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>游戏安装目录（美术图鉴原图提取）</span>
              <button
                type="button"
                className="text-action"
                onClick={async () => {
                  setGameDirError(null);
                  const res = await window.discoApi?.artPickGameDir();
                  if (!res || res.canceled) return;
                  if (res.error) {
                    setGameDirError(res.error);
                  } else if (res.gameDir) {
                    setGameDir(res.gameDir);
                  }
                }}
              >
                浏览
              </button>
            </div>
            <input
              className="line-input"
              value={gameDir}
              onChange={(e) => {
                setGameDir(e.target.value);
                if (gameDirError) setGameDirError(null);
              }}
              placeholder="自动探测 Steam 目录（含 disco_Data）"
            />
            {gameDirError && <span className="field-error">{gameDirError}</span>}
          </div>

          <div className="settings-section-divider">
            <span>额外功能</span>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>词条反向高亮与悬浮速查</span>
            </div>
            <div className="choice-row">
              <button
                type="button"
                className={`choice-link ${glossaryHighlight ? 'active' : ''}`}
                onClick={() => setGlossaryHighlight(true)}
              >
                开启
              </button>
              <button
                type="button"
                className={`choice-link ${!glossaryHighlight ? 'active' : ''}`}
                onClick={() => setGlossaryHighlight(false)}
              >
                关闭
              </button>
            </div>
            <span className="hint-text">
              在实时对话流中自动高亮词条本已收录的名词（支持「/」或括号写别名/英文），悬停即可查看本地无剧透速查卡，点击可跳至词条本定位编辑。
            </span>
          </div>
        </div>
      </div>

      {isDisco ? (
        <div className="settings-disco-foot">
          <button type="button" className="text-action" onClick={handleCancel}>
            放弃修改
          </button>
          <button
            type="button"
            className="disco-continue-btn active settings-save-btn"
            onClick={handleConfirm}
          >
            <span className="disco-continue-label">保存设置 ▶</span>
            <span className="disco-key-cap">✓</span>
          </button>
        </div>
      ) : (
        <div className="settings-mono-foot">
          <button type="button" className="text-action" onClick={handleCancel}>
            取消
          </button>
          <button type="button" className="text-action confirm-link" onClick={handleConfirm}>
            保存设置
          </button>
        </div>
      )}
    </section>
  );
};
