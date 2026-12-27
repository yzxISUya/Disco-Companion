import React, { useEffect, useState } from 'react';
import type { AppSettings, ChatMode, SaveProgress, ThemeId } from '../../electron/types';

interface SettingsModalProps {
  settings: AppSettings;
  saveProgress: SaveProgress | null;
  onPreviewAppearance: (theme: ThemeId, chatMode: ChatMode, bgAlpha: number) => void;
  onSave: (patch: Partial<AppSettings>) => void;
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

  useEffect(() => {
    setTheme(settings.theme);
  }, [settings.theme]);
  const [apiBaseUrl, setApiBaseUrl] = useState(settings.apiBaseUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(settings.model);
  const [hotkey, setHotkey] = useState(settings.hotkey);
  const [spoilerMode, setSpoilerMode] = useState(settings.spoilerMode);
  const [saveDir, setSaveDir] = useState(settings.saveDir);

  const handleSelectTheme = (nextTheme: ThemeId) => {
    setTheme(nextTheme);
    onPreviewAppearance(nextTheme, chatMode, bgAlpha);
  };

  const handleSelectChatMode = (nextMode: ChatMode) => {
    setChatMode(nextMode);
    onPreviewAppearance(theme, nextMode, bgAlpha);
  };

  const handleAlphaChange = (nextAlpha: number) => {
    setBgAlpha(nextAlpha);
    onPreviewAppearance(theme, chatMode, nextAlpha);
  };

  const handleCancel = () => {
    onPreviewAppearance(settings.theme, settings.chatMode, settings.bgAlpha);
    onClose();
  };

  const handleConfirm = () => {
    onSave({
      theme,
      chatMode,
      bgAlpha,
      apiBaseUrl: apiBaseUrl.trim() || 'https://api.deepseek.com/v1',
      apiKey: apiKey.trim(),
      model: model.trim() || 'deepseek-chat',
      hotkey: hotkey.trim() || 'Alt+D',
      spoilerMode,
      saveDir: saveDir.trim(),
    });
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
              min={0.12}
              max={0.95}
              step={0.02}
              value={bgAlpha}
              onChange={(e) => handleAlphaChange(Number(e.target.value))}
            />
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
              <span>API Key（仅存于本机用户目录）</span>
              <button type="button" className="text-action" onClick={() => setShowKey((v) => !v)}>
                {showKey ? '隐藏' : '显示'}
              </button>
            </div>
            <input
              className="line-input"
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
            />
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>模型</span>
            </div>
            <input
              className="line-input"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="deepseek-chat"
            />
            <div className="choice-row">
              <button
                type="button"
                className={`choice-link ${model === 'deepseek-chat' ? 'active' : ''}`}
                onClick={() => setModel('deepseek-chat')}
              >
                deepseek-chat
              </button>
              <button
                type="button"
                className={`choice-link ${model === 'deepseek-reasoner' ? 'active' : ''}`}
                onClick={() => setModel('deepseek-reasoner')}
              >
                deepseek-reasoner
              </button>
            </div>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>防剧透策略</span>
            </div>
            <div className="choice-row">
              <button
                type="button"
                className={`choice-link ${spoilerMode === 'moderate' ? 'active' : ''}`}
                onClick={() => setSpoilerMode('moderate')}
              >
                适度世界观科普（推荐）
              </button>
              <button
                type="button"
                className={`choice-link ${spoilerMode === 'strict' ? 'active' : ''}`}
                onClick={() => setSpoilerMode('strict')}
              >
                严格零剧透
              </button>
            </div>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>呼出/收起全局热键</span>
            </div>
            <input
              className="line-input"
              value={hotkey}
              onChange={(e) => setHotkey(e.target.value)}
              placeholder="Alt+D"
            />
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
