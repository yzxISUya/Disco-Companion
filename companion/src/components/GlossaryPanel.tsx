import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GlossaryCategory, GlossaryEntry } from '../../electron/types';

interface GlossaryPanelProps {
  entries: GlossaryEntry[];
  highlightEnabled: boolean;
  focusedEntryId?: string | null;
  onClearFocusedEntry?: () => void;
  onUpsert: (term: string, category: GlossaryCategory, summary: string, id?: string) => void;
  onDelete: (id: string) => void;
}

const CATEGORIES: Array<'全部' | GlossaryCategory> = [
  '全部',
  '世界观',
  '政治/哲学',
  '派系/人物',
  '其他',
];

export const GlossaryPanel: React.FC<GlossaryPanelProps> = ({
  entries,
  highlightEnabled,
  focusedEntryId,
  onClearFocusedEntry,
  onUpsert,
  onDelete,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'全部' | GlossaryCategory>('全部');
  const [adding, setAdding] = useState(false);
  const [newTerm, setNewTerm] = useState('');
  const [newCat, setNewCat] = useState<GlossaryCategory>('世界观');
  const [newSummary, setNewSummary] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editCat, setEditCat] = useState<GlossaryCategory>('世界观');
  const [editSummary, setEditSummary] = useState('');

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!focusedEntryId) return;
    setCategory('全部');
    setQuery('');
    const raf = requestAnimationFrame(() => {
      const node = rowRefs.current.get(focusedEntryId);
      node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    const timer = window.setTimeout(() => {
      onClearFocusedEntry?.();
    }, 2400);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [focusedEntryId, onClearFocusedEntry]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (category !== '全部' && e.category !== category) return false;
      if (!q) return true;
      return (
        e.term.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.sourceLine ? e.sourceLine.toLowerCase().includes(q) : false)
      );
    });
  }, [entries, query, category]);

  const handleAdd = () => {
    if (!newTerm.trim() || !newSummary.trim()) return;
    onUpsert(newTerm.trim(), newCat, newSummary.trim());
    setNewTerm('');
    setNewSummary('');
    setAdding(false);
  };

  const startEdit = (item: GlossaryEntry) => {
    setAdding(false);
    setEditingId(item.id);
    setEditTerm(item.term);
    setEditCat(item.category);
    setEditSummary(item.summary);
  };

  const confirmEdit = () => {
    if (!editingId || !editTerm.trim() || !editSummary.trim()) return;
    onUpsert(editTerm.trim(), editCat, editSummary.trim(), editingId);
    setEditingId(null);
  };

  return (
    <div className="glossary-pane">
      <div className="glossary-top">
        <input
          className="line-input"
          style={{ borderBottom: 'none' }}
          placeholder="检索已记录的世界观名词、派系或政治概念…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          className="text-action confirm-link"
          onClick={() => {
            setEditingId(null);
            setAdding((v) => !v);
          }}
        >
          {adding ? '收起' : '+ 新建'}
        </button>
      </div>

      <div className="glossary-cats">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            className={`choice-link ${category === c ? 'active' : ''}`}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
        <span className="glossary-link-hint">
          {highlightEnabled ? '对话流反向高亮：已开启' : '可在设置「额外功能」开启对话流高亮'}
        </span>
      </div>

      {adding && (
        <div className="inline-editor">
          <div style={{ display: 'flex', gap: 10 }}>
            <input
              className="line-input"
              placeholder="词条名（支持别名，如：灰域 / Pale）"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
            />
            <select
              className="line-select"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as GlossaryCategory)}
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
            placeholder="简明无剧透笔记…"
            value={newSummary}
            onChange={(e) => setNewSummary(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 14 }}>
            <button className="text-action" onClick={() => setAdding(false)}>
              取消
            </button>
            <button className="text-action confirm-link" onClick={handleAdd}>
              保存
            </button>
          </div>
        </div>
      )}

      <div className="glossary-scroll">
        {filtered.length === 0 ? (
          <div className="reading-empty">
            {entries.length === 0
              ? '暂无词条。可在 AI 回复末尾点击「记入词条」，把灰域、瑞瓦肖、各派系与人物随时归档。'
              : '未检索到匹配词条。'}
          </div>
        ) : (
          filtered.map((item) => {
            const isEditing = editingId === item.id;
            const isFocused = focusedEntryId === item.id;
            return (
              <div
                key={item.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(item.id, el);
                  else rowRefs.current.delete(item.id);
                }}
                className={`glossary-row ${isFocused ? 'focused' : ''}`}
              >
                {isEditing ? (
                  <div className="inline-editor" style={{ marginTop: 0 }}>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <input
                        className="line-input"
                        placeholder="词条名（支持别名，如：道德国际 / Moralintern）"
                        value={editTerm}
                        onChange={(e) => setEditTerm(e.target.value)}
                      />
                      <select
                        className="line-select"
                        value={editCat}
                        onChange={(e) => setEditCat(e.target.value as GlossaryCategory)}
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
                      value={editSummary}
                      onChange={(e) => setEditSummary(e.target.value)}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 14 }}>
                      <button className="text-action" onClick={() => setEditingId(null)}>
                        取消
                      </button>
                      <button className="text-action confirm-link" onClick={confirmEdit}>
                        保存
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="glossary-row-head">
                      <span className="glossary-term">{item.term}</span>
                      <span className="glossary-cat">{item.category}</span>
                      <div className="glossary-row-actions">
                        <button className="text-action" onClick={() => startEdit(item)}>
                          编辑
                        </button>
                        <button className="text-action" onClick={() => onDelete(item.id)}>
                          删除
                        </button>
                      </div>
                    </div>
                    <div className="glossary-body">{item.summary}</div>
                    {item.sourceLine && (
                      <div className="glossary-source">出处：{item.sourceLine}</div>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
