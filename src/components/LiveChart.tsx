import { useEffect, useMemo, useRef, useState } from 'react';
interface LiveChartProps<T extends { timestamp: number }> {
  title: string;
  metricKey: keyof T & string;
  data: T[];
  unit: string;
  decimals?: number;
  yMin: number;
  yMax: number;
  yTicks: number[];
  strokeColor: string;
  limitValue?: number;
  limitLabel?: string;
  isSimulated: boolean;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

export function LiveChart<T extends { timestamp: number }>({
  title,
  metricKey,
  data,
  unit,
  decimals = 0,
  yMin,
  yMax,
  yTicks,
  strokeColor,
  limitValue,
  limitLabel,
  isSimulated,
}: LiveChartProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 520, height: 196 });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({
        width: Math.max(260, Math.round(el.clientWidth)),
        height: 196,
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = { top: 14, right: 14, bottom: 26, left: 46 };
  const innerW = Math.max(100, size.width - pad.left - pad.right);
  const innerH = Math.max(80, size.height - pad.top - pad.bottom);

  const { coords, validPoints, latestValue, minVal, maxVal } = useMemo(() => {
    const list: { x: number; y: number; value: number; timestamp: number }[] = [];
    const span = Math.max(yMax - yMin, 1);
    const total = Math.max(data.length - 1, 1);

    data.forEach((pt, i) => {
      const raw = pt[metricKey];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return;
      const clamped = Math.max(yMin, Math.min(yMax, raw));
      const x = pad.left + (i / total) * innerW;
      const y = pad.top + innerH - ((clamped - yMin) / span) * innerH;
      list.push({ x, y, value: raw, timestamp: pt.timestamp });
    });

    const values = list.map((p) => p.value);
    return {
      coords: list,
      validPoints: values,
      latestValue: values.length > 0 ? values[values.length - 1] : null,
      minVal: values.length > 0 ? Math.min(...values) : null,
      maxVal: values.length > 0 ? Math.max(...values) : null,
    };
  }, [data, metricKey, yMin, yMax, innerW, innerH, pad.left, pad.top]);

  const linePath = useMemo(() => buildSmoothPath(coords), [coords]);
  const areaPath = useMemo(() => {
    if (coords.length < 2) return '';
    const first = coords[0];
    const last = coords[coords.length - 1];
    const baseY = pad.top + innerH;
    return `${linePath} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;
  }, [coords, linePath, pad.top, innerH]);

  const gradientId = `ds-grad-${metricKey}`;

  const timeRangeSec =
    data.length >= 2
      ? Math.max(1, Math.round((data[data.length - 1].timestamp - data[0].timestamp) / 1000))
      : 0;

  const hovered = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;

  const formatValue = (v: number | null) =>
    v === null
      ? 'Unavailable'
      : `${v.toLocaleString('en-US', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })} ${unit}`;

  const formatTimeAgo = (ts: number) => {
    if (data.length === 0) return '';
    const delta = Math.max(0, Math.round((data[data.length - 1].timestamp - ts) / 1000));
    return delta === 0 ? 'Now' : `-${delta}s`;
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (coords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = Math.abs(coords[i].x - mx);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  const limitY =
    limitValue !== undefined
      ? pad.top + innerH - ((limitValue - yMin) / Math.max(yMax - yMin, 1)) * innerH
      : null;

  return (
    <article className="rounded-xl border border-white/[0.08] bg-[#111317] p-5 flex flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-medium text-[#f3f4f6]">{title}</h3>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#6b7280] tabular-nums">
            <span>Min {minVal === null ? '—' : `${minVal.toFixed(decimals)}${unit}`}</span>
            <span aria-hidden="true">·</span>
            <span>Max {maxVal === null ? '—' : `${maxVal.toFixed(decimals)}${unit}`}</span>
            {isSimulated && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#f59e0b]">Simulated</span>
              </>
            )}
          </div>
        </div>
        <div className="font-mono text-lg font-semibold tabular-nums text-[#f3f4f6]">
          {hovered ? formatValue(hovered.value) : formatValue(latestValue)}
          {hovered && (
            <span className="ml-2 text-xs font-normal text-[#9ca3af]">
              {formatTimeAgo(hovered.timestamp)}
            </span>
          )}
        </div>
      </div>

      <div ref={containerRef} className="relative w-full h-[196px]">
        {validPoints.length === 0 ? (
          <div className="h-full w-full flex flex-col items-center justify-center border border-dashed border-white/[0.08] rounded-lg text-center px-4">
            <span className="text-xs font-medium text-[#9ca3af]">No sensor samples recorded</span>
            <span className="mt-1 text-[11px] text-[#6b7280]">
              Connect a live nvidia-smi collector or enable Simulated Preview.
            </span>
          </div>
        ) : (
          <svg
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            className="block w-full h-full touch-none"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIdx(null)}
            role="img"
            aria-label={`${title} live chart in ${unit}`}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines + Y-axis labels */}
            {yTicks.map((tick) => {
              const y = pad.top + innerH - ((tick - yMin) / Math.max(yMax - yMin, 1)) * innerH;
              return (
                <g key={tick}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={size.width - pad.right}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="#6b7280"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {decimals > 0 ? tick.toFixed(1) : tick}
                    {unit === 'GB' ? '' : unit === '%' ? '%' : ''}
                  </text>
                </g>
              );
            })}

            {/* Optional limit / capacity line */}
            {limitY !== null && limitY >= pad.top && limitY <= pad.top + innerH && (
              <g>
                <line
                  x1={pad.left}
                  y1={limitY}
                  x2={size.width - pad.right}
                  y2={limitY}
                  stroke="rgba(245, 158, 11, 0.38)"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                {limitLabel && (
                  <text
                    x={size.width - pad.right - 2}
                    y={limitY - 4}
                    textAnchor="end"
                    fill="#f59e0b"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {limitLabel}
                  </text>
                )}
              </g>
            )}

            {/* Area & smooth spline */}
            {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Hover crosshair */}
            {hovered && (
              <g>
                <line
                  x1={hovered.x}
                  y1={pad.top}
                  x2={hovered.x}
                  y2={pad.top + innerH}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1"
                />
                <circle
                  cx={hovered.x}
                  cy={hovered.y}
                  r="4"
                  fill="#090a0c"
                  stroke={strokeColor}
                  strokeWidth="2"
                />
              </g>
            )}

            {/* Latest reading anchor point */}
            {!hovered && coords.length > 0 && (
              <circle
                cx={coords[coords.length - 1].x}
                cy={coords[coords.length - 1].y}
                r="3.2"
                fill={strokeColor}
              />
            )}

            {/* X-axis relative time labels */}
            <text
              x={pad.left}
              y={size.height - 6}
              textAnchor="start"
              fill="#6b7280"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {timeRangeSec > 0 ? `-${timeRangeSec}s` : 'Start'}
            </text>
            <text
              x={pad.left + innerW / 2}
              y={size.height - 6}
              textAnchor="middle"
              fill="#6b7280"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {timeRangeSec > 4 ? `-${Math.round(timeRangeSec / 2)}s` : ''}
            </text>
            <text
              x={size.width - pad.right}
              y={size.height - 6}
              textAnchor="end"
              fill="#9ca3af"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              Now ({unit})
            </text>
          </svg>
        )}
      </div>
    </article>
  );
}
