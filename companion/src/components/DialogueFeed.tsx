import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  DialogueLine,
  DialogueOption,
  GlossaryEntry,
  ThemeId,
} from '../../electron/types';
import {
  compileGlossaryMatcher,
  segmentTextByGlossary,
  type CompiledGlossaryMatcher,
} from '../utils/glossaryMatcher';

interface DialogueFeedProps {
  theme: ThemeId;
  lines: DialogueLine[];
  options: DialogueOption[];
  selectedLineId: string | null;
  activeConversation: string | null;
  showEnglish: boolean;
  glossary: GlossaryEntry[];
  glossaryHighlightEnabled: boolean;
  onSelectLine: (id: string | null) => void;
  onOpenGlossaryEntry: (entryId: string) => void;
  onToggleEnglish: () => void;
  onClearLines: () => void;
  onInjectDemo: () => void;
}

interface HoveredGlossaryCard {
  entry: GlossaryEntry;
  left: number;
  top: number;
  width: number;
  placement: 'below' | 'above';
}

const NEAR_BOTTOM_THRESHOLD = 28;

function renderPlainWithGlossary(
  text: string,
  matcher: CompiledGlossaryMatcher | null,
  keyPrefix: string,
  onEnter: (entry: GlossaryEntry, el: HTMLElement) => void,
  onLeave: () => void,
): React.ReactNode {
  if (!matcher) return text;
  const segments = segmentTextByGlossary(text, matcher);
  if (segments.length === 1 && !segments[0].entry) return text;

  return segments.map((seg, idx) => {
    if (!seg.entry) {
      return <React.Fragment key={`${keyPrefix}_${idx}`}>{seg.text}</React.Fragment>;
    }
    const entry = seg.entry;
    return (
      <span
        key={`${keyPrefix}_${idx}`}
        className="glossary-hit"
        role="button"
        tabIndex={0}
        onMouseEnter={(e) => onEnter(entry, e.currentTarget)}
        onMouseLeave={onLeave}
        onFocus={(e) => onEnter(entry, e.currentTarget)}
        onBlur={onLeave}
        onClick={(e) => {
          e.stopPropagation();
          onEnter(entry, e.currentTarget);
        }}
      >
        {seg.text}
      </span>
    );
  });
}

/**
 * Renders Disco Elysium's *emphasized* words cleanly as italic without leaking raw asterisks,
 * while optionally highlighting matched glossary terms inside both normal and italicized spans.
 */
function renderDiscoText(
  text: string,
  matcher: CompiledGlossaryMatcher | null,
  onEnter: (entry: GlossaryEntry, el: HTMLElement) => void,
  onLeave: () => void,
): React.ReactNode {
  if (!text.includes('*')) {
    return renderPlainWithGlossary(text, matcher, 'p', onEnter, onLeave);
  }
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={i} className="disco-em">
          {renderPlainWithGlossary(part.slice(1, -1), matcher, `em${i}`, onEnter, onLeave)}
        </em>
      );
    }
    return (
      <React.Fragment key={i}>
        {renderPlainWithGlossary(part, matcher, `t${i}`, onEnter, onLeave)}
      </React.Fragment>
    );
  });
}

function getSpeakerToneClass(speaker: string): string {
  const s = speaker.trim();
  if (s === '你' || s.toLowerCase() === 'you') return 'speaker-you';
  return 'speaker-other';
}

export const DialogueFeed: React.FC<DialogueFeedProps> = ({
  theme,
  lines,
  options,
  selectedLineId,
  activeConversation,
  showEnglish,
  glossary,
  glossaryHighlightEnabled,
  onSelectLine,
  onOpenGlossaryEntry,
  onToggleEnglish,
  onClearLines,
  onInjectDemo,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [hoveredCard, setHoveredCard] = useState<HoveredGlossaryCard | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const closePopoverTimerRef = useRef<number | null>(null);

  const glossaryMatcher = useMemo(() => {
    if (!glossaryHighlightEnabled || glossary.length === 0) return null;
    return compileGlossaryMatcher(glossary);
  }, [glossaryHighlightEnabled, glossary]);

  const cancelClosePopover = () => {
    if (closePopoverTimerRef.current !== null) {
      window.clearTimeout(closePopoverTimerRef.current);
      closePopoverTimerRef.current = null;
    }
  };

  const scheduleClosePopover = () => {
    cancelClosePopover();
    closePopoverTimerRef.current = window.setTimeout(() => {
      setHoveredCard(null);
      closePopoverTimerRef.current = null;
    }, 150);
  };

  const openPopover = (entry: GlossaryEntry, anchorEl: HTMLElement) => {
    cancelClosePopover();
    const rect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth || 450;
    const vh = window.innerHeight || 760;
    const width = Math.min(310, Math.max(210, vw - 28));
    const left = Math.max(14, Math.min(rect.left, vw - width - 14));
    const spaceBelow = vh - rect.bottom;
    const placement: 'below' | 'above' = spaceBelow >= 156 ? 'below' : 'above';
    const top = placement === 'below' ? rect.bottom + 6 : Math.max(12, rect.top - 6);
    setHoveredCard({ entry, left, top, width, placement });
  };

  useEffect(() => {
    if (!glossaryHighlightEnabled) {
      cancelClosePopover();
      setHoveredCard(null);
    }
  }, [glossaryHighlightEnabled]);

  useEffect(() => {
    return () => {
      cancelClosePopover();
    };
  }, []);

  const latestLineId = lines[lines.length - 1]?.id ?? null;
  const isFocusPinned =
    Boolean(selectedLineId) &&
    selectedLineId !== latestLineId &&
    lines.some((l) => l.id === selectedLineId);

  const handleScroll = () => {
    if (hoveredCard) {
      cancelClosePopover();
      setHoveredCard(null);
    }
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
                  {line.text && (
                    <span className="line-body">
                      {renderDiscoText(line.text, glossaryMatcher, openPopover, scheduleClosePopover)}
                    </span>
                  )}
                </div>
                {showEnglish && line.englishText && (
                  <div className="line-english">
                    {renderPlainWithGlossary(
                      line.englishText,
                      glossaryMatcher,
                      `en_${line.id}`,
                      openPopover,
                      scheduleClosePopover,
                    )}
                  </div>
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
              <span className="option-num">{opt.index}.</span>{' '}
              {renderDiscoText(opt.text, glossaryMatcher, openPopover, scheduleClosePopover)}
            </div>
          ))}
        </div>
      )}

      {hoveredCard && (
        <div
          className={`glossary-popover ${hoveredCard.placement === 'above' ? 'placement-above' : ''}`}
          style={{
            left: hoveredCard.left,
            top: hoveredCard.top,
            width: hoveredCard.width,
          }}
          onMouseEnter={cancelClosePopover}
          onMouseLeave={scheduleClosePopover}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="glossary-popover-head">
            <span className="glossary-popover-term">{hoveredCard.entry.term}</span>
            <span className="glossary-popover-cat">{hoveredCard.entry.category}</span>
            <button
              type="button"
              className="text-action confirm-link glossary-popover-jump"
              onClick={() => {
                const id = hoveredCard.entry.id;
                cancelClosePopover();
                setHoveredCard(null);
                onOpenGlossaryEntry(id);
              }}
            >
              词条本 →
            </button>
          </div>
          <div className="glossary-popover-body">{hoveredCard.entry.summary}</div>
          {hoveredCard.entry.sourceLine && (
            <div className="glossary-popover-source">出处：{hoveredCard.entry.sourceLine}</div>
          )}
        </div>
      )}
    </section>
  );
};
