import React, { useState } from 'react';
import type { AppSettings, SaveProgress, ThemeId } from '../../electron/types';

interface SettingsModalProps {
  settings: AppSettings;
  saveProgress: SaveProgress | null;
  onPreviewTheme: (theme: ThemeId, bgAlpha: number) => void;
  onSave: (patch: Partial<AppSettings>) => void;
  onRefreshSave: () => void;
  onClose: () => void;
}

const THEMES: Array<{ id: ThemeId; name: string; desc: string }> = [
  { id: 'tape', name: '极乐纸带', desc: '炭黑浮层 · 锈红单强调' },
  { id: 'mono', name: '纯黑白极简', desc: '纯黑浮层 · 彻底零彩色' },
  { id: 'casefile', name: '案卷批注', desc: '旧纸墨水 · 书页双细线' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  saveProgress,
  onPreviewTheme,
  onSave,
  onRefreshSave,
  onClose,
}) => {
  const [theme, setTheme] = useState<ThemeId>(settings.theme);
  const [bgAlpha, setBgAlpha] = useState<number>(settings.bgAlpha);
  const [apiBaseUrl, setApiBaseUrl] = useState(settings.apiBaseUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(settings.model);
  const [hotkey, setHotkey] = useState(settings.hotkey);
  const [spoilerMode, setSpoilerMode] = useState(settings.spoilerMode);
  const [saveDir, setSaveDir] = useState(settings.saveDir);

  const handleSelectTheme = (nextTheme: ThemeId) => {
    setTheme(nextTheme);
    onPreviewTheme(nextTheme, bgAlpha);
  };

  const handleAlphaChange = (nextAlpha: number) => {
    setBgAlpha(nextAlpha);
    onPreviewTheme(theme, nextAlpha);
  };

  const handleCancel = () => {
    onPreviewTheme(settings.theme, settings.bgAlpha);
    onClose();
  };

  const handleConfirm = () => {
    onSave({
      theme,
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

  return (
    <div className="sheet-backdrop">
      <div className="sheet-head">
        <span>设置</span>
        <button className="text-action" onClick={handleCancel}>
          关闭
        </button>
      </div>

      <div className="sheet-form">
        <div className="field-row">
          <div className="field-label">
            <span>界面样式（也可在顶栏一键切换）</span>
          </div>
          <div className="choice-row">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`choice-link ${theme === t.id ? 'active' : ''}`}
                onClick={() => handleSelectTheme(t.id)}
                title={t.desc}
              >
                {t.name}
              </button>
            ))}
          </div>
          <span className="hint-text">
            {THEMES.find((t) => t.id === theme)?.desc}
          </span>
        </div>

        <div className="field-row">
          <div className="field-label">
            <span>背景底色浓度（文字始终保持 100% 锐度）</span>
            <span>{Math.round(bgAlpha * 100)}%</span>
          </div>
          <input
            className="range-slider"
            type="range"
            min={0.1}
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
            <button className="text-action" onClick={() => setShowKey((v) => !v)}>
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
              className={`choice-link ${model === 'deepseek-chat' ? 'active' : ''}`}
              onClick={() => setModel('deepseek-chat')}
            >
              deepseek-chat
            </button>
            <button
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
              className={`choice-link ${spoilerMode === 'moderate' ? 'active' : ''}`}
              onClick={() => setSpoilerMode('moderate')}
            >
              适度世界观科普（推荐）
            </button>
            <button
              className={`choice-link ${spoilerMode === 'strict' ? 'active' : ''}`}
              onClick={() => setSpoilerMode('strict')}
            >
              严格零剧透
            </button>
          </div>
        </div>

        <div className="field-row">
          <div className="field-label">
            <span>呼出/隐藏全局热键</span>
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
            <button className="text-action" onClick={onRefreshSave}>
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

      <div className="sheet-foot">
        <button className="text-action" onClick={handleCancel}>
          取消
        </button>
        <button className="cmd-link" onClick={handleConfirm}>
          保存设置
        </button>
      </div>
    </div>
  );
};
