import React, { useEffect, useRef, useState } from 'react';
import type { DialogueLine, DialogueOption, ThemeId } from '../../electron/types';

interface DialogueFeedProps {
  theme: ThemeId;
  lines: DialogueLine[];
  options: DialogueOption[];
  selectedLineId: string | null;
  activeConversation: string | null;
  showEnglish: boolean;
  onSelectLine: (id: string | null) => void;
  onToggleEnglish: () => void;
  onClearLines: () => void;
  onInjectDemo: () => void;
}

/**
 * Renders Disco Elysium's *emphasized* words cleanly as italic without leaking raw asterisks
 * in reading flow, while keeping original text intact if unpaired.
 */
function renderDiscoText(text: string): React.ReactNode {
  if (!text.includes('*')) return text;
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={i} className="disco-em">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function getSpeakerToneClass(speaker: string): string {
  const s = speaker.trim();
  if (s === '你' || s.toLowerCase() === 'you') return 'speaker-you';
  return 'speaker-other';
}

const NEAR_BOTTOM_THRESHOLD = 28;

export const DialogueFeed: React.FC<DialogueFeedProps> = ({
  theme,
  lines,
  options,
  selectedLineId,
  activeConversation,
  showEnglish,
  onSelectLine,
  onToggleEnglish,
  onClearLines,
  onInjectDemo,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);

  const latestLineId = lines[lines.length - 1]?.id ?? null;
  const isFocusPinned =
    Boolean(selectedLineId) &&
    selectedLineId !== latestLineId &&
    lines.some((l) => l.id === selectedLineId);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance <= NEAR_BOTTOM_THRESHOLD;
    shouldAutoScrollRef.current = nearBottom;
    setIsScrolledUp(!nearBottom);
  };

  const jumpToLatest = () => {
    onSelectLine(null);
    shouldAutoScrollRef.current = true;
    setIsScrolledUp(false);
    requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    });
  };

  // Reset scroll follow when lines are cleared
  useEffect(() => {
    if (lines.length === 0) {
      shouldAutoScrollRef.current = true;
      setIsScrolledUp(false);
    }
  }, [lines.length]);

  // Only auto-scroll to newest line when user is following latest and hasn't scrolled up
  useEffect(() => {
    if (!shouldAutoScrollRef.current || isFocusPinned) return;
    const id = requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [latestLineId, options.length, expanded, showEnglish, isFocusPinned]);

  const effectiveSelectedId = isFocusPinned ? selectedLineId : latestLineId;

  return (
    <section
      className={`dialogue-strip ${expanded ? 'expanded' : ''} ${
        options.length > 0 ? 'has-options' : ''
      }`}
    >
      <div className="strip-bar">
        <div className="strip-bar-left">
          <span>对话 · {lines.length}</span>
          {activeConversation && <span> · {activeConversation}</span>}
        </div>
        <div className="strip-bar-right">
          {(isFocusPinned || isScrolledUp) && lines.length > 0 && (
            <button
              className="text-action confirm-link"
              onClick={jumpToLatest}
              title="回到最新台词并恢复自动跟随"
            >
              回最新
            </button>
          )}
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

      <div className="dialogue-scroll" ref={listRef} onScroll={handleScroll}>
        {lines.length === 0 ? (
          <div className="empty-note">
            <p>进入游戏对话后，台词将自动同步于此（Esc 收起为圆形图标，Alt+D 随时切换）。</p>
            <button className="text-action demo-link" onClick={onInjectDemo}>
              载入演示台词 →
            </button>
          </div>
        ) : (
          lines.map((line) => {
            const isSelected = line.id === effectiveSelectedId;
            const toneClass = getSpeakerToneClass(line.speaker);
            const useSkillColor =
              theme === 'disco' &&
              isSelected &&
              line.speakerColor &&
              line.speakerColor.toUpperCase() !== '#FFFFFF' &&
              toneClass !== 'speaker-you';

            return (
              <div
                key={line.id}
                className={`line-entry ${toneClass} ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  if (line.id === latestLineId) {
                    jumpToLatest();
                  } else {
                    onSelectLine(line.id);
                  }
                }}
              >
                <div className="line-inline">
                  <span
                    className="line-speaker"
                    style={useSkillColor ? { color: line.speakerColor! } : undefined}
                  >
                    {line.speaker}
                  </span>
                  <span className="line-dash"> – </span>
                  {line.checkText && <span className="line-check">{line.checkText} </span>}
                  {line.text && <span className="line-body">{renderDiscoText(line.text)}</span>}
                </div>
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
          {options.map((opt) => (
            <div key={opt.index} className="option-line" title={opt.text}>
              <span className="option-num">{opt.index}.</span> {renderDiscoText(opt.text)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
