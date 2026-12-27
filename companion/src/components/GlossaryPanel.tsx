import React, { useMemo, useState } from 'react';
import type { GlossaryCategory, GlossaryEntry } from '../../electron/types';

interface GlossaryPanelProps {
  entries: GlossaryEntry[];
  onUpsert: (term: string, category: GlossaryCategory, summary: string) => void;
  onDelete: (id: string) => void;
}

const CATEGORIES: Array<'全部' | GlossaryCategory> = [
  '全部',
  '世界观',
  '政治/哲学',
  '派系/人物',
  '其他',
];

export const GlossaryPanel: React.FC<GlossaryPanelProps> = ({ entries, onUpsert, onDelete }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'全部' | GlossaryCategory>('全部');
  const [adding, setAdding] = useState(false);
  const [newTerm, setNewTerm] = useState('');
  const [newCat, setNewCat] = useState<GlossaryCategory>('世界观');
  const [newSummary, setNewSummary] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (category !== '全部' && e.category !== category) return false;
      if (!q) return true;
      return (
        e.term.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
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
        <button className="text-action confirm-link" onClick={() => setAdding((v) => !v)}>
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
      </div>

      {adding && (
        <div className="inline-editor">
          <div style={{ display: 'flex', gap: 10 }}>
            <input
              className="line-input"
              placeholder="词条名（如：灰域 / 瑞瓦肖公社 / 野松公司）"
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
          filtered.map((item) => (
            <div key={item.id} className="glossary-row">
              <div className="glossary-row-head">
                <span className="glossary-term">{item.term}</span>
                <span className="glossary-cat">{item.category}</span>
                <button
                  className="text-action"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => onDelete(item.id)}
                >
                  删除
                </button>
              </div>
              <div className="glossary-body">{item.summary}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
