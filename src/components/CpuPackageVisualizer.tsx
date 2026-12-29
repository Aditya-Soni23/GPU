import { useState } from 'react';
import { Eye, Layers } from 'lucide-react';
import type { CpuCoreMetrics } from '../types/telemetry.ts';

interface CpuPackageVisualizerProps {
  name: string;
  utilization: number | null;
  temperature: number | null;
  frequencyMhz: number | null;
  powerW: number | null;
  cores: CpuCoreMetrics[];
  selectedCoreId: number | null;
  onSelectCore: (id: number) => void;
  sourceLabel: string;
  isSimulated: boolean;
}

function getCoreAccent(util: number | null, temp: number | null): { fill: string; border: string } {
  if (util === null) {
    return { fill: 'rgba(107, 114, 128, 0.14)', border: 'rgba(156, 163, 175, 0.25)' };
  }
  if (temp !== null && temp >= 85) {
    return { fill: 'rgba(239, 68, 68, 0.28)', border: 'rgba(239, 68, 68, 0.65)' };
  }
  if (util >= 75 || (temp !== null && temp >= 72)) {
    return { fill: 'rgba(245, 158, 11, 0.22)', border: 'rgba(245, 158, 11, 0.55)' };
  }
  // Restrained cool Intel-inspired steel blue / slate intensity proportional to utilization
  const alpha = 0.12 + (Math.min(100, Math.max(0, util)) / 100) * 0.28;
  return { fill: `rgba(56, 189, 248, ${alpha.toFixed(2)})`, border: 'rgba(56, 189, 248, 0.5)' };
}

