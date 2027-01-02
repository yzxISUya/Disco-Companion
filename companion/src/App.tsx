import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  ChatMessage,
  ChatMode,
  ChatSession,
  DialogueLine,
  DialogueOption,
  GlossaryCategory,
  GlossaryEntry,
  ModStatus,
  SaveProgress,
  ThemeId,
} from '../electron/types';
import { ArtGalleryPanel } from './components/ArtGalleryPanel';
import { AssistantPanel } from './components/AssistantPanel';
import { DialogueFeed } from './components/DialogueFeed';
import { DiscoTapeChrome } from './components/DiscoTapeChrome';
import { GlossaryPanel } from './components/GlossaryPanel';
import { HistoryDrawer } from './components/HistoryDrawer';
import { SettingsModal } from './components/SettingsModal';

const FALLBACK_SETTINGS: AppSettings = {
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-flash',
  temperature: null,
  topP: null,
  frequencyPenalty: null,
  presencePenalty: null,
  maxTokens: null,
  reasoningEffort: '',
  hotkey: 'Alt+D',
  theme: 'disco',
  chatMode: 'history',
  bgAlpha: 0.72,
  fontSize: 14,
  windowSizeMode: 'default',
  customWindowWidth: 450,
  customWindowHeight: 760,
  port: 17890,
  spoilerMode: 'moderate',
  customSystemPrompt: '',
  showEnglish: true,
  glossaryHighlight: false,
  saveDir: '',
  gameDir: '',
};

function makeSessionTitle(firstQuestion: string): string {
  const clean = firstQuestion.replace(/\s+/g, ' ').trim();
  if (clean.length <= 20) return clean || '新对话';
  return `${clean.slice(0, 20)}…`;
}

function makeContextBrief(line: DialogueLine | null): string | undefined {
  if (!line) return undefined;
  const clean = line.text.replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  const clipped = clean.length > 60 ? `${clean.slice(0, 60)}…` : clean;
  return `[${line.speaker}]: ${clipped}`;
}

