import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  DialogueLine,
  DialogueOption,
  GlossaryCategory,
  GlossaryEntry,
  ModStatus,
  QuickActionType,
  SaveProgress,
  ThemeId,
} from '../electron/types';
import { AssistantPanel, type ChatMessage } from './components/AssistantPanel';
import { DialogueFeed } from './components/DialogueFeed';
import { GlossaryPanel } from './components/GlossaryPanel';
import { SettingsModal } from './components/SettingsModal';

const THEME_ORDER: ThemeId[] = ['tape', 'mono', 'casefile'];
const THEME_SHORT_LABEL: Record<ThemeId, string> = {
  tape: '纸带',
  mono: '纯黑',
  casefile: '案卷',
};

const FALLBACK_SETTINGS: AppSettings = {
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  hotkey: 'Alt+D',
  theme: 'tape',
  bgAlpha: 0.62,
  opacity: 1,
  port: 17890,
  spoilerMode: 'moderate',
  showEnglish: true,
  saveDir: '',
};

const QUICK_LABELS: Record<Exclude<QuickActionType, 'custom'>, string> = {
  metaphor: '拆解政治哲学隐喻与反讽',
  lore: '科普世界观专有名词与派系',
  plain: '大白话总结核心意思',
  options: '简析当前对话选项立场',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<'companion' | 'glossary'>('companion');
  const [lines, setLines] = useState<DialogueLine[]>([]);
  const [options, setOptions] = useState<DialogueOption[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [modStatus, setModStatus] = useState<ModStatus>({
    connected: false,
    lastSeenAt: null,
    modVersion: null,
    port: 17890,
    activeConversation: null,
  });
  const [saveProgress, setSaveProgress] = useState<SaveProgress | null>(null);
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [previewStyle, setPreviewStyle] = useState<{ theme: ThemeId; bgAlpha: number } | null>(
    null,
  );
  const [glossary, setGlossary] = useState<GlossaryEntry[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const activeReqRef = useRef<string | null>(null);

  useEffect(() => {
    activeReqRef.current = activeRequestId;
  }, [activeRequestId]);

  const effectiveTheme = previewStyle?.theme ?? settings.theme;
  const effectiveBgAlpha = previewStyle?.bgAlpha ?? settings.bgAlpha;

  useEffect(() => {
    const api = window.discoApi;
    if (!api) return;

    void api.getSnapshot().then((snap) => {
      setLines(snap.lines);
      setOptions(snap.options);
      setModStatus(snap.modStatus);
      setSaveProgress(snap.saveProgress);
      setSettings(snap.settings);
      setGlossary(snap.glossary);
    });

    const offLine = api.onDialogueLine((line) => {
      setLines((prev) => {
        const next = [...prev, line];
        return next.length > 300 ? next.slice(-300) : next;
      });
      setSelectedLineId(line.id);
    });

    const offOptions = api.onDialogueOptions((opts) => {
      setOptions(opts);
    });

    const offStatus = api.onModStatus((status) => {
      setModStatus(status);
    });

    const offSave = api.onSaveProgress((progress) => {
      setSaveProgress(progress);
    });

    const offChunk = api.onStreamChunk((ev) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== ev.requestId) return m;
          if (ev.error) {
            return {
              ...m,
              content: ev.error,
              error: true,
              isStreaming: false,
            };
          }
          return {
            ...m,
            content: m.content + (ev.delta ?? ''),
            reasoning: ev.reasoningDelta ? (m.reasoning ?? '') + ev.reasoningDelta : m.reasoning,
            isStreaming: !ev.done,
          };
        }),
      );
      if (ev.done && activeReqRef.current === ev.requestId) {
        setActiveRequestId(null);
      }
    });

    const offShown = api.onWindowShown(() => {
      setTimeout(() => inputRef.current?.focus(), 60);
    });

    return () => {
      offLine();
      offOptions();
      offStatus();
      offSave();
      offChunk();
      offShown();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settingsOpen) {
        setPreviewStyle(null);
        setSettingsOpen(false);
        return;
      }
      void window.discoApi?.hideWindow();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen]);

  const focusedLine = useMemo(() => {
    if (selectedLineId) {
      const found = lines.find((l) => l.id === selectedLineId);
      if (found) return found;
    }
    return lines[lines.length - 1] ?? null;
  }, [lines, selectedLineId]);

  const triggerAsk = useCallback(
    (actionType: QuickActionType, customQuestion?: string) => {
      const api = window.discoApi;
      if (activeReqRef.current) return;

      const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const userText =
        actionType === 'custom'
          ? (customQuestion ?? '').trim()
          : QUICK_LABELS[actionType];
      if (!userText) return;

      setActiveTab('companion');
      setActiveRequestId(requestId);
      setMessages((prev) => [
        ...prev,
        {
          id: `u_${requestId}`,
          role: 'user',
          content: userText,
          timestamp: Date.now(),
        },
        {
          id: requestId,
          role: 'assistant',
          content: '',
          isStreaming: true,
          timestamp: Date.now(),
        },
      ]);

      if (!api) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === requestId
              ? {
                  ...m,
                  content: '当前为浏览器预览模式，请使用 Electron 伴侣窗口以调用 DeepSeek API。',
                  isStreaming: false,
                  error: true,
                }
              : m,
          ),
        );
        setActiveRequestId(null);
        return;
      }

      void api.ask({
        requestId,
        actionType,
        question: customQuestion,
        focusLineId: focusedLine?.id ?? null,
        includeOptions: actionType === 'options',
      });
    },
    [focusedLine],
  );

  const handleStopStream = () => {
    if (!activeRequestId) return;
    void window.discoApi?.abortAsk(activeRequestId);
    setActiveRequestId(null);
  };

  const handleSaveSettings = async (patch: Partial<AppSettings>) => {
    setPreviewStyle(null);
    if (!window.discoApi) {
      setSettings((s) => ({ ...s, ...patch }));
      return;
    }
    const updated = await window.discoApi.updateSettings(patch);
    setSettings(updated);
  };

  const handleCycleTheme = () => {
    const idx = THEME_ORDER.indexOf(effectiveTheme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    void handleSaveSettings({ theme: next });
  };

  const handleToggleEnglish = () => {
    void handleSaveSettings({ showEnglish: !settings.showEnglish });
  };

  const handleClearLines = () => {
    setLines([]);
    setOptions([]);
    setSelectedLineId(null);
    void window.discoApi?.clearLines();
  };

  const handleInjectDemo = () => {
    if (window.discoApi) {
      void window.discoApi.injectDemo();
      return;
    }
    const now = Date.now();
    setLines([
      {
        id: 'demo_1',
        kind: 'dialogue',
        speaker: '修辞学',
        text: '听听这个词：“道德国际”。听起来多么体面、多么理性，仿佛把炮舰涂成浅蓝色，炮弹就会带着渐进主义的温柔落下来。',
        englishText:
          'Listen to that word: "Moralintern". So polite, so reasonable — as if painting the aerostatics pale blue makes the shells land with incrementalist tenderness.',
        checkText: '[修辞学：中等 - 成功]',
        checkSuccess: true,
        timestamp: now - 1000,
      },
    ]);
  };

  const handleUpsertGlossary = async (
    term: string,
    category: GlossaryCategory,
    summary: string,
  ) => {
    if (!window.discoApi) {
      setGlossary((prev) => [
        { id: `local_${Date.now()}`, term, category, summary, updatedAt: Date.now() },
        ...prev,
      ]);
      return;
    }
    const next = await window.discoApi.upsertGlossary({
      term,
      category,
      summary,
      sourceLine: focusedLine?.text,
    });
    setGlossary(next);
  };

  const handleDeleteGlossary = async (id: string) => {
    if (!window.discoApi) {
      setGlossary((prev) => prev.filter((g) => g.id !== id));
      return;
    }
    const next = await window.discoApi.deleteGlossary(id);
    setGlossary(next);
  };

  const isStreaming = activeRequestId !== null;
  const missingKey = !settings.apiKey.trim();

  return (
    <div
      className="app-shell"
      data-theme={effectiveTheme}
      style={{ '--bg-alpha': String(effectiveBgAlpha) } as React.CSSProperties}
    >
      <header className="masthead">
        <div
          className="masthead-meta"
          title={`端口 127.0.0.1:${modStatus.port}${saveProgress ? ` · ${saveProgress.saveFileName}` : ''}`}
        >
          <span className={`masthead-state ${modStatus.connected ? 'live' : ''}`}>
            {modStatus.connected ? 'LIVE' : 'WAIT'}
          </span>
          {saveProgress && (
            <span>
              D{saveProgress.day} {saveProgress.timeFormatted} · {saveProgress.areaLabel}
            </span>
          )}
        </div>

        <nav className="masthead-nav">
          <button
            className={`nav-link ${activeTab === 'companion' ? 'active' : ''}`}
            onClick={() => setActiveTab('companion')}
          >
            伴侣
          </button>
          <button
            className={`nav-link ${activeTab === 'glossary' ? 'active' : ''}`}
            onClick={() => setActiveTab('glossary')}
          >
            词条{glossary.length > 0 ? `(${glossary.length})` : ''}
          </button>
          <span className="nav-sep">/</span>
          <button
            className="nav-link"
            onClick={handleCycleTheme}
            title="点击切换样式：极乐纸带 → 纯黑白极简 → 案卷批注"
          >
            {THEME_SHORT_LABEL[effectiveTheme]}
          </button>
          <button
            className={`nav-link ${missingKey ? 'attention' : ''}`}
            onClick={() => setSettingsOpen(true)}
            title={missingKey ? '请先填写 DeepSeek API Key' : '打开设置'}
          >
            设置
          </button>
          <button
            className="nav-link"
            onClick={() => void window.discoApi?.hideWindow()}
            title={`隐藏窗口 (${settings.hotkey} 呼出)`}
          >
            隐
          </button>
        </nav>
      </header>

      {activeTab === 'companion' ? (
        <main className="main-column">
          <DialogueFeed
            lines={lines}
            options={options}
            selectedLineId={selectedLineId}
            activeConversation={modStatus.activeConversation}
            showEnglish={settings.showEnglish}
            onSelectLine={(id) => setSelectedLineId(id)}
            onToggleEnglish={handleToggleEnglish}
            onClearLines={handleClearLines}
            onInjectDemo={handleInjectDemo}
            onAnalyzeOptions={() => triggerAsk('options')}
          />

          <div className="command-strip">
            <div className="command-group">
              <button
                className="cmd-link"
                disabled={isStreaming || lines.length === 0}
                onClick={() => triggerAsk('metaphor')}
              >
                拆隐喻
              </button>
              <button
                className="cmd-link"
                disabled={isStreaming || lines.length === 0}
                onClick={() => triggerAsk('lore')}
              >
                查名词
              </button>
              <button
                className="cmd-link"
                disabled={isStreaming || lines.length === 0}
                onClick={() => triggerAsk('plain')}
              >
                说人话
              </button>
              <button
                className="cmd-link"
                disabled={isStreaming || options.length === 0}
                onClick={() => triggerAsk('options')}
              >
                看选项
              </button>
            </div>
          </div>

          <AssistantPanel
            messages={messages}
            isStreaming={isStreaming}
            inputRef={inputRef}
            onSendQuestion={(q) => triggerAsk('custom', q)}
            onStopStream={handleStopStream}
            onClearChat={() => setMessages([])}
            onSaveToGlossary={(t, c, s) => void handleUpsertGlossary(t, c, s)}
          />
        </main>
      ) : (
        <GlossaryPanel
          entries={glossary}
          onUpsert={(t, c, s) => void handleUpsertGlossary(t, c, s)}
          onDelete={(id) => void handleDeleteGlossary(id)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          saveProgress={saveProgress}
          onPreviewTheme={(theme, bgAlpha) => setPreviewStyle({ theme, bgAlpha })}
          onSave={(patch) => void handleSaveSettings(patch)}
          onRefreshSave={() => {
            void window.discoApi?.refreshSave().then((p) => setSaveProgress(p));
          }}
          onClose={() => {
            setPreviewStyle(null);
            setSettingsOpen(false);
          }}
        />
      )}
    </div>
  );
}
