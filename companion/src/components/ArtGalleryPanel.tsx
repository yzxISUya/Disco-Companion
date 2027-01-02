import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ArtAssetItem,
  ArtCategory,
  ArtExportProgress,
  ThemeId,
} from '../../electron/types';

interface ArtGalleryPanelProps {
  theme: ThemeId;
  gameDir: string;
  onGameDirUpdated: (nextDir: string) => void;
}

type CategoryFilter = 'all' | ArtCategory;

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'portrait', label: '人物' },
  { id: 'skill', label: '技能' },
  { id: 'illustration', label: '插画' },
  { id: 'item', label: '物品' },
];

const CATEGORY_LABELS: Record<ArtCategory, string> = {
  portrait: '人物肖像',
  skill: '技能原画',
  illustration: '剧情与加载插画',
  item: '物品与书籍',
};

// Module-level thumbnail cache and concurrency limiter so tab switches remain instant
const thumbMemoryCache = new Map<string, string>();
const MAX_CONCURRENT_THUMBS = 3;
let activeThumbLoads = 0;
const thumbQueue: Array<() => void> = [];

function scheduleThumbLoad<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeThumbLoads += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeThumbLoads -= 1;
          const next = thumbQueue.shift();
          if (next) next();
        });
    };

    if (activeThumbLoads < MAX_CONCURRENT_THUMBS) {
      run();
    } else {
      thumbQueue.push(run);
    }
  });
}

interface ArtCardProps {
  item: ArtAssetItem;
  gameDir: string;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onPreview: (item: ArtAssetItem) => void;
}

