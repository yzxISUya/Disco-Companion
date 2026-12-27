import React, { useEffect, useRef, useState } from 'react';
import type { DialogueLine, DialogueOption } from '../../electron/types';

interface DialogueFeedProps {
  lines: DialogueLine[];
  options: DialogueOption[];
  selectedLineId: string | null;
  activeConversation: string | null;
  showEnglish: boolean;
  onSelectLine: (id: string) => void;
  onToggleEnglish: () => void;
  onClearLines: () => void;
  onInjectDemo: () => void;
  onAnalyzeOptions: () => void;
}

export const DialogueFeed: React.FC<DialogueFeedProps> = ({
  lines,
  options,
  selectedLineId,
  activeConversation,
  showEnglish,
  onSelectLine,
  onToggleEnglish,
  onClearLines,
  onInjectDemo,
  onAnalyzeOptions,
}) => {
  const [expanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [lines.length, options.length, expanded, showEnglish]);

  const effectiveSelectedId =
    selectedLineId && lines.some((l) => l.id === selectedLineId)
      ? selectedLineId
      : lines[lines.length - 1]?.id ?? null;

  return (
    <section className={`dialogue-strip ${expanded ? 'expanded' : ''}`}>
      <div className="strip-bar">
        <div className="strip-bar-left">
          <span>对话流 · {lines.length}</span>
          {activeConversation && <span> · {activeConversation}</span>}
        </div>
        <div className="strip-bar-right">
          <button
            className="text-action"
            onClick={() => setExpanded((v) => !v)}
            title="切换对话区高度"
          >
            {expanded ? '收起' : '展开'}
          </button>
          <button
            className="text-action"
            onClick={onToggleEnglish}
            title="切换英文原文对照"
          >
            {showEnglish ? '隐英' : '显英'}
          </button>
          {lines.length > 0 && (
            <button className="text-action" onClick={onClearLines} title="清空对话记录">
              清空
            </button>
          )}
        </div>
      </div>

      <div className="dialogue-scroll" ref={listRef}>
        {lines.length === 0 ? (
          <div className="empty-note">
            <p>进入游戏对话后，台词与技能插话将自动同步于此（Alt+D 呼出/隐藏，Esc 立即退回游戏）。</p>
            <button className="cmd-link" onClick={onInjectDemo}>
              载入演示台词 →
            </button>
          </div>
        ) : (
          lines.map((line) => {
            const isSelected = line.id === effectiveSelectedId;
            return (
              <div
                key={line.id}
                className={`line-entry ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectLine(line.id)}
              >
                <div className="line-head">
                  <span className="line-speaker">{line.speaker}</span>
                  {line.checkText && <span className="line-check">{line.checkText}</span>}
                </div>
                {line.text && <div className="line-body">{line.text}</div>}
                {showEnglish && line.englishText && (
                  <div className="line-english">{line.englishText}</div>
                )}
              </div>
            );
          })
        )}
      </div>

      {options.length > 0 && (
        <div className="options-bar">
          <div className="options-head">
            <span>当前选项 ({options.length})</span>
            <button className="text-action" onClick={onAnalyzeOptions}>
              析立场 →
            </button>
          </div>
          {options.map((opt) => (
            <div key={opt.index} className="option-line" title={opt.text}>
              {opt.index}. {opt.text}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