export function CpuPackageVisualizer({
  name,
  utilization,
  temperature,
  frequencyMhz,
  powerW,
  cores,
  selectedCoreId,
  onSelectCore,
  sourceLabel,
  isSimulated,
}: CpuPackageVisualizerProps) {
  const [showDie, setShowDie] = useState(true);

  const normalizedCores: CpuCoreMetrics[] =
    cores.length >= 4
      ? cores.slice(0, 4)
      : [0, 1, 2, 3].map((i) => {
          const found = cores.find((c) => c.id === i);
          return (
            found ?? {
              id: i,
              label: `Core ${i}`,
              threads: `T${i * 2} / T${i * 2 + 1}`,
              utilization: null,
              temperature: null,
              frequency: null,
            }
          );
        });

  const freqGhz = frequencyMhz !== null ? (frequencyMhz / 1000).toFixed(2) : null;

  return (
    <section
      aria-label="Intel Core i5-9300HF processor visualization"
      className="relative rounded-2xl border border-white/[0.08] bg-[#0b0d10] p-6 sm:p-8 overflow-hidden"
    >
      {/* Subtle studio overhead radial wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 55% at 50% 42%, rgba(56, 189, 248, 0.065), rgba(11, 13, 16, 0) 72%)',
        }}
      />

      {/* Top metadata header (consistent with GPU hero overlay) */}
      <div className="relative z-10 flex flex-wrap items-baseline justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#f3f4f6]">
            {name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9ca3af]">
            <span>Coffee Lake-H · 14nm</span>
            <span aria-hidden="true">·</span>
            <span>4 Cores / 8 Threads</span>
            <span aria-hidden="true">·</span>
            <span className={isSimulated ? 'text-[#f59e0b]' : 'text-[#38bdf8]'}>
              {sourceLabel}
            </span>
          </div>
        </div>

        {/* Toggle IHS Cover / Die Layout */}
        <div
          className="inline-flex items-center rounded-lg border border-white/[0.1] bg-[#14171d] p-0.5"
          role="group"
          aria-label="CPU visualization mode"
        >
          <button
            type="button"
            onClick={() => setShowDie(true)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              showDie ? 'bg-white/[0.14] text-white' : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Die View
          </button>
          <button
            type="button"
            onClick={() => setShowDie(false)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              !showDie ? 'bg-white/[0.14] text-white' : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            IHS Cover
          </button>
        </div>
      </div>

      {/* Centered Metallic CPU Package & Interactive Die Layout */}
      <div className="relative z-10 flex flex-col lg:flex-row items-center justify-center gap-8 lg:gap-12 py-4">
        {/* Realistic Processor Substrate Assembly */}
        <div className="relative w-full max-w-[380px] aspect-square shrink-0">
          {/* Outer cast shadow */}
          <div
            aria-hidden="true"
            className="absolute inset-4 rounded-2xl bg-black/70 blur-xl translate-y-4"
          />

          {/* Fiberglass BGA/LGA PCB Substrate */}
          <div
            className="relative w-full h-full rounded-2xl border border-white/[0.14] p-5 sm:p-6 flex flex-col justify-between"
            style={{
              background:
                'linear-gradient(145deg, #16211e 0%, #0f1614 48%, #0c1210 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -2px 6px rgba(0,0,0,0.6)',
            }}
          >
            {/* Pin-1 orientation gold triangle */}
            <div
              aria-hidden="true"
              className="absolute bottom-3 left-3 w-0 h-0 border-l-[10px] border-l-[#d4a947] border-t-[10px] border-t-transparent opacity-80"
            />

            {/* Top edge gold test pads */}
            <div aria-hidden="true" className="flex justify-center gap-2 opacity-60">
              {Array.from({ length: 12 }).map((_, i) => (
                <span key={i} className="h-1.5 w-3 rounded-[1px] bg-[#b59445]" />
              ))}
            </div>

            {/* Inner Metallic Heat Spreader / Silicon Die Bay */}
            <div className="relative flex-1 my-3 rounded-xl overflow-hidden border border-white/[0.16]">
              {/* IHS Metallic Nickel Cover */}
              <div
                className={`absolute inset-0 flex flex-col justify-between p-6 transition-opacity duration-300 ${
                  showDie ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
                style={{
                  background:
                    'linear-gradient(135deg, #8b949e 0%, #586069 24%, #3c424a 52%, #6d7681 80%, #484e57 100%)',
                  boxShadow:
                    'inset 0 2px 3px rgba(255,255,255,0.35), inset 0 -3px 8px rgba(0,0,0,0.55)',
                }}
              >
                <div className="flex items-center justify-between text-[10px] font-mono tracking-[0.18em] text-[#111317]/75 font-semibold">
                  <span>INTEL</span>
                  <span>SRG15</span>
                </div>

                <div className="text-center space-y-1">
                  <div className="font-display text-lg sm:text-xl font-bold tracking-wide text-[#101216]/90">
                    CORE i5
                  </div>
                  <div className="font-mono text-sm font-semibold tracking-wider text-[#14171c]/80">
                    i5-9300HF
                  </div>
                  <div className="font-mono text-[11px] tracking-widest text-[#14171c]/65 pt-1">
                    2.40 GHz · 4C / 8T
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-[#14171c]/65">
                  <span>L3 · 8MB</span>
                  <span>TDP · 45W</span>
                </div>
              </div>

              {/* Exposed Silicon Die View (4 Interactive Physical Cores) */}
              <div
                className={`absolute inset-0 p-3.5 flex flex-col justify-between transition-opacity duration-300 ${
                  showDie ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
                style={{
                  background:
                    'linear-gradient(160deg, #10151c 0%, #0b0e13 55%, #121720 100%)',
                }}
              >
                <div className="flex items-center justify-between px-1 text-[10px] font-mono text-[#6b7280]">
                  <span>COFFEE LAKE-H DIE</span>
                  <span>RING BUS</span>
                </div>

                {/* 4 Physical Core Silicon Blocks */}
                <div className="grid grid-cols-2 gap-2 my-2 flex-1">
                  {normalizedCores.map((core) => {
                    const accent = getCoreAccent(core.utilization, core.temperature);
                    const isSelected = selectedCoreId === core.id;
                    return (
                      <button
                        key={core.id}
                        type="button"
                        onClick={() => onSelectCore(core.id)}
                        className={`relative rounded-lg border p-2.5 text-left flex flex-col justify-between transition-transform duration-150 cursor-pointer ${
                          isSelected ? 'scale-[1.02] ring-1 ring-white/60' : 'hover:scale-[1.01]'
                        }`}
                        style={{
                          backgroundColor: accent.fill,
                          borderColor: isSelected ? '#e5e7eb' : accent.border,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-[#d1d5db]">
                          <span>C{core.id}</span>
                          <span className="text-[#9ca3af]">{core.threads.replace(' / ', '/')}</span>
                        </div>
                        <div className="font-mono text-lg font-semibold tabular-nums text-[#f3f4f6]">
                          {core.utilization !== null ? `${core.utilization}%` : '—'}
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#9ca3af]">
                          <span>{core.temperature !== null ? `${core.temperature.toFixed(0)}°C` : 'N/A'}</span>
                          <span>
                            {core.frequency !== null ? `${(core.frequency / 1000).toFixed(2)}G` : '—'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Shared L3 Cache & System Agent strip */}
                <div className="grid grid-cols-3 gap-1.5 text-[9.5px] font-mono text-center text-[#9ca3af]">
                  <div className="rounded border border-white/[0.08] bg-white/[0.03] py-1">
                    L3 · 8MB
                  </div>
                  <div className="rounded border border-white/[0.08] bg-white/[0.03] py-1">
                    IMC · DDR4
                  </div>
                  <div className="rounded border border-white/[0.08] bg-white/[0.03] py-1">
                    PCIe 3.0 ×16
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom edge SMD capacitor array */}
            <div aria-hidden="true" className="flex justify-center gap-1.5 opacity-65">
              {Array.from({ length: 10 }).map((_, i) => (
                <span key={i} className="h-1.5 w-4 rounded-[1px] bg-[#6e5c3e] border border-[#9e865e]/40" />
              ))}
            </div>
          </div>
        </div>

        {/* Clean Readout Summary beside CPU package */}
        <div className="w-full max-w-sm space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/[0.08] bg-[#111317] p-4">
              <div className="text-xs text-[#9ca3af]">Utilization</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#f3f4f6]">
                {utilization !== null ? `${utilization}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#111317] p-4">
              <div className="text-xs text-[#9ca3af]">Package Temp</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#f3f4f6]">
                {temperature !== null ? `${temperature.toFixed(1)} °C` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#111317] p-4">
              <div className="text-xs text-[#9ca3af]">Clock Speed</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#f3f4f6]">
                {freqGhz !== null ? `${freqGhz} GHz` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#111317] p-4">
              <div className="text-xs text-[#9ca3af]">Package Power</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#f3f4f6]">
                {powerW !== null ? `${powerW.toFixed(1)} W` : '—'}
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#6b7280]">
            Click any physical core block in Die View to inspect its live load, thermal reading,
            and turbo clock below. Core temperature values require LibreHardwareMonitor running on
            Windows 11.
          </p>
        </div>
      </div>
    </section>
  );
}