function shouldAttachLiveForSession(
  session: ChatSession,
  currentLines: DialogueLine[],
  activeConv: string | null,
): boolean {
  if (currentLines.length === 0) return false;
  if (session.lastFocusLineId && currentLines.some((l) => l.id === session.lastFocusLineId)) {
    return true;
  }
  const latestConv = activeConv ?? currentLines[currentLines.length - 1]?.conversationTitle ?? null;
  if (session.boundConversation && latestConv && session.boundConversation === latestConv) {
    return true;
  }
  return false;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'companion' | 'glossary' | 'art'>('companion');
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
  const [previewAppearance, setPreviewAppearance] = useState<{
    theme: ThemeId;
    chatMode: ChatMode;
    bgAlpha: number;
    fontSize: number;
  } | null>(null);
  const [glossary, setGlossary] = useState<GlossaryEntry[]>([]);
  const [focusedGlossaryId, setFocusedGlossaryId] = useState<string | null>(null);

  // Persistent multi-session state (history mode)
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [attachLiveContext, setAttachLiveContext] = useState<boolean>(true);
  // Ephemeral in-memory state (minimal mode — never saved to disk)
  const [minimalMessages, setMinimalMessages] = useState<ChatMessage[]>([]);

  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const activeReqRef = useRef<string | null>(null);
  const streamTargetRef = useRef<{
    requestId: string;
    mode: ChatMode;
    sessionId: string | null;
  } | null>(null);
  const sessionsRef = useRef<ChatSession[]>([]);
  const rafFlushRef = useRef<number | null>(null);
  const deletedSessionIdsRef = useRef<Set<string>>(new Set());
  const handleStopStreamRef = useRef<() => void>(() => {});

  const commitSessions = useCallback(
    (updater: (prev: ChatSession[]) => ChatSession[], immediate = true): ChatSession[] => {
      const next = updater(sessionsRef.current);
      sessionsRef.current = next;
      if (immediate) {
        if (rafFlushRef.current !== null) {
          cancelAnimationFrame(rafFlushRef.current);
          rafFlushRef.current = null;
        }
        setSessions(next);
      } else if (rafFlushRef.current === null) {
        rafFlushRef.current = requestAnimationFrame(() => {
          rafFlushRef.current = null;
          setSessions(sessionsRef.current);
        });
      }
      return next;
    },
    [],
  );

  const effectiveTheme = previewAppearance?.theme ?? settings.theme;
  const effectiveChatMode = previewAppearance?.chatMode ?? settings.chatMode;
  const effectiveBgAlpha = previewAppearance?.bgAlpha ?? settings.bgAlpha;
  const effectiveFontSize = previewAppearance?.fontSize ?? settings.fontSize;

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
      sessionsRef.current = snap.sessions;
      setSessions(snap.sessions);
      if (snap.sessions.length > 0) {
        const first = snap.sessions[0];
        setActiveSessionId(first.id);
        setAttachLiveContext(
          shouldAttachLiveForSession(first, snap.lines, snap.modStatus.activeConversation),
        );
      }
    });

    const offLine = api.onDialogueLine((line) => {
      setLines((prev) => {
        const next = [...prev, line];
        return next.length > 300 ? next.slice(-300) : next;
      });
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
      const target = streamTargetRef.current;
      const applyToList = (list: ChatMessage[]): ChatMessage[] =>
        list.map((m) => {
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
        });

      if (target && target.requestId === ev.requestId && target.mode === 'minimal') {
        setMinimalMessages((prev) => applyToList(prev));
      } else if (target && target.requestId === ev.requestId && target.sessionId) {
        const sid = target.sessionId;
        if (
          !deletedSessionIdsRef.current.has(sid) &&
          sessionsRef.current.some((s) => s.id === sid)
        ) {
          const isFinal = Boolean(ev.done || ev.error);
          const nextList = commitSessions(
            (prev) =>
              prev.map((s) =>
                s.id === sid
                  ? {
                      ...s,
                      messages: applyToList(s.messages),
                      updatedAt: Date.now(),
                    }
                  : s,
              ),
            isFinal,
          );
          if (ev.done) {
            const finished = nextList.find((s) => s.id === sid);
            if (finished) {
              void window.discoApi?.saveSession(finished);
            }
          }
        }
      }

      if (ev.done && activeReqRef.current === ev.requestId) {
        activeReqRef.current = null;
        setActiveRequestId(null);
        streamTargetRef.current = null;
      }
    });

    const offShown = api.onWindowShown(() => {
      setTimeout(() => inputRef.current?.focus(), 60);
    });

    return () => {
      if (rafFlushRef.current !== null) {
        cancelAnimationFrame(rafFlushRef.current);
        rafFlushRef.current = null;
      }
      offLine();
      offOptions();
      offStatus();
      offSave();
      offSettings();
      offChunk();
      offShown();
    };
  }, [commitSessions]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settingsOpen) {
        setPreviewAppearance(null);
        setSettingsOpen(false);
        return;
      }
      if (drawerOpen) {
        setDrawerOpen(false);
        return;
      }
      if (activeReqRef.current) {
        e.preventDefault();
        handleStopStreamRef.current();
        return;
      }
      void window.discoApi?.hideWindow();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, drawerOpen]);

  // Close drawer automatically if user switches to minimal mode
  useEffect(() => {
    if (effectiveChatMode === 'minimal' && drawerOpen) {
      setDrawerOpen(false);
    }
  }, [effectiveChatMode, drawerOpen]);

  // Release pinned focus automatically if the line was evicted past the 300-line buffer
  useEffect(() => {
    if (selectedLineId && !lines.some((l) => l.id === selectedLineId)) {
      setSelectedLineId(null);
    }
  }, [lines, selectedLineId]);

  const focusedLine = useMemo(() => {
    if (selectedLineId) {
      const found = lines.find((l) => l.id === selectedLineId);
      if (found) return found;
    }
    return lines[lines.length - 1] ?? null;
  }, [lines, selectedLineId]);

  const activeSession = useMemo(() => {
    if (!activeSessionId) return null;
    return sessions.find((s) => s.id === activeSessionId) ?? null;
  }, [sessions, activeSessionId]);

  const displayedMessages = useMemo(() => {
    if (effectiveChatMode === 'minimal') return minimalMessages;
    return activeSession?.messages ?? [];
  }, [effectiveChatMode, minimalMessages, activeSession]);

  const handleAsk = useCallback(
    (question: string) => {
      const api = window.discoApi;
      const trimmed = question.trim();
      if (!trimmed || activeReqRef.current) return;

      const now = Date.now();
      const requestId = `req_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const includeLiveContext =
        effectiveChatMode === 'minimal' || !activeSessionId ? true : attachLiveContext;
      const contextBrief = includeLiveContext ? makeContextBrief(focusedLine) : undefined;
      const boundConv = includeLiveContext
        ? focusedLine?.conversationTitle ?? modStatus.activeConversation ?? null
        : undefined;
      const boundFocusId = includeLiveContext ? focusedLine?.id ?? null : undefined;

      const userMsg: ChatMessage = {
        id: `u_${requestId}`,
        role: 'user',
        content: trimmed,
        contextBrief,
        timestamp: now,
      };
      const assistantMsg: ChatMessage = {
        id: requestId,
        role: 'assistant',
        content: '',
        isStreaming: true,
        timestamp: now,
      };

      // Extract clean prior turns for multi-turn conversation continuity in BOTH modes
      const priorHistory = displayedMessages
        .filter((m) => !m.error && !m.isStreaming && m.content.trim().length > 0)
        .map((m) => ({
          role: m.role,
          content: m.content,
          contextBrief: m.contextBrief,
        }));

      setActiveTab('companion');
      activeReqRef.current = requestId;
      setActiveRequestId(requestId);

      if (effectiveChatMode === 'minimal') {
        streamTargetRef.current = { requestId, mode: 'minimal', sessionId: null };
        setMinimalMessages((prev) => [...prev, userMsg, assistantMsg]);
      } else {
        let targetSessionId = activeSessionId;
        const existing = targetSessionId
          ? sessionsRef.current.find((s) => s.id === targetSessionId)
          : undefined;

        if (!existing) {
          targetSessionId = `sess_${now}_${Math.random().toString(36).slice(2, 6)}`;
          const newSession: ChatSession = {
            id: targetSessionId,
            title: makeSessionTitle(trimmed),
            messages: [userMsg, assistantMsg],
            boundConversation: boundConv ?? null,
            lastFocusLineId: boundFocusId ?? null,
            createdAt: now,
            updatedAt: now,
          };
          commitSessions((prev) => [newSession, ...prev], true);
          setActiveSessionId(targetSessionId);
          setAttachLiveContext(true);
          void api?.saveSession(newSession);
        } else {
          const updated: ChatSession = {
            ...existing,
            messages: [...existing.messages, userMsg, assistantMsg],
            boundConversation:
              boundConv !== undefined ? boundConv : existing.boundConversation ?? null,
            lastFocusLineId:
              boundFocusId !== undefined ? boundFocusId : existing.lastFocusLineId ?? null,
            updatedAt: now,
          };
          commitSessions((prev) => [updated, ...prev.filter((s) => s.id !== existing.id)], true);
          void api?.saveSession(updated);
        }

        streamTargetRef.current = {
          requestId,
          mode: 'history',
          sessionId: targetSessionId,
        };
      }

      if (!api) {
        const errText = '当前为浏览器预览模式，请通过 Electron 窗口运行以调用模型 API。';
        if (effectiveChatMode === 'minimal') {
          setMinimalMessages((prev) =>
            prev.map((m) =>
              m.id === requestId ? { ...m, content: errText, isStreaming: false, error: true } : m,
            ),
          );
        } else if (streamTargetRef.current?.sessionId) {
          const sid = streamTargetRef.current.sessionId;
          commitSessions(
            (prev) =>
              prev.map((s) =>
                s.id === sid
                  ? {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === requestId
                          ? { ...m, content: errText, isStreaming: false, error: true }
                          : m,
                      ),
                    }
                  : s,
              ),
            true,
          );
        }
        activeReqRef.current = null;
        setActiveRequestId(null);
        streamTargetRef.current = null;
        return;
      }

      void api.ask({
        requestId,
        question: trimmed,
        focusLineId: includeLiveContext ? focusedLine?.id ?? null : null,
        includeLiveContext,
        history: priorHistory,
      });
    },
    [
      displayedMessages,
      effectiveChatMode,
      activeSessionId,
      attachLiveContext,
      focusedLine,
      modStatus.activeConversation,
      commitSessions,
    ],
  );

  const handleStopStream = () => {
    const reqId = activeReqRef.current ?? activeRequestId;
    if (!reqId) return;
    const target = streamTargetRef.current;

    void window.discoApi?.abortAsk(reqId);
    activeReqRef.current = null;
    setActiveRequestId(null);
    streamTargetRef.current = null;

    const finalizeList = (list: ChatMessage[]): ChatMessage[] =>
      list.map((m) => {
        if (m.id !== reqId) return m;
        const hasOutput = m.content.trim().length > 0 || Boolean(m.reasoning?.trim());
        return {
          ...m,
          content: hasOutput ? m.content : '（已停止生成）',
          error: hasOutput ? m.error : true,
          isStreaming: false,
        };
      });

    if (target && target.requestId === reqId && target.mode === 'minimal') {
      setMinimalMessages((prev) => finalizeList(prev));
    } else if (target && target.requestId === reqId && target.sessionId) {
      const sid = target.sessionId;
      if (
        !deletedSessionIdsRef.current.has(sid) &&
        sessionsRef.current.some((s) => s.id === sid)
      ) {
        const nextList = commitSessions(
          (prev) =>
            prev.map((s) =>
              s.id === sid ? { ...s, messages: finalizeList(s.messages), updatedAt: Date.now() } : s,
            ),
          true,
        );
        const finished = nextList.find((s) => s.id === sid);
        if (finished) {
          void window.discoApi?.saveSession(finished);
        }
      }
    }
  };
  handleStopStreamRef.current = handleStopStream;

  const handleResetCurrentChat = () => {
    if (activeReqRef.current) {
      handleStopStream();
    }
    setAttachLiveContext(true);
    if (effectiveChatMode === 'minimal') {
      setMinimalMessages([]);
    } else {
      setActiveSessionId(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const handleDeleteSession = async (id: string) => {
    // Abort without re-saving if the deleted session is the one currently streaming
    if (activeReqRef.current && streamTargetRef.current?.sessionId === id) {
      const reqId = activeReqRef.current;
      void window.discoApi?.abortAsk(reqId);
      activeReqRef.current = null;
      setActiveRequestId(null);
      streamTargetRef.current = null;
    }

    deletedSessionIdsRef.current.add(id);
    commitSessions((prev) => prev.filter((s) => s.id !== id), true);

    if (activeSessionId === id) {
      setActiveSessionId(null);
      setAttachLiveContext(true);
    }

    if (window.discoApi) {
      await window.discoApi.deleteSession(id);
    }
  };

  const handleSaveSettings = async (
    patch: Partial<AppSettings>,
  ): Promise<{ hotkeyError?: string }> => {
    setPreviewAppearance(null);
    if (!window.discoApi) {
      setSettings((s) => ({ ...s, ...patch }));
      return {};
    }
    const res = await window.discoApi.updateSettings(patch);
    setSettings(res.settings);
    return { hotkeyError: res.hotkeyError };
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
    setSelectedLineId(null);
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
    id?: string,
  ) => {
    const existing = id ? glossary.find((g) => g.id === id) : undefined;
    const sourceLine = existing ? existing.sourceLine : focusedLine?.text;
    if (!window.discoApi) {
      setGlossary((prev) => {
        if (id) {
          return prev.map((g) =>
            g.id === id ? { ...g, term, category, summary, updatedAt: Date.now() } : g,
          );
        }
        return [
          { id: `local_${Date.now()}`, term, category, summary, sourceLine, updatedAt: Date.now() },
          ...prev,
        ];
      });
      return;
    }
    const next = await window.discoApi.upsertGlossary({
      id,
      term,
      category,
      summary,
      sourceLine,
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
  const isLocalApi = (() => {
    try {
      const host = new URL(settings.apiBaseUrl.trim()).hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    } catch {
      return false;
    }
  })();
  const missingKey = !settings.apiKey.trim() && !isLocalApi;

  return (
    <div
      className="app-shell"
      data-theme={effectiveTheme}
      style={
        {
          '--bg-alpha': String(effectiveBgAlpha),
          '--font-size-base': `${effectiveFontSize}px`,
        } as React.CSSProperties
      }
    >
      {effectiveTheme === 'disco' && <DiscoTapeChrome />}

      <div className="app-content">
        <header className={`masthead ${drawerOpen ? 'no-drag' : ''}`}>
          <div className="masthead-left">
            {effectiveChatMode === 'history' && (
              <>
                <button
                  className={`nav-link drawer-trigger ${drawerOpen ? 'active' : ''}`}
                  onClick={() => {
                    if (settingsOpen) {
                      setPreviewAppearance(null);
                      setSettingsOpen(false);
                    }
                    setDrawerOpen((v) => !v);
                  }}
                  title="展开 / 收起历史对话侧边栏"
                >
                  历史
                </button>
                <span className="nav-sep">·</span>
              </>
            )}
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
          </div>

          <nav className="masthead-nav">
            <button
              className={`nav-link ${!settingsOpen && activeTab === 'companion' ? 'active' : ''}`}
              onClick={() => {
                if (settingsOpen) {
                  setPreviewAppearance(null);
                  setSettingsOpen(false);
                }
                setActiveTab('companion');
              }}
            >
              伴侣
            </button>
            <button
              className={`nav-link ${!settingsOpen && activeTab === 'glossary' ? 'active' : ''}`}
              onClick={() => {
                if (settingsOpen) {
                  setPreviewAppearance(null);
                  setSettingsOpen(false);
                }
                setActiveTab('glossary');
              }}
            >
              词条{glossary.length > 0 ? `(${glossary.length})` : ''}
            </button>
            <button
              className={`nav-link ${!settingsOpen && activeTab === 'art' ? 'active' : ''}`}
              onClick={() => {
                if (settingsOpen) {
                  setPreviewAppearance(null);
                  setSettingsOpen(false);
                }
                setDrawerOpen(false);
                setActiveTab('art');
              }}
              title="选择性浏览并导出游戏美术原画与插图"
            >
              图鉴
            </button>
            <span className="nav-sep">/</span>
            <button
              className="nav-link"
              onClick={handleToggleTheme}
              title="点击切换主题风格：原版纸带 ↔ 黑白极简"
            >
              {effectiveTheme === 'disco' ? '原版' : '黑白'}
            </button>
            <button
              className={`nav-link ${settingsOpen ? 'active' : missingKey ? 'attention' : ''}`}
              onClick={() => {
                setDrawerOpen(false);
                if (settingsOpen) {
                  setPreviewAppearance(null);
                  setSettingsOpen(false);
                } else {
                  setSettingsOpen(true);
                }
              }}
              title={missingKey ? '请先填写 API Key' : '打开 / 关闭设置'}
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

        {settingsOpen ? (
          <SettingsModal
            settings={settings}
            saveProgress={saveProgress}
            onPreviewAppearance={(theme, chatMode, bgAlpha, fontSize) =>
              setPreviewAppearance({ theme, chatMode, bgAlpha, fontSize })
            }
            onSave={(patch) => handleSaveSettings(patch)}
            onRefreshSave={() => {
              void window.discoApi?.refreshSave().then((p) => setSaveProgress(p));
            }}
            onClose={() => {
              setPreviewAppearance(null);
              setSettingsOpen(false);
            }}
          />
        ) : activeTab === 'companion' ? (
          <main className="main-column">
            <DialogueFeed
              theme={effectiveTheme}
              lines={lines}
              options={options}
              selectedLineId={selectedLineId}
              activeConversation={modStatus.activeConversation}
              showEnglish={settings.showEnglish}
              glossary={glossary}
              glossaryHighlightEnabled={settings.glossaryHighlight}
              onSelectLine={(id) => {
                setSelectedLineId(id);
                setAttachLiveContext(true);
              }}
              onOpenGlossaryEntry={(entryId) => {
                setFocusedGlossaryId(entryId);
                setActiveTab('glossary');
              }}
              onToggleEnglish={handleToggleEnglish}
              onClearLines={handleClearLines}
              onInjectDemo={handleInjectDemo}
            />

            <AssistantPanel
              theme={effectiveTheme}
              chatMode={effectiveChatMode}
              sessionKey={effectiveChatMode === 'minimal' ? 'minimal' : activeSessionId ?? 'new'}
              messages={displayedMessages}
              isStreaming={isStreaming}
              hasLiveLines={lines.length > 0}
              attachLiveContext={
                effectiveChatMode === 'minimal' || !activeSessionId ? true : attachLiveContext
              }
              onToggleAttachLiveContext={() => setAttachLiveContext((v) => !v)}
              inputRef={inputRef}
              onSendQuestion={handleAsk}
              onStopStream={handleStopStream}
              onResetCurrentChat={handleResetCurrentChat}
              onSaveToGlossary={(t, c, s) => void handleUpsertGlossary(t, c, s)}
            />
          </main>
        ) : activeTab === 'glossary' ? (
          <GlossaryPanel
            entries={glossary}
            highlightEnabled={settings.glossaryHighlight}
            focusedEntryId={focusedGlossaryId}
            onClearFocusedEntry={() => setFocusedGlossaryId(null)}
            onUpsert={(t, c, s, id) => void handleUpsertGlossary(t, c, s, id)}
            onDelete={(id) => void handleDeleteGlossary(id)}
          />
        ) : (
          <ArtGalleryPanel
            theme={effectiveTheme}
            gameDir={settings.gameDir}
            onGameDirUpdated={(nextDir) => {
              setSettings((prev) => ({ ...prev, gameDir: nextDir }));
            }}
          />
        )}
      </div>

      {drawerOpen && effectiveChatMode === 'history' && (
        <HistoryDrawer
          theme={effectiveTheme}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSelectSession={(id) => {
            if (activeReqRef.current && streamTargetRef.current?.sessionId !== id) {
              handleStopStream();
            }
            const targetSession = sessionsRef.current.find((s) => s.id === id);
            setActiveSessionId(id);
            setAttachLiveContext(
              targetSession
                ? shouldAttachLiveForSession(targetSession, lines, modStatus.activeConversation)
                : true,
            );
            setActiveTab('companion');
          }}
          onNewSession={() => {
            if (activeReqRef.current) {
              handleStopStream();
            }
            setActiveSessionId(null);
            setAttachLiveContext(true);
            setActiveTab('companion');
            setTimeout(() => inputRef.current?.focus(), 40);
          }}
          onDeleteSession={(id) => void handleDeleteSession(id)}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
}
