import React, { useMemo, useState } from 'react';
import type { ChatSession } from '../../electron/types';

interface HistoryDrawerProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  onClose: () => void;
}

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return `${hh}:${mm}`;
  }
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [sessions, query]);

  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="history-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span className="drawer-title">历史对话</span>
          <div className="drawer-head-actions">
            <button
              className="text-action confirm-link"
              onClick={() => {
                onNewSession();
                onClose();
              }}
            >
              + 新对话
            </button>
            <button className="text-action" onClick={onClose}>
              收起
            </button>
          </div>
        </div>

        {sessions.length > 4 && (
          <div className="drawer-search">
            <input
              className="line-input"
              placeholder="检索历史会话…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}

        <div className="drawer-list">
          {filtered.length === 0 ? (
            <div className="drawer-empty">
              {sessions.length === 0
                ? '暂无历史对话。直接提问后将自动保存于此。'
                : '没有匹配的会话。'}
            </div>
          ) : (
            filtered.map((session) => {
              const isActive = session.id === activeSessionId;
              const turnCount = Math.ceil(session.messages.length / 2);
              return (
                <div
                  key={session.id}
                  className={`drawer-item ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    onSelectSession(session.id);
                    onClose();
                  }}
                >
                  <div className="drawer-item-top">
                    <span className="drawer-item-title" title={session.title}>
                      {session.title}
                    </span>
                    <button
                      className="drawer-item-del"
                      title="删除这条历史对话"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSession(session.id);
                      }}
                    >
                      删
                    </button>
                  </div>
                  <div className="drawer-item-meta">
                    <span>{formatShortTime(session.updatedAt)}</span>
                    <span>· {turnCount} 轮</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