const ArtCard = React.memo<ArtCardProps>(({ item, gameDir, selected, onToggleSelect, onPreview }) => {
  const cacheKey = `${gameDir.toLowerCase()}|${item.id}`;
  const [src, setSrc] = useState<string | null>(() => thumbMemoryCache.get(cacheKey) ?? null);
  const [failed, setFailed] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const requestedRef = useRef(false);

  useEffect(() => {
    const cached = thumbMemoryCache.get(cacheKey);
    if (cached) {
      setSrc(cached);
      setFailed(false);
      return;
    }
    setSrc(null);
    setFailed(false);
    requestedRef.current = false;

    const el = cardRef.current;
    const api = window.discoApi;
    if (!el || !api) return;

    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || requestedRef.current) return;
        requestedRef.current = true;
        observer.disconnect();

        void scheduleThumbLoad(async () => {
          if (cancelled) return;
          const res = await api.artThumb(item.id, 240);
          if (cancelled) return;
          if (res.ok && res.dataUrl) {
            thumbMemoryCache.set(cacheKey, res.dataUrl);
            setSrc(res.dataUrl);
          } else {
            setFailed(true);
          }
        });
      },
      { rootMargin: '240px 0px' },
    );

    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [cacheKey, item.id]);

  const primaryTitle = item.zhName || item.displayName;

  return (
    <div ref={cardRef} className={`art-card ${selected ? 'selected' : ''}`}>
      <button
        type="button"
        className={`art-check-btn ${selected ? 'checked' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleSelect(item.id);
        }}
        title={selected ? '取消勾选' : '勾选此图'}
        aria-label={selected ? '取消勾选' : '勾选此图'}
      >
        {selected ? '✓' : ''}
      </button>

      <div
        className={`art-thumb-box ${item.category === 'item' ? 'checker' : ''}`}
        onClick={() => onPreview(item)}
        title="点击预览原图"
      >
        {src ? (
          <img src={src} alt={primaryTitle} loading="lazy" draggable={false} />
        ) : (
          <span className="art-thumb-placeholder">{failed ? '读取失败' : '…'}</span>
        )}
      </div>

      <div
        className="art-card-meta"
        onClick={() => onToggleSelect(item.id)}
        title={`${primaryTitle}${item.zhName ? ` (${item.displayName})` : ''} · ${item.width}×${item.height}`}
      >
        <div className="art-card-title">{primaryTitle}</div>
        <div className="art-card-sub">
          <span>
            {item.width}×{item.height}
          </span>
          {item.isSmallVariant && <span className="art-small-tag">小图</span>}
        </div>
      </div>
    </div>
  );
});
ArtCard.displayName = 'ArtCard';

export const ArtGalleryPanel: React.FC<ArtGalleryPanelProps> = ({
  theme,
  gameDir,
  onGameDirUpdated,
}) => {
  const [items, setItems] = useState<ArtAssetItem[]>([]);
  const [resolvedGameDir, setResolvedGameDir] = useState<string>(gameDir);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [showSmallVariants, setShowSmallVariants] = useState(false);
  const [groupByCategory, setGroupByCategory] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [previewItem, setPreviewItem] = useState<ArtAssetItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ArtExportProgress | null>(null);
  const [exportNotice, setExportNotice] = useState<{
    text: string;
    outDir?: string;
    isError?: boolean;
  } | null>(null);

  const loadIndex = useCallback(async (force = false) => {
    const api = window.discoApi;
    if (!api) {
      setLoading(false);
      setError('当前为浏览器预览模式，请通过 Electron 窗口运行以读取本地游戏资源。');
      return;
    }
    setLoading(true);
    setError(null);
    const res = await api.artIndex(force);
    setLoading(false);
    if (res.gameDir) setResolvedGameDir(res.gameDir);
    if (!res.ok) {
      setItems([]);
      setError(res.error || '扫描游戏美术资源失败。');
      return;
    }
    setItems(res.items);
  }, []);

  useEffect(() => {
    void loadIndex(false);
  }, [loadIndex, gameDir]);

  useEffect(() => {
    const api = window.discoApi;
    if (!api) return;
    return api.onArtExportProgress((prog) => {
      setExportProgress(prog);
    });
  }, []);

  // Load high-resolution preview when lightbox opens
  useEffect(() => {
    if (!previewItem || !window.discoApi) {
      setPreviewUrl(null);
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    const thumbKey = `${resolvedGameDir.toLowerCase()}|${previewItem.id}`;
    setPreviewUrl(thumbMemoryCache.get(thumbKey) ?? null);
    setPreviewLoading(true);

    void window.discoApi.artThumb(previewItem.id, 1280).then((res) => {
      if (cancelled) return;
      setPreviewLoading(false);
      if (res.ok && res.dataUrl) {
        setPreviewUrl(res.dataUrl);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [previewItem, resolvedGameDir]);

  // Capture Esc to close lightbox before App.tsx hides the overlay window
  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPreviewItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [previewItem]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      all: 0,
      portrait: 0,
      skill: 0,
      illustration: 0,
      item: 0,
    };
    for (const item of items) {
      if (!showSmallVariants && item.isSmallVariant) continue;
      counts.all += 1;
      counts[item.category] += 1;
    }
    return counts;
  }, [items, showSmallVariants]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (!showSmallVariants && item.isSmallVariant) return false;
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.displayName.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.zhName ? item.zhName.toLowerCase().includes(q) : false)
      );
    });
  }, [items, showSmallVariants, category, query]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of filtered) {
        next.add(item.id);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handlePickGameDir = async () => {
    if (!window.discoApi) return;
    const res = await window.discoApi.artPickGameDir();
    if (res.canceled) return;
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.gameDir) {
      setResolvedGameDir(res.gameDir);
      onGameDirUpdated(res.gameDir);
      void loadIndex(true);
    }
  };

  const runExport = async (idsToExport: string[]) => {
    if (!window.discoApi || exporting || idsToExport.length === 0) return;
    const reqId = `art_exp_${Date.now()}`;
    setExporting(true);
    setExportNotice(null);
    setExportProgress({
      requestId: reqId,
      done: 0,
      total: idsToExport.length,
      currentName: '准备导出…',
    });

    const res = await window.discoApi.artExport(idsToExport, groupByCategory, reqId);
    setExporting(false);
    setExportProgress(null);

    if (res.canceled) return;
    if (!res.ok) {
      setExportNotice({ text: res.error || '导出失败', isError: true });
      return;
    }

    const summary =
      res.failed > 0
        ? `已导出 ${res.exported} 张原图（${res.failed} 张失败）`
        : `已导出 ${res.exported} 张原图`;
    setExportNotice({ text: summary, outDir: res.outDir });
  };

  const isDisco = theme === 'disco';
  const selectedCount = selectedIds.size;

  return (
    <section className="art-pane">
      <div className="art-top">
        <input
          className="line-input"
          style={{ borderBottom: 'none' }}
          placeholder="检索人物肖像、技能、物品或插画（中/英文）…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className="text-action"
          onClick={() => void handlePickGameDir()}
          title={resolvedGameDir ? `当前游戏目录：${resolvedGameDir}` : '指定游戏目录'}
        >
          目录
        </button>
        <button
          type="button"
          className="text-action"
          onClick={() => void loadIndex(true)}
          disabled={loading}
          title="重新扫描游戏资源"
        >
          刷新
        </button>
      </div>

      <div className="art-cats">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`choice-link ${category === tab.id ? 'active' : ''}`}
            onClick={() => setCategory(tab.id)}
          >
            {tab.label}
            {items.length > 0 ? `(${categoryCounts[tab.id]})` : ''}
          </button>
        ))}
      </div>

      <div className="art-toolbar">
        <div className="art-toolbar-left">
          <span className="art-meta-text">
            显示 {filtered.length} · 已选 {selectedCount}
          </span>
          {filtered.length > 0 && (
            <button type="button" className="text-action" onClick={handleSelectAllFiltered}>
              全选当前
            </button>
          )}
          {selectedCount > 0 && (
            <button type="button" className="text-action" onClick={handleClearSelection}>
              清空
            </button>
          )}
        </div>
        <div className="art-toolbar-right">
          {(category === 'all' || category === 'item') && (
            <label className="art-toggle-label" title="物品通常自带大/小两版，默认仅展示高清大图">
              <input
                type="checkbox"
                checked={showSmallVariants}
                onChange={(e) => setShowSmallVariants(e.target.checked)}
              />
              <span>含小图</span>
            </label>
          )}
        </div>
      </div>

      <div className="art-disclaimer" role="note">
        本地只读提取游戏原画 PNG（仅供个人欣赏）；
        <strong className="art-spoiler-warn">含全流程角色肖像，初见玩家注意防剧透。</strong>
      </div>

      <div className="art-grid-scroll">
        {loading ? (
          <div className="reading-empty">正在扫描《极乐迪斯科》本地美术资源索引…</div>
        ) : error ? (
          <div className="art-error-box">
            <div>{error}</div>
            <div style={{ display: 'flex', gap: 14, marginTop: 8 }}>
              <button
                type="button"
                className="text-action confirm-link"
                onClick={() => void handlePickGameDir()}
              >
                选择游戏目录 →
              </button>
              <button type="button" className="text-action" onClick={() => void loadIndex(true)}>
                重试扫描
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="reading-empty">未检索到匹配的美术资源。</div>
        ) : (
          <div className="art-grid">
            {filtered.map((item) => (
              <ArtCard
                key={item.id}
                item={item}
                gameDir={resolvedGameDir}
                selected={selectedIds.has(item.id)}
                onToggleSelect={toggleSelect}
                onPreview={setPreviewItem}
              />
            ))}
          </div>
        )}
      </div>

      {(exportProgress || exportNotice) && (
        <div className={`art-status-bar ${exportNotice?.isError ? 'error' : ''}`}>
          {exportProgress ? (
            <span>
              导出中 {exportProgress.done} / {exportProgress.total} · {exportProgress.currentName}
            </span>
          ) : exportNotice ? (
            <>
              <span>{exportNotice.text}</span>
              {exportNotice.outDir && (
                <button
                  type="button"
                  className="text-action confirm-link"
                  onClick={() => void window.discoApi?.openPath(exportNotice.outDir!)}
                >
                  打开文件夹 →
                </button>
              )}
            </>
          ) : null}
        </div>
      )}

      <div className="art-export-options">
        <label
          className="art-toggle-label"
          title="勾选后将在导出目录下按人物/技能/插画/物品自动创建子文件夹；取消则全部平铺导出到同一目录"
        >
          <input
            type="checkbox"
            checked={groupByCategory}
            onChange={(e) => setGroupByCategory(e.target.checked)}
          />
          <span>导出时按分类建子文件夹</span>
        </label>
        <span className="art-meta-text">
          {groupByCategory ? '分文件夹保存' : '平铺至根目录'}
        </span>
      </div>

      {isDisco ? (
        <div className="art-disco-foot">
          <button
            type="button"
            className={`disco-continue-btn ${selectedCount > 0 && !exporting ? 'active' : ''}`}
            disabled={selectedCount === 0 || exporting}
            onClick={() => void runExport(Array.from(selectedIds))}
          >
            <span className="disco-continue-label">
              {exporting
                ? '正在导出原图…'
                : selectedCount > 0
                  ? `导出已选 (${selectedCount}) ▶`
                  : '请先勾选要导出的图片'}
            </span>
            <span className="disco-key-cap">↓</span>
          </button>
        </div>
      ) : (
        <div className="art-mono-foot">
          <span className="art-meta-text">
            {selectedCount > 0 ? `已选 ${selectedCount} 张原图（无损 PNG）` : '点击卡片左上角勾选'}
          </span>
          <button
            type="button"
            className="text-action confirm-link"
            disabled={selectedCount === 0 || exporting}
            onClick={() => void runExport(Array.from(selectedIds))}
          >
            {exporting ? '导出中…' : `导出已选 (${selectedCount})`}
          </button>
        </div>
      )}

      {previewItem && (
        <div className="art-lightbox-scrim" onClick={() => setPreviewItem(null)}>
          <div className="art-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="art-lightbox-head">
              <div className="art-lightbox-title-wrap">
                <span className="art-lightbox-title">
                  {previewItem.zhName || previewItem.displayName}
                </span>
                <span className="art-lightbox-sub">
                  {CATEGORY_LABELS[previewItem.category]} · {previewItem.width}×{previewItem.height} ·{' '}
                  {previewItem.name}
                </span>
              </div>
              <button
                type="button"
                className="text-action"
                onClick={() => setPreviewItem(null)}
              >
                关闭
              </button>
            </div>

            <div className="art-lightbox-stage">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={previewItem.zhName || previewItem.displayName}
                  draggable={false}
                />
              ) : (
                <span className="art-thumb-placeholder">
                  {previewLoading ? '正在解码高清原图…' : '无法加载预览'}
                </span>
              )}
            </div>

            <div className="art-lightbox-foot">
              <button
                type="button"
                className="text-action"
                onClick={() => toggleSelect(previewItem.id)}
              >
                {selectedIds.has(previewItem.id) ? '✓ 已勾选（点击取消）' : '+ 加入批量勾选'}
              </button>
              <button
                type="button"
                className="text-action confirm-link"
                disabled={exporting}
                onClick={() => void runExport([previewItem.id])}
              >
                单独导出原图 →
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
