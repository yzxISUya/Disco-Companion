import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { GlossaryCategory } from '../../electron/types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  isStreaming?: boolean;
  error?: boolean;
  timestamp: number;
}

interface AssistantPanelProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onSendQuestion: (question: string) => void;
  onStopStream: () => void;
  onClearChat: () => void;
  onSaveToGlossary: (term: string, category: GlossaryCategory, summary: string) => void;
}

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  messages,
  isStreaming,
  inputRef,
  onSendQuestion,
  onStopStream,
  onClearChat,
  onSaveToGlossary,
}) => {
  const [input, setInput] = useState('');
  const [savingMsgId, setSavingMsgId] = useState<string | null>(null);
  const [termDraft, setTermDraft] = useState('');
  const [categoryDraft, setCategoryDraft] = useState<GlossaryCategory>('世界观');
  const [summaryDraft, setSummaryDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = () => {
    const q = input.trim();
    if (!q || isStreaming) return;
    setInput('');
    onSendQuestion(q);
  };

  const openSaveBox = (msg: ChatMessage) => {
    setSavingMsgId(msg.id);
    setTermDraft('');
    setCategoryDraft('世界观');
    setSummaryDraft(msg.content.slice(0, 260));
  };

  const confirmSave = () => {
    if (!termDraft.trim() || !summaryDraft.trim()) return;
    onSaveToGlossary(termDraft.trim(), categoryDraft, summaryDraft.trim());
    setSavingMsgId(null);
  };

  // Group user + assistant message pairs into clean editorial turns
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
      <div className="reading-scroll" ref={listRef}>
        {turns.length === 0 ? (
          <div className="reading-empty">
            点选上方任意一句台词后，点击「拆隐喻 / 查名词 / 说人话 / 看选项」，或在下方直接输入问题。
          </div>
        ) : (
          turns.map((turn) => {
            const msg = turn.answer;
            return (
              <article key={turn.id} className="turn-block">
                {turn.query && <div className="turn-query">› {turn.query}</div>}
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
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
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
                          {turns.length > 0 && turn.id === turns[turns.length - 1].id && (
                            <button className="text-action" onClick={onClearChat}>
                              清屏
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
                              <button className="cmd-link" onClick={confirmSave}>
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

      <div className="prompt-bar">
        <span className="prompt-glyph">›</span>
        <textarea
          ref={inputRef}
          className="prompt-input"
          rows={1}
          placeholder="自由追问当前语境… (Enter 发送，Esc 退回游戏)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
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
    </section>
  );
};
