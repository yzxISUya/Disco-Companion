import React, { useMemo, useState } from 'react';
import type { ChatSession, ThemeId } from '../../electron/types';

interface HistoryDrawerProps {
  theme: ThemeId;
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
  theme,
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

  const isDisco = theme === 'disco';

  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside
        className={`history-drawer ${isDisco ? 'history-drawer-disco' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {isDisco && (
          <>
            {/* Left translucent silver-olive filmstrip edge seamlessly aligned with main tape */}
            <div className="drawer-disco-edge-left" aria-hidden="true">
              <svg className="disco-rail-svg" viewBox="0 0 18 760" preserveAspectRatio="none">
                <rect x="0" y="0" width="11" height="760" fill="rgba(164, 166, 154, 0.30)" />
                <line
                  x1="11"
                  y1="0"
                  x2="11"
                  y2="760"
                  stroke="rgba(220, 218, 204, 0.24)"
                  strokeWidth="0.7"
                />
                <g stroke="rgba(42, 43, 38, 0.38)" strokeWidth="0.8">
                  <line x1="0" y1="60" x2="6" y2="60" />
                  <line x1="0" y1="150" x2="4" y2="150" />
                  <line x1="0" y1="240" x2="6" y2="240" />
                  <line x1="0" y1="360" x2="6" y2="360" />
                  <line x1="0" y1="480" x2="4" y2="480" />
                  <line x1="0" y1="600" x2="6" y2="600" />
                  <line x1="0" y1="690" x2="4" y2="690" />
                </g>
              </svg>
            </div>

            {/* Right delicate wire guide with curved caps + silver tape edge */}
            <div className="drawer-disco-edge-right" aria-hidden="true">
              <svg className="disco-rail-svg" viewBox="0 0 18 760" preserveAspectRatio="none">
                <path
                  d="M 2 46 C 2 41, 8 41, 8 46"
                  fill="none"
                  stroke="rgba(212, 208, 194, 0.38)"
                  strokeWidth="0.85"
                />
                <line
                  x1="5"
                  y1="43"
                  x2="5"
                  y2="670"
                  stroke="rgba(212, 208, 194, 0.30)"
                  strokeWidth="0.8"
                />
                <path
                  d="M 2 668 C 2 673, 8 673, 8 668"
                  fill="none"
                  stroke="rgba(212, 208, 194, 0.38)"
                  strokeWidth="0.85"
                />
                <rect x="12" y="0" width="6" height="760" fill="rgba(164, 166, 154, 0.24)" />
                <line
                  x1="12"
                  y1="0"
                  x2="12"
                  y2="760"
                  stroke="rgba(220, 218, 204, 0.22)"
                  strokeWidth="0.7"
                />
              </svg>
            </div>
          </>
        )}

        <div className="drawer-inner">
          <div className="drawer-head">
            <span className="drawer-title">{isDisco ? '磁带档案' : '历史对话'}</span>
            <div className="drawer-head-actions">
              {!isDisco && (
                <button
                  type="button"
                  className="text-action confirm-link"
                  onClick={() => {
                    onNewSession();
                    onClose();
                  }}
                >
                  + 新对话
                </button>
              )}
              <button type="button" className="text-action" onClick={onClose}>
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
                  ? '暂无记录。直接提问后，对话将自动归档于此。'
                  : '未检索到匹配记录。'}
              </div>
            ) : (
              filtered.map((session, idx) => {
                const isActive = session.id === activeSessionId;
                const turnCount = Math.ceil(session.messages.length / 2);
                const code = String(filtered.length - idx).padStart(2, '0');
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
                        {isDisco && <span className="drawer-item-index">{code} – </span>}
                        {session.title}
                      </span>
                      <button
                        type="button"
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

          {isDisco && (
            <div className="drawer-disco-foot">
              <button
                type="button"
                className="disco-continue-btn active drawer-new-btn"
                onClick={() => {
                  onNewSession();
                  onClose();
                }}
              >
                <span className="disco-continue-label">新对话 ▶</span>
                <span className="disco-key-cap">+</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
