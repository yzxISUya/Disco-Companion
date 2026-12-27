import React, { useEffect, useRef, useState } from 'react';
import type { ThemeId } from '../../electron/types';

export const OrbView: React.FC = () => {
  const [theme, setTheme] = useState<ThemeId>('disco');
  const [connected, setConnected] = useState(false);

  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const startPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const api = window.discoApi;
    if (!api) return;

    void api.getSnapshot().then((snap) => {
      setTheme(snap.settings.theme);
      setConnected(snap.modStatus.connected);
    });

    const offStatus = api.onModStatus((st) => setConnected(st.connected));
    const offSettings = api.onSettingsChanged((s) => setTheme(s.theme));

    return () => {
      offStatus();
      offSettings();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    movedRef.current = false;
    lastPosRef.current = { x: e.screenX, y: e.screenY };
    startPosRef.current = { x: e.screenX, y: e.screenY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    const dx = e.screenX - lastPosRef.current.x;
    const dy = e.screenY - lastPosRef.current.y;
    if (dx === 0 && dy === 0) return;

    const totalDist = Math.hypot(
      e.screenX - startPosRef.current.x,
      e.screenY - startPosRef.current.y,
    );
    if (totalDist > 4) {
      movedRef.current = true;
    }

    if (movedRef.current) {
      window.discoApi?.dragOrbBy(dx, dy);
    }
    lastPosRef.current = { x: e.screenX, y: e.screenY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (movedRef.current) {
      window.discoApi?.endOrbDrag();
    } else {
      void window.discoApi?.showMainWindow();
    }
  };

  return (
    <div className="orb-stage" data-theme={theme}>
      <button
        type="button"
        className={`orb-circle ${connected ? 'live' : ''}`}
        title="点击展开伴侣 · 拖动移动位置"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <span className="orb-core" />
      </button>
    </div>
  );
};
