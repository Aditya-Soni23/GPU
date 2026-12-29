import { ChevronDown } from 'lucide-react';
import { AnimatedNumber } from './AnimatedNumber.tsx';

export type MetricTone = 'nominal' | 'warm' | 'critical' | 'neutral' | 'unavailable';

interface MetricCardProps {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  decimals?: number;
  sublabel: string;
  progressPercent?: number | null;
  tone?: MetricTone;
  statusText?: string;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  sessionMin: number | null;
  sessionAvg: number | null;
  sessionMax: number | null;
  sparklineValues: (number | null)[];
  sensorField: string;
  detailNote: string;
  unavailableText?: string;
}

const TONE_BAR_COLOR: Record<MetricTone, string> = {
  nominal: '#76b900',
  warm: '#f59e0b',
  critical: '#ef4444',
  neutral: '#9ca3af',
  unavailable: '#374151',
};

const TONE_TEXT_COLOR: Record<MetricTone, string> = {
  nominal: 'text-[#76b900]',
  warm: 'text-[#f59e0b]',
  critical: 'text-[#ef4444]',
  neutral: 'text-[#9ca3af]',
  unavailable: 'text-[#6b7280]',
};

function MiniSparkline({ values, color }: { values: (number | null)[]; color: string }) {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length < 2) {
    return (
      <div className="h-10 flex items-center text-xs text-[#6b7280]">
        Collecting session points…
      </div>
    );
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = Math.max(max - min, 1);
  const w = 180;
  const h = 36;

  const coords: string[] = [];
  let lastValid = valid[0];
  values.forEach((v, idx) => {
    const val = v !== null && Number.isFinite(v) ? v : lastValid;
    lastValid = val;
    const x = (idx / Math.max(values.length - 1, 1)) * w;
    const y = h - 3 - ((val - min) / range) * (h - 6);
    coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  });

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-10 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
    </svg>
  );
}

export function MetricCard({
  id,
  label,
  value,
  unit,
  decimals = 0,
  sublabel,
  progressPercent = null,
  tone = 'nominal',
  statusText,
  isExpanded,
  onToggle,
  sessionMin,
  sessionAvg,
  sessionMax,
  sparklineValues,
  sensorField,
  detailNote,
  unavailableText = 'Unavailable',
}: MetricCardProps) {
  const isUnavailable = value === null;
  const resolvedTone: MetricTone = isUnavailable ? 'unavailable' : tone;
  const clampedPct =
    progressPercent !== null && Number.isFinite(progressPercent)
      ? Math.max(0, Math.min(100, progressPercent))
      : null;

  const fmtStat = (v: number | null) =>
    v === null
      ? '—'
      : `${v.toLocaleString('en-US', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })} ${unit}`;

  return (
    <div
      className={`rounded-xl border bg-[#111317] transition-colors duration-200 ${
        isExpanded
          ? 'border-white/[0.18] bg-[#14171d]'
          : 'border-white/[0.08] hover:border-white/[0.15]'
      }`}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={isExpanded}
        className="w-full text-left p-5 cursor-pointer focus-visible:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="text-xs font-medium text-[#9ca3af] tracking-wide">
            {label}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[#6b7280] shrink-0 transition-transform duration-200 ${
              isExpanded ? 'rotate-180 text-[#f3f4f6]' : ''
            }`}
          />
        </div>

        <div className="mt-3 flex items-baseline gap-1.5">
          {isUnavailable ? (
            <span className="font-mono text-2xl font-medium tracking-tight text-[#6b7280]">
              {unavailableText}
            </span>
          ) : (
            <>
              <AnimatedNumber
                value={value}
                decimals={decimals}
                className="font-mono text-3xl font-semibold tracking-tight text-[#f3f4f6]"
              />
              <span className="font-mono text-sm text-[#9ca3af]">{unit}</span>
            </>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-[#6b7280] truncate">{sublabel}</span>
          {statusText && (
            <span className={`font-medium shrink-0 ${TONE_TEXT_COLOR[resolvedTone]}`}>
              {statusText}
            </span>
          )}
        </div>

        {/* Hairline capacity / load bar */}
        <div className="mt-3.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
          {clampedPct !== null && !isUnavailable ? (
            <div
              className="h-full rounded-full transition-transform duration-300 ease-out origin-left"
              style={{
                width: '100%',
                transform: `scaleX(${clampedPct / 100})`,
                backgroundColor: TONE_BAR_COLOR[resolvedTone],
              }}
            />
          ) : (
            <div className="h-full w-full bg-transparent" />
          )}
        </div>
      </button>

      {/* Expandable session telemetry details */}
      {isExpanded && (
        <div className="border-t border-white/[0.07] px-5 pt-4 pb-5 space-y-4">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-[#6b7280]">Min</div>
              <div className="mt-0.5 font-mono tabular-nums text-[#e5e7eb]">
                {fmtStat(sessionMin)}
              </div>
            </div>
            <div>
              <div className="text-[#6b7280]">Avg</div>
              <div className="mt-0.5 font-mono tabular-nums text-[#e5e7eb]">
                {fmtStat(sessionAvg)}
              </div>
            </div>
            <div>
              <div className="text-[#6b7280]">Peak</div>
              <div className="mt-0.5 font-mono tabular-nums text-[#e5e7eb]">
                {fmtStat(sessionMax)}
              </div>
            </div>
          </div>

          <MiniSparkline
            values={sparklineValues}
            color={TONE_BAR_COLOR[resolvedTone]}
          />

          <div className="flex flex-col gap-1 text-[11px] text-[#9ca3af] border-t border-white/[0.06] pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6b7280]">Source field</span>
              <span className="font-mono text-[#d1d5db] truncate">{sensorField}</span>
            </div>
            <p className="text-[#6b7280] leading-relaxed">{detailNote}</p>
          </div>
        </div>
      )}
    </div>
  );
}
