import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ChatMessage, ChatMode, GlossaryCategory, ThemeId } from '../../electron/types';
import { stripMarkdownForNote } from '../utils/glossaryMatcher';

interface AssistantPanelProps {
  theme: ThemeId;
  chatMode: ChatMode;
  sessionKey: string;
  messages: ChatMessage[];
  isStreaming: boolean;
  hasLiveLines: boolean;
  attachLiveContext: boolean;
  onToggleAttachLiveContext: () => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onSendQuestion: (question: string) => void;
  onStopStream: () => void;
  onResetCurrentChat: () => void;
  onSaveToGlossary: (term: string, category: GlossaryCategory, summary: string) => void;
}

const NEAR_BOTTOM_THRESHOLD = 36;
const REMARK_PLUGINS = [remarkGfm];

const MarkdownBody = React.memo(({ content }: { content: string }) => (
  <ReactMarkdown remarkPlugins={REMARK_PLUGINS}>{content}</ReactMarkdown>
));
MarkdownBody.displayName = 'MarkdownBody';

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  theme,
  chatMode,
  sessionKey,
  messages,
  isStreaming,
  hasLiveLines,
  attachLiveContext,
  onToggleAttachLiveContext,
  inputRef,
  onSendQuestion,
  onStopStream,
  onResetCurrentChat,
  onSaveToGlossary,
}) => {
  const [input, setInput] = useState('');
  const [savingMsgId, setSavingMsgId] = useState<string | null>(null);
  const [termDraft, setTermDraft] = useState('');
  const [categoryDraft, setCategoryDraft] = useState<GlossaryCategory>('世界观');
  const [summaryDraft, setSummaryDraft] = useState('');
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);

  const scrollToBottom = () => {
    const el = listRef.current;
    if (!el) return;
    shouldAutoScrollRef.current = true;
    setShowScrollBottom(false);
    el.scrollTop = el.scrollHeight;
  };

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance <= NEAR_BOTTOM_THRESHOLD;
    shouldAutoScrollRef.current = nearBottom;
    setShowScrollBottom(!nearBottom);
  };

  // Re-engage auto-scroll when switching sessions or clearing chat
  useEffect(() => {
    shouldAutoScrollRef.current = true;
    setShowScrollBottom(false);
    const id = requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [sessionKey]);

  // Follow streaming output ONLY when user has not scrolled up to read earlier text
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (messages.length === 0) {
      shouldAutoScrollRef.current = true;
      setShowScrollBottom(false);
      return;
    }
    if (shouldAutoScrollRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      setShowScrollBottom(distance > NEAR_BOTTOM_THRESHOLD);
    }
  }, [messages]);

  const handleSubmit = () => {
    const q = input.trim();
    if (!q || isStreaming) return;
    setInput('');
    shouldAutoScrollRef.current = true;
    setShowScrollBottom(false);
    onSendQuestion(q);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const openSaveBox = (msg: ChatMessage) => {
    setSavingMsgId(msg.id);
    setTermDraft('');
    setCategoryDraft('世界观');
    setSummaryDraft(stripMarkdownForNote(msg.content, 280));
  };

  const confirmSave = () => {
    if (!termDraft.trim() || !summaryDraft.trim()) return;
    onSaveToGlossary(termDraft.trim(), categoryDraft, summaryDraft.trim());
    setSavingMsgId(null);
  };

  const turns: Array<{ id: string; query?: string; answer?: ChatMessage }> = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === 'user') {
      const next = messages[i + 1];
      if (next && next.role === 'assistant') {
        turns.push({ id: next.id, query: m.content, answer: next });
        i += 1;
      } else {
        turns.push({ id: m.id, query: m.content });
      }
    } else {
      turns.push({ id: m.id, answer: m });
    }
  }

  return (
    <section className="reading-pane">
      <div className="reading-scroll-wrap">
        <div className="reading-scroll" ref={listRef} onScroll={handleListScroll}>
        {turns.length === 0 ? (
          <div className="reading-empty">
            选中上方任意台词作为焦点，在下方直接输入想问的隐喻、背景或专有名词。
          </div>
        ) : (
          turns.map((turn) => {
            const msg = turn.answer;
            return (
              <article key={turn.id} className="turn-block">
                {turn.query && (
                  <div className="turn-query">
                    <span className="turn-query-prefix">你 – </span>
                    {turn.query}
                  </div>
                )}
                {msg && (
                  <div className={`turn-answer ${msg.error ? 'error' : ''}`}>
                    {msg.reasoning && (
                      <details className="reasoning-details">
                        <summary>推理过程</summary>
                        <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{msg.reasoning}</div>
                      </details>
                    )}

                    <div className="prose">
                      {msg.content ? (
                        <MarkdownBody content={msg.content} />
                      ) : msg.isStreaming ? (
                        <span style={{ color: 'var(--ink-muted)' }}>正在解析上下文…</span>
                      ) : null}
                    </div>

                    {!msg.isStreaming && !msg.error && msg.content && (
                      <>
                        <div className="turn-actions">
                          <button className="text-action" onClick={() => openSaveBox(msg)}>
                            记入词条
                          </button>
                          {turn.id === turns[turns.length - 1].id && (
                            <button className="text-action" onClick={onResetCurrentChat}>
                              {chatMode === 'history' ? '新对话' : '清屏'}
                            </button>
                          )}
                        </div>

                        {savingMsgId === msg.id && (
                          <div className="inline-editor">
                            <div style={{ display: 'flex', gap: 10 }}>
                              <input
                                className="line-input"
                                placeholder="词条名（如：道德国际、灰域）"
                                value={termDraft}
                                onChange={(e) => setTermDraft(e.target.value)}
                              />
                              <select
                                className="line-select"
                                value={categoryDraft}
                                onChange={(e) =>
                                  setCategoryDraft(e.target.value as GlossaryCategory)
                                }
                              >
                                <option value="世界观">世界观</option>
                                <option value="政治/哲学">政治/哲学</option>
                                <option value="派系/人物">派系/人物</option>
                                <option value="其他">其他</option>
                              </select>
                            </div>
                            <textarea
                              className="line-input"
                              rows={3}
                              value={summaryDraft}
                              onChange={(e) => setSummaryDraft(e.target.value)}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 14 }}>
                              <button
                                className="text-action"
                                onClick={() => setSavingMsgId(null)}
                              >
                                取消
                              </button>
                              <button className="text-action confirm-link" onClick={confirmSave}>
                                保存
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
        </div>
        {showScrollBottom && (
          <button
            type="button"
            className="scroll-bottom-pill"
            onClick={scrollToBottom}
            title="滚动到最新回复并恢复自动跟随"
          >
            ↓ {isStreaming ? '跟随输出' : '回到底部'}
          </button>
        )}
      </div>

      {chatMode === 'history' && messages.length > 0 && hasLiveLines && !attachLiveContext && (
        <div className="context-detach-bar">
          <span>历史会话续聊 · 已隔离当前游戏台词</span>
          <button
            type="button"
            className="text-action confirm-link"
            onClick={onToggleAttachLiveContext}
          >
            附加当前台词
          </button>
        </div>
      )}

      {theme === 'disco' ? (
        <div className="disco-composer">
          <textarea
            ref={inputRef}
            className="prompt-input disco-textarea"
            rows={1}
            placeholder="针对当前对话提问… (Enter 发送，Esc 收起)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleInputKeyDown}
          />
          {isStreaming ? (
            <button
              type="button"
              className="disco-continue-btn active"
              onClick={onStopStream}
            >
              <span className="disco-continue-label">停止 ■</span>
              <span className="disco-key-cap">ESC</span>
            </button>
          ) : (
            <button
              type="button"
              className={`disco-continue-btn ${input.trim() ? 'active' : ''}`}
              disabled={!input.trim()}
              onClick={handleSubmit}
            >
              <span className="disco-continue-label">提问 ▶</span>
              <span className="disco-key-cap">↵</span>
            </button>
          )}
        </div>
      ) : (
        <div className="prompt-bar">
          <span className="prompt-glyph">›</span>
          <textarea
            ref={inputRef}
            className="prompt-input"
            rows={1}
            placeholder="针对当前对话提问… (Enter 发送，Esc 收起)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleInputKeyDown}
          />
          {isStreaming ? (
            <button className="prompt-submit" onClick={onStopStream}>
              停止
            </button>
          ) : (
            <button className="prompt-submit" onClick={handleSubmit} disabled={!input.trim()}>
              发送
            </button>
          )}
        </div>
      )}
    </section>
  );
};
