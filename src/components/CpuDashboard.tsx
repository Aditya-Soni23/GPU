import { useMemo, useState } from 'react';
import { MetricCard, type MetricTone } from './MetricCard.tsx';
import { LiveChart } from './LiveChart.tsx';
import { CpuPackageVisualizer } from './CpuPackageVisualizer.tsx';
import type {
  BatteryMetrics,
  CpuHistoryPoint,
  CpuMetrics,
  NetworkMetrics,
  RamMetrics,
  StorageMetrics,
} from '../types/telemetry.ts';

interface CpuDashboardProps {
  cpu: CpuMetrics | null;
  ram: RamMetrics | null;
  storage: StorageMetrics | null;
  battery: BatteryMetrics | null;
  network: NetworkMetrics | null;
  history: CpuHistoryPoint[];
  isSimulated: boolean;
  sourceLabel: string;
}

function calcStats(values: (number | null)[]) {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return { min: null, avg: null, max: null };
  return {
    min: Math.min(...valid),
    avg: valid.reduce((a, b) => a + b, 0) / valid.length,
    max: Math.max(...valid),
  };
}

export function CpuDashboard({
  cpu,
  ram,
  storage,
  battery,
  network,
  history,
  isSimulated,
  sourceLabel,
}: CpuDashboardProps) {
  const [selectedCoreId, setSelectedCoreId] = useState<number>(0);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

  const toggleCard = (id: string) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const c: CpuMetrics = cpu ?? {
    name: 'Intel Core i5-9300HF',
    architecture: 'Coffee Lake-H (14nm)',
    utilization: null,
    temperature: null,
    power: null,
    power_limit_pl1: 45,
    power_limit_pl2: 78,
    frequency: null,
    frequency_base: 2400,
    frequency_max: 4100,
    core_count: 4,
    thread_count: 8,
    cores: [],
    timestamp: null,
  };

  const cores = useMemo(() => {
    if (c.cores.length >= 4) return c.cores.slice(0, 4);
    return [0, 1, 2, 3].map((i) => {
      const existing = c.cores.find((core) => core.id === i);
      return (
        existing ?? {
          id: i,
          label: `Core ${i}`,
          threads: `T${i * 2} / T${i * 2 + 1}`,
          utilization: null,
          temperature: null,
          frequency: null,
        }
      );
    });
  }, [c.cores]);

  const stats = useMemo(
    () => ({
      util: calcStats(history.map((h) => h.utilization)),
      temp: calcStats(history.map((h) => h.temperature)),
      power: calcStats(history.map((h) => h.power)),
      freq: calcStats(history.map((h) => h.frequencyGhz)),
    }),
    [history],
  );

  const freqGhz = c.frequency !== null ? c.frequency / 1000 : null;
  const maxFreqGhz = c.frequency_max !== null ? c.frequency_max / 1000 : 4.1;
  const pl1 = c.power_limit_pl1 ?? 45;
  const powerPct = c.power !== null ? (c.power / pl1) * 100 : null;

  const tempTone: MetricTone =
    c.temperature === null
      ? 'unavailable'
      : c.temperature >= 88
        ? 'critical'
        : c.temperature >= 75
          ? 'warm'
          : 'nominal';

  const tempStatus =
    c.temperature === null
      ? undefined
      : c.temperature >= 88
        ? 'High Temp'
        : c.temperature >= 75
          ? 'Warm'
          : 'Nominal';

  const ramTotal = ram?.total ?? null;
  const ramUsed = ram?.used ?? null;
  const ramPct =
    ram?.utilization ??
    (ramUsed !== null && ramTotal !== null && ramTotal > 0 ? (ramUsed / ramTotal) * 100 : null);

  return (
    <div className="space-y-8">
      {/* Metallic CPU Package & Die Visualizer */}
      <CpuPackageVisualizer
        name={c.name}
        utilization={c.utilization}
        temperature={c.temperature}
        frequencyMhz={c.frequency}
        powerW={c.power}
        cores={cores}
        selectedCoreId={selectedCoreId}
        onSelectCore={setSelectedCoreId}
        sourceLabel={sourceLabel}
        isSimulated={isSimulated}
      />

      {/* Primary 4 CPU Metric Cards */}
      <section aria-label="Primary CPU statistics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            id="cpu-util"
            label="CPU Utilization"
            value={c.utilization}
            unit="%"
            sublabel={`${c.core_count ?? 4} cores / ${c.thread_count ?? 8} threads`}
            progressPercent={c.utilization}
            tone={c.utilization === null ? 'unavailable' : c.utilization >= 90 ? 'warm' : 'nominal'}
            statusText={
              c.utilization === null
                ? undefined
                : c.utilization >= 85
                  ? 'Heavy Load'
                  : c.utilization >= 30
                    ? 'Active'
                    : 'Idle'
            }
            isExpanded={Boolean(expandedCards['cpu-util'])}
            onToggle={toggleCard}
            sessionMin={stats.util.min}
            sessionAvg={stats.util.avg}
            sessionMax={stats.util.max}
            sparklineValues={history.map((h) => h.utilization)}
            sensorField={isSimulated ? 'simulated.cpu.utilization' : 'cpu.utilization'}
            detailNote="Aggregate load averaged across all logical threads of the Intel Core i5-9300HF."
          />

          <MetricCard
            id="cpu-temp"
            label="Package Temperature"
            value={c.temperature}
            unit="°C"
            decimals={1}
            sublabel="TjMAX 100 °C"
            progressPercent={c.temperature !== null ? c.temperature : null}
            tone={tempTone}
            statusText={tempStatus}
            isExpanded={Boolean(expandedCards['cpu-temp'])}
            onToggle={toggleCard}
            sessionMin={stats.temp.min}
            sessionAvg={stats.temp.avg}
            sessionMax={stats.temp.max}
            sparklineValues={history.map((h) => h.temperature)}
            sensorField={isSimulated ? 'simulated.cpu.temperature' : 'cpu.temperature (LHM)'}
            detailNote="CPU package thermal reading collected from LibreHardwareMonitor via the Windows collector."
          />

          <MetricCard
            id="cpu-power"
            label="Package Power"
            value={c.power}
            unit="W"
            decimals={1}
            sublabel={`PL1 ${pl1} W · PL2 ${c.power_limit_pl2 ?? 78} W`}
            progressPercent={powerPct}
            tone={powerPct === null ? 'unavailable' : powerPct >= 95 ? 'warm' : 'nominal'}
            statusText={
              powerPct === null ? undefined : powerPct >= 95 ? 'At TDP' : 'Within TDP'
            }
            isExpanded={Boolean(expandedCards['cpu-power'])}
            onToggle={toggleCard}
            sessionMin={stats.power.min}
            sessionAvg={stats.power.avg}
            sessionMax={stats.power.max}
            sparklineValues={history.map((h) => h.power)}
            sensorField={isSimulated ? 'simulated.cpu.power' : 'cpu.power (RAPL)'}
            detailNote="Measured Intel RAPL package power draw compared against sustained PL1 (45W) TDP limit."
          />

          <MetricCard
            id="cpu-freq"
            label="Clock Frequency"
            value={freqGhz}
            unit="GHz"
            decimals={2}
            sublabel={`Max turbo ${maxFreqGhz.toFixed(2)} GHz`}
            progressPercent={freqGhz !== null ? (freqGhz / maxFreqGhz) * 100 : null}
            tone={freqGhz === null ? 'unavailable' : 'neutral'}
            statusText={c.frequency !== null ? `${c.frequency} MHz` : undefined}
            isExpanded={Boolean(expandedCards['cpu-freq'])}
            onToggle={toggleCard}
            sessionMin={stats.freq.min}
            sessionAvg={stats.freq.avg}
            sessionMax={stats.freq.max}
            sparklineValues={history.map((h) => h.frequencyGhz)}
            sensorField={isSimulated ? 'simulated.cpu.frequency' : 'cpu.frequency'}
            detailNote="Effective average operating clock across active physical cores. Base clock is 2.40 GHz."
          />
        </div>
      </section>

      {/* Interactive 4-Core Telemetry Strip */}
      <section aria-label="Per-core utilization and temperature" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#f3f4f6]">Physical Core Telemetry</h2>
            <p className="mt-0.5 text-xs text-[#6b7280]">
              All 4 Coffee Lake-H physical cores · Hyper-Threading enabled (8 logical threads)
            </p>
          </div>
          <span className="text-xs font-mono text-[#9ca3af] tabular-nums">
            Base {((c.frequency_base ?? 2400) / 1000).toFixed(2)} GHz · Turbo {maxFreqGhz.toFixed(2)} GHz
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {cores.map((core) => {
            const isSelected = selectedCoreId === core.id;
            const load = core.utilization ?? 0;
            const barColor =
              core.utilization === null
                ? '#374151'
                : core.temperature !== null && core.temperature >= 85
                  ? '#ef4444'
                  : load >= 78
                    ? '#f59e0b'
                    : '#38bdf8';

            return (
              <button
                key={core.id}
                type="button"
                onClick={() => setSelectedCoreId(core.id)}
                className={`text-left rounded-xl border p-5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#38bdf8]/60 bg-[#141920]'
                    : 'border-white/[0.08] bg-[#111317] hover:border-white/[0.16]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#f3f4f6]">{core.label}</span>
                  <span className="text-[11px] font-mono text-[#6b7280]">{core.threads}</span>
                </div>

                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[#f3f4f6]">
                    {core.utilization !== null ? `${core.utilization}%` : '—'}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[#9ca3af]">
                    {core.temperature !== null ? `${core.temperature.toFixed(1)} °C` : 'Temp N/A'}
                  </span>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                  {core.utilization !== null && (
                    <div
                      className="h-full rounded-full transition-transform duration-300 origin-left"
                      style={{
                        width: '100%',
                        transform: `scaleX(${Math.max(0, Math.min(1, load / 100))})`,
                        backgroundColor: barColor,
                      }}
                    />
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs font-mono tabular-nums text-[#6b7280]">
                  <span>Clock</span>
                  <span className="text-[#d1d5db]">
                    {core.frequency !== null ? `${core.frequency.toLocaleString()} MHz` : 'Unavailable'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live CPU Telemetry Graphs */}
      <section aria-label="Real-time CPU history charts" className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#f3f4f6]">Live CPU History</h2>
          <p className="mt-0.5 text-xs text-[#6b7280]">
            Real-time utilization, thermal, power, and frequency curves
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <LiveChart
            title="CPU Utilization"
            metricKey="utilization"
            data={history}
            unit="%"
            decimals={0}
            yMin={0}
            yMax={100}
            yTicks={[0, 25, 50, 75, 100]}
            strokeColor="#38bdf8"
            isSimulated={isSimulated}
          />

          <LiveChart
            title="CPU Package Temperature"
            metricKey="temperature"
            data={history}
            unit="°C"
            decimals={1}
            yMin={30}
            yMax={105}
            yTicks={[30, 50, 70, 90, 105]}
            strokeColor="#f59e0b"
            limitValue={100}
            limitLabel="TjMAX 100°C"
            isSimulated={isSimulated}
          />

          <LiveChart
            title="CPU Package Power"
            metricKey="power"
            data={history}
            unit="W"
            decimals={1}
            yMin={0}
            yMax={80}
            yTicks={[0, 20, 40, 60, 80]}
            strokeColor="#76b900"
            limitValue={pl1}
            limitLabel={`PL1 ${pl1}W`}
            isSimulated={isSimulated}
          />

          <LiveChart
            title="CPU Frequency"
            metricKey="frequencyGhz"
            data={history}
            unit="GHz"
            decimals={2}
            yMin={0.5}
            yMax={4.5}
            yTicks={[1, 2, 3, 4]}
            strokeColor="#2dd4bf"
            limitValue={maxFreqGhz}
            limitLabel={`Boost ${maxFreqGhz.toFixed(1)}G`}
            isSimulated={isSimulated}
          />
        </div>
      </section>

      {/* System Subsystems Summary (RAM, Storage, Battery, Network) */}
      <section aria-label="Companion system telemetry" className="rounded-xl border border-white/[0.08] bg-[#111317] p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-[#f3f4f6]">
              Platform Telemetry
            </h2>
            <p className="mt-0.5 text-xs text-[#6b7280]">
              Memory, storage drives, battery health, and network throughput synced from /diamond_systems/
            </p>
          </div>
          {isSimulated && <span className="text-xs text-[#f59e0b]">Simulated Preview</span>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
          {/* RAM */}
          <div className="pt-4 first:pt-0 sm:pt-0 sm:pr-4 space-y-1.5">
            <div className="text-xs text-[#9ca3af]">System Memory (RAM)</div>
            <div className="font-mono text-xl font-semibold tabular-nums text-[#f3f4f6]">
              {ramUsed !== null && ramTotal !== null
                ? `${ramUsed.toFixed(2)} / ${ramTotal.toFixed(1)} GB`
                : 'Unavailable'}
            </div>
            <div className="text-xs text-[#6b7280] font-mono tabular-nums">
              {ramPct !== null ? `${Math.round(ramPct)}% used` : 'No reading'}
              {ram?.available !== null && ram?.available !== undefined
                ? ` · ${ram.available.toFixed(2)} GB free`
                : ''}
            </div>
          </div>

          {/* Storage */}
          <div className="pt-4 sm:pt-0 sm:px-4 space-y-1.5">
            <div className="text-xs text-[#9ca3af]">Storage Activity</div>
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9ca3af]">SSD</span>
                <span className="text-[#e5e7eb]">
                  {storage?.ssd?.activity !== null && storage?.ssd?.activity !== undefined
                    ? `${storage.ssd.activity}% · ${storage.ssd.temperature ?? '—'}°C`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9ca3af]">HDD</span>
                <span className="text-[#e5e7eb]">
                  {storage?.hdd?.activity !== null && storage?.hdd?.activity !== undefined
                    ? `${storage.hdd.activity}% · ${storage.hdd.temperature ?? '—'}°C`
                    : 'Unavailable'}
                </span>
              </div>
            </div>
          </div>

          {/* Battery */}
          <div className="pt-4 sm:pt-0 sm:px-4 space-y-1.5">
            <div className="text-xs text-[#9ca3af]">Battery</div>
            <div className="font-mono text-xl font-semibold tabular-nums text-[#f3f4f6]">
              {battery?.percentage !== null && battery?.percentage !== undefined
                ? `${Math.round(battery.percentage)}%`
                : 'Unavailable'}
            </div>
            <div className="text-xs text-[#6b7280] font-mono tabular-nums">
              {battery?.charging === true
                ? 'Charging'
                : battery?.charging === false
                  ? 'Discharging'
                  : 'State N/A'}
              {battery?.health !== null && battery?.health !== undefined
                ? ` · ${battery.health}% health`
                : ''}
              {battery?.voltage !== null && battery?.voltage !== undefined
                ? ` · ${battery.voltage.toFixed(2)} V`
                : ''}
            </div>
          </div>

          {/* Network */}
          <div className="pt-4 sm:pt-0 sm:pl-4 space-y-1.5">
            <div className="text-xs text-[#9ca3af]">Network Throughput</div>
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9ca3af]">Download</span>
                <span className="text-[#e5e7eb]">
                  {network?.download_speed !== null && network?.download_speed !== undefined
                    ? `${network.download_speed.toFixed(1)} Mbps`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9ca3af]">Upload</span>
                <span className="text-[#e5e7eb]">
                  {network?.upload_speed !== null && network?.upload_speed !== undefined
                    ? `${network.upload_speed.toFixed(1)} Mbps`
                    : 'Unavailable'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
