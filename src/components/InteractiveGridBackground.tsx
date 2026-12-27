import { useEffect, useMemo, useRef, useState } from 'react';

interface GridBeam {
  id: number;
  orientation: 'h' | 'v';
  index: number;
  duration: number;
  delay: number;
  reverse: boolean;
}

interface AmbientCell {
  key: string;
  col: number;
  row: number;
  alpha: number;
  borderAlpha: number;
}

const CELL_W = 104;
const CELL_H = 88;

/**
 * Living rectangular grid background with:
 * - Cursor-reactive cell illumination + natural fade-out trail
 * - Irregular autonomous glowing cells
 * - Subtle traveling light segments gliding along horizontal & vertical grid lines
 * - Ambient breathing radial glow behind hero and footer CTA
 *
 * Uses theme-scoped CSS variables so both light (emerald-teal) and soothing
 * reddish dark mode (rosewood / muted wine) keep their exact color palettes.
 */
export default function InteractiveGridBackground({
  className = '',
}: {
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<Map<string, number>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastHoverRef = useRef<string | null>(null);
  const [dims, setDims] = useState({ cols: 14, rows: 12, width: 1440, height: 960 });
  const [hoverCells, setHoverCells] = useState<Array<{ col: number; row: number; strength: number }>>([]);
  const [ambientCells, setAmbientCells] = useState<AmbientCell[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  // Keep grid cell dimensions matched to container size
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(320, Math.round(rect.width));
      const height = Math.max(560, Math.round(rect.height));
      const cellW = width < 640 ? 78 : CELL_W;
      const cellH = width < 640 ? 72 : CELL_H;
      setDims({
        width,
        height,
        cols: Math.ceil(width / cellW) + 1,
        rows: Math.ceil(height / cellH) + 1,
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const cellW = dims.width < 640 ? 78 : CELL_W;
  const cellH = dims.width < 640 ? 72 : CELL_H;

  // Deterministic yet organic traveling light segments along grid hairlines
  const beams = useMemo<GridBeam[]>(() => {
    const maxCols = Math.max(6, dims.cols - 1);
    const maxRows = Math.max(6, dims.rows - 1);
    const list: GridBeam[] = [
      { id: 1, orientation: 'h', index: Math.min(2, maxRows - 1), duration: 11, delay: 0.4, reverse: false },
      { id: 2, orientation: 'h', index: Math.min(4, maxRows - 1), duration: 14, delay: 3.8, reverse: true },
      { id: 3, orientation: 'h', index: Math.min(7, maxRows - 1), duration: 13, delay: 6.2, reverse: false },
      { id: 4, orientation: 'v', index: Math.min(2, maxCols - 1), duration: 12, delay: 1.5, reverse: false },
      { id: 5, orientation: 'v', index: Math.min(Math.floor(maxCols * 0.55), maxCols - 1), duration: 15, delay: 4.9, reverse: true },
      { id: 6, orientation: 'v', index: Math.min(Math.floor(maxCols * 0.82), maxCols - 1), duration: 13.5, delay: 8.1, reverse: false },
    ];
    return list;
  }, [dims.cols, dims.rows]);

  // Listen globally to pointer movement over the landing wrapper so content cards never block grid lighting
  useEffect(() => {
    if (reducedMotion) return;

    const decayLoop = () => {
      const now = performance.now();
      let changed = false;
      const next: Array<{ col: number; row: number; strength: number }> = [];

      trailRef.current.forEach((timestamp, key) => {
        const age = now - timestamp;
        const life = 780; // natural fade duration in ms
        if (age >= life) {
          trailRef.current.delete(key);
          changed = true;
        } else {
          const strength = 1 - age / life;
          const [col, row] = key.split(':').map(Number);
          next.push({ col, row, strength: strength * strength });
          changed = true;
        }
      });

      if (changed) {
        setHoverCells(next);
      }

      if (trailRef.current.size > 0) {
        rafRef.current = window.requestAnimationFrame(decayLoop);
      } else {
        rafRef.current = null;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
        lastHoverRef.current = null;
        return;
      }
      const col = Math.floor(x / cellW);
      const row = Math.floor(y / cellH);
      const key = `${col}:${row}`;
      trailRef.current.set(key, performance.now());
      lastHoverRef.current = key;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(decayLoop);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cellW, cellH, reducedMotion]);

  // Irregular autonomous ambient cell lighting
  useEffect(() => {
    if (reducedMotion) return;
    let alive = true;
    const timers: number[] = [];

    const spawnAmbient = () => {
      if (!alive) return;
      const col = Math.floor(Math.random() * Math.max(2, dims.cols));
      const row = Math.floor(Math.random() * Math.min(18, Math.max(3, dims.rows)));
      const key = `${col}:${row}:${Date.now()}:${Math.random()}`;
      const alpha = 0.05 + Math.random() * 0.06;
      const borderAlpha = 0.18 + Math.random() * 0.18;

      setAmbientCells((prev) => [...prev.slice(-6), { key, col, row, alpha, borderAlpha }]);

      const removeTimer = window.setTimeout(() => {
        if (!alive) return;
        setAmbientCells((prev) => prev.filter((item) => item.key !== key));
      }, 2600 + Math.random() * 1800);
      timers.push(removeTimer);

      const nextTimer = window.setTimeout(spawnAmbient, 900 + Math.random() * 1400);
      timers.push(nextTimer);
    };

    spawnAmbient();
    const t2 = window.setTimeout(spawnAmbient, 700);
    timers.push(t2);

    return () => {
      alive = false;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [dims.cols, dims.rows, reducedMotion]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className={`qpm-grid-backdrop pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {/* Base rectangular hairline grid */}
      <div
        className="qpm-grid-lines absolute inset-0"
        style={{
          backgroundSize: `${cellW}px ${cellH}px`,
        }}
      />

      {/* Soft ambient breathing radial glow behind hero */}
      <div className="qpm-hero-glow absolute left-1/2 top-[180px] h-[540px] w-[860px] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full" />

      {/* Secondary soft radial glow further down the page */}
      <div className="qpm-secondary-glow absolute left-1/2 top-[68%] h-[480px] w-[760px] max-w-[130vw] -translate-x-1/2 -translate-y-1/2 rounded-full" />

      {/* Autonomous ambient glowing blocks */}
      {ambientCells.map((cell) => (
        <div
          key={cell.key}
          className="qpm-ambient-cell absolute"
          style={{
            left: `${cell.col * cellW}px`,
            top: `${cell.row * cellH}px`,
            width: `${cellW}px`,
            height: `${cellH}px`,
            ['--cell-alpha' as string]: cell.alpha,
            ['--cell-border-alpha' as string]: cell.borderAlpha,
          }}
        />
      ))}

      {/* Cursor-reactive bright illuminated blocks with natural fade-out */}
      {hoverCells.map((cell) => (
        <div
          key={`${cell.col}:${cell.row}`}
          className="qpm-hover-cell absolute"
          style={{
            left: `${cell.col * cellW}px`,
            top: `${cell.row * cellH}px`,
            width: `${cellW}px`,
            height: `${cellH}px`,
            opacity: cell.strength,
          }}
        />
      ))}

      {/* Traveling light segments gliding along grid hairlines */}
      {!reducedMotion &&
        beams.map((beam) =>
          beam.orientation === 'h' ? (
            <div
              key={beam.id}
              className="qpm-beam-h absolute left-0 right-0 h-px"
              style={{
                top: `${beam.index * cellH}px`,
              }}
            >
              <div
                className={`qpm-beam-segment-h ${beam.reverse ? 'is-reverse' : ''}`}
                style={{
                  animationDuration: `${beam.duration}s`,
                  animationDelay: `${beam.delay}s`,
                }}
              />
            </div>
          ) : (
            <div
              key={beam.id}
              className="qpm-beam-v absolute bottom-0 top-0 w-px"
              style={{
                left: `${beam.index * cellW}px`,
              }}
            >
              <div
                className={`qpm-beam-segment-v ${beam.reverse ? 'is-reverse' : ''}`}
                style={{
                  animationDuration: `${beam.duration}s`,
                  animationDelay: `${beam.delay}s`,
                }}
              />
            </div>
          )
        )}

      {/* Subtle bottom vignette fade so footer grounds cleanly */}
      <div className="qpm-grid-vignette absolute inset-x-0 bottom-0 h-44" />
    </div>
  );
}
