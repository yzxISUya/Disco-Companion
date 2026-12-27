import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  DialogueLine,
  DialogueOption,
  GlossaryCategory,
  GlossaryEntry,
  ModStatus,
  SaveProgress,
  ThemeId,
} from '../electron/types';
import { AssistantPanel, type ChatMessage } from './components/AssistantPanel';
import { DialogueFeed } from './components/DialogueFeed';
import { DiscoTapeChrome } from './components/DiscoTapeChrome';
import { GlossaryPanel } from './components/GlossaryPanel';
import { SettingsModal } from './components/SettingsModal';

const FALLBACK_SETTINGS: AppSettings = {
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  hotkey: 'Alt+D',
  theme: 'disco',
  bgAlpha: 0.72,
  port: 17890,
  spoilerMode: 'moderate',
  showEnglish: true,
  saveDir: '',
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

    const offSettings = api.onSettingsChanged((next) => {
      setSettings(next);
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
      offSettings();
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

  const handleAsk = useCallback(
    (question: string) => {
      const api = window.discoApi;
      const trimmed = question.trim();
      if (!trimmed || activeReqRef.current) return;

      const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setActiveTab('companion');
      setActiveRequestId(requestId);
      setMessages((prev) => [
        ...prev,
        {
          id: `u_${requestId}`,
          role: 'user',
          content: trimmed,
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
                  content: '当前为浏览器预览模式，请通过 Electron 窗口运行以调用 DeepSeek API。',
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
        question: trimmed,
        focusLineId: focusedLine?.id ?? null,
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

  const handleToggleTheme = () => {
    const next: ThemeId = effectiveTheme === 'disco' ? 'mono' : 'disco';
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
        speaker: '你',
        text: '至少我的舌头还好。（摸摸你的舌头。）',
        timestamp: now - 3000,
      },
      {
        id: 'demo_2',
        kind: 'dialogue',
        speaker: '镜子',
        text: '并没有，你的鼻子像是脸庞中央的一个小气球。毕竟它为你*吸收*了那么多酒精。',
        timestamp: now - 2000,
      },
      {
        id: 'demo_3',
        kind: 'dialogue',
        speaker: '镜子',
        text: '看好了！',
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
      {effectiveTheme === 'disco' && <DiscoTapeChrome />}

      <div className="app-content">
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
              onClick={handleToggleTheme}
              title="点击切换主题：原版纸带 ↔ 黑白极简"
            >
              {effectiveTheme === 'disco' ? '原版' : '黑白'}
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
              title={`收起为圆形悬浮球 (${settings.hotkey} 切换)`}
            >
              隐
            </button>
          </nav>
        </header>

        {activeTab === 'companion' ? (
          <main className="main-column">
            <DialogueFeed
              theme={effectiveTheme}
              lines={lines}
              options={options}
              selectedLineId={selectedLineId}
              activeConversation={modStatus.activeConversation}
              showEnglish={settings.showEnglish}
              onSelectLine={(id) => setSelectedLineId(id)}
              onToggleEnglish={handleToggleEnglish}
              onClearLines={handleClearLines}
              onInjectDemo={handleInjectDemo}
            />

            <AssistantPanel
              theme={effectiveTheme}
              messages={messages}
              isStreaming={isStreaming}
              inputRef={inputRef}
              onSendQuestion={handleAsk}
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
      </div>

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
