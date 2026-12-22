import { useState } from 'react';
import { motion } from 'framer-motion';

interface ScoreDistribution3DProps {
  data: Array<{ range: string; count: number }>;
}

const BAR_PALETTES = [
  // Red (0–39)
  { front: '#f87171', top: '#fca5a5', side: '#b91c1c', glow: 'rgba(248,113,113,0.3)' },
  // Aqua (40–59)
  { front: '#7ff3e1', top: '#c4fcf3', side: '#15807c', glow: 'rgba(127,243,225,0.32)' },
  // Violet (60–79)
  { front: '#b25cff', top: '#d8a6ff', side: '#6d28d9', glow: 'rgba(178,92,255,0.34)' },
  // Gold (80–100)
  { front: '#f5cf7a', top: '#fff0bf', side: '#a6761b', glow: 'rgba(245,207,122,0.38)' },
];

export function ScoreDistribution3D({ data }: ScoreDistribution3DProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.count));

  return (
    <div className="flex h-64 flex-col justify-end pt-6">
      <div className="relative flex flex-1 items-end justify-around gap-4 px-2 pb-2 sm:gap-8 sm:px-6">
        {/* Subtle horizontal reference grid lines */}
        {[0.25, 0.5, 0.75, 1].map((line) => (
          <div
            key={line}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--qh-border)]"
            style={{ bottom: `${line * 82 + 8}%` }}
          />
        ))}

        {data.map((item, idx) => {
          const palette = BAR_PALETTES[idx % BAR_PALETTES.length];
          const heightPct = item.count === 0 ? 6 : Math.max(14, Math.round((item.count / maxVal) * 82));
          const isHovered = hovered === idx;

          return (
            <div
              key={item.range}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="relative flex h-full flex-1 max-w-[84px] flex-col items-center justify-end"
            >
              {/* Value label */}
              <motion.span
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 + idx * 0.1, duration: 0.35 }}
                className="mb-3 font-mono text-xs font-semibold text-[var(--qh-text)] tabular-nums"
              >
                {item.count}
              </motion.span>

              {/* 3D Bar (Front + Top + Side faces) */}
              <motion.div
                initial={{ scaleY: 0, opacity: 0 }}
                animate={{ scaleY: 1, opacity: 1 }}
                transition={{
                  delay: 0.12 + idx * 0.11,
                  duration: 0.65,
                  ease: [0.16, 1, 0.3, 1],
                }}
                style={{
                  height: `${heightPct}%`,
                  transformOrigin: 'bottom center',
                  filter: isHovered ? `drop-shadow(0 0 14px ${palette.glow})` : undefined,
                }}
                className="relative w-11 sm:w-14"
                role="img"
                aria-label={`Score band ${item.range}: ${item.count} evaluations`}
              >
                {/* Front face */}
                <div
                  className="absolute inset-0 rounded-b-[4px]"
                  style={{
                    background: `linear-gradient(180deg, ${palette.front} 0%, ${palette.side} 100%)`,
                    opacity: item.count === 0 ? 0.38 : 0.96,
                  }}
                />
                {/* Top isometric face */}
                <div
                  aria-hidden="true"
                  className="absolute -top-3.5 left-0 h-3.5 w-full"
                  style={{
                    backgroundColor: palette.top,
                    transform: 'skewX(-45deg) translateX(7px)',
                    opacity: item.count === 0 ? 0.45 : 1,
                  }}
                />
                {/* Right isometric side face */}
                <div
                  aria-hidden="true"
                  className="absolute -right-3.5 top-0 h-full w-3.5 rounded-br-[3px]"
                  style={{
                    background: `linear-gradient(180deg, ${palette.side} 0%, #10061f 140%)`,
                    transform: 'skewY(-45deg) translateY(-7px)',
                    opacity: item.count === 0 ? 0.4 : 0.94,
                  }}
                />
              </motion.div>

              {isHovered && (
                <div className="pointer-events-none absolute -top-2 z-10 whitespace-nowrap rounded-lg border border-[var(--qh-border-strong)] bg-[#140826] px-2.5 py-1 text-[11px] font-medium text-[#fff8ea] shadow-xl">
                  {item.range}: {item.count} candidate{item.count === 1 ? '' : 's'}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* X-Axis labels */}
      <div className="mt-2 flex items-center justify-around gap-4 border-t border-[var(--qh-border)] px-2 pt-3 sm:gap-8 sm:px-6">
        {data.map((item, idx) => (
          <div key={item.range} className="flex-1 max-w-[84px] text-center">
            <span
              className="font-mono text-xs font-medium"
              style={{ color: BAR_PALETTES[idx % BAR_PALETTES.length].front }}
            >
              {item.range}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface HiringFunnel3DProps {
  stages: Array<{ stage: string; count: number }>;
}

export function HiringFunnel3D({ stages }: HiringFunnel3DProps) {
  const baseCount = Math.max(1, stages[0]?.count ?? 1);

  return (
    <div className="flex flex-col items-center gap-1 pt-2">
      {stages.map((item, idx) => {
        const pct = Math.round((item.count / baseCount) * 100);
        // Narrow smoothly downward for funnel disc silhouette while staying proportional
        const widthPct = Math.max(36, 98 - idx * 14);
        const topColor = idx === 0 ? '#ffe7a8' : idx === 1 ? '#f5cf7a' : idx === 2 ? '#e3b353' : idx === 3 ? '#c8922f' : '#a8751d';
        const rimColor = idx === 0 ? '#c9932e' : idx === 1 ? '#b27d20' : idx === 2 ? '#966417' : idx === 3 ? '#774d10' : '#5e3b09';

        return (
          <motion.div
            key={item.stage}
            initial={{ opacity: 0, y: -14, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{
              delay: 0.14 + idx * 0.12,
              duration: 0.45,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="flex w-full items-center gap-4 py-1"
          >
            {/* Stage label */}
            <div className="w-24 shrink-0 text-right">
              <p className="text-xs font-semibold text-[var(--qh-text)]">{item.stage}</p>
            </div>

            {/* 3D Gold Disc */}
            <div className="flex flex-1 justify-center">
              <div
                className="relative flex flex-col items-center justify-center"
                style={{ width: `${widthPct}%`, minWidth: 92 }}
                role="img"
                aria-label={`${item.stage}: ${item.count} (${pct}%)`}
              >
                {/* Disc cylinder rim (bottom) */}
                <div
                  className="relative h-8 w-full rounded-[50%/45%] shadow-lg"
                  style={{
                    background: `linear-gradient(180deg, ${rimColor} 0%, #3c2404 100%)`,
                    boxShadow: '0 8px 18px rgba(0,0,0,0.45)',
                  }}
                >
                  {/* Disc top elliptical face */}
                  <div
                    className="absolute -top-2 inset-x-0 flex h-8 items-center justify-center rounded-[50%/52%]"
                    style={{
                      background: `radial-gradient(ellipse at 50% 25%, #fff8ea 0%, ${topColor} 58%, ${rimColor} 100%)`,
                      border: '1px solid rgba(255, 248, 234, 0.45)',
                    }}
                  >
                    <span className="font-mono text-xs font-bold text-[#10061f] tabular-nums">
                      {item.count}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Percentage readout */}
            <div className="w-12 shrink-0 text-left font-mono text-xs text-[var(--qh-text-muted)] tabular-nums">
              {pct}%
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
