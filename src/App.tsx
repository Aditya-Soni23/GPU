import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Pause, Play, RefreshCw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Gtx1650Viewport } from './components/gpu3d/Gtx1650Viewport.tsx';
import { MetricCard, type MetricTone } from './components/MetricCard.tsx';
import { LiveChart } from './components/LiveChart.tsx';
import { SpecTable } from './components/SpecTable.tsx';
import { CpuDashboard } from './components/CpuDashboard.tsx';
import { InstructionsPage } from './components/InstructionsPage.tsx';
import { DeviceStatusBar } from './components/DeviceStatusBar.tsx';
import { HardwareBridgeDrawer } from './components/HardwareBridgeDrawer.tsx';
import { DEFAULT_DEVICE_ID } from './config/firebase.ts';
import {
  fetchFromLocalApi,
  fetchFromTauri,
  getSimulatedSample,
  isTauriEnvironment,
  probeHardwareBackend,
  seedSimulatedHistory,
} from './services/gpuDataService.ts';
import {
  getSimulatedSystemSample,
  seedSimulatedCpuHistory,
} from './services/cpuDataService.ts';
import {
  deriveConnectionState,
  subscribeToAuth,
  subscribeToDevice,
  subscribeToDeviceList,
} from './services/firebaseTelemetryService.ts';
import type {
  ActiveDataSource,
  BackendProbeResult,
  DataSourceMode,
  GpuMetrics,
  GpuTelemetryPacket,
  HistoryPoint,
  SimulationProfile,
} from './types/gpu.ts';
import type {
  BatteryMetrics,
  CloudConnectionState,
  CpuHistoryPoint,
  CpuMetrics,
  DeviceRegistryItem,
  DeviceSnapshot,
  NetworkMetrics,
  RamMetrics,
  StorageMetrics,
} from './types/telemetry.ts';

type SectionTab = 'gpu' | 'cpu' | 'instructions';

const REFRESH_OPTIONS = [
  { label: '0.5s', ms: 500 },
  { label: '1s', ms: 1000 },
  { label: '2s', ms: 2000 },
  { label: '5s', ms: 5000 },
];

const WINDOW_SIZES = [
  { label: '30 pts', count: 30 },
  { label: '60 pts', count: 60 },
  { label: '120 pts', count: 120 },
];

function computeStats(values: (number | null)[]) {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return { min: null, avg: null, max: null };
  return {
    min: Math.min(...valid),
    avg: valid.reduce((a, b) => a + b, 0) / valid.length,
    max: Math.max(...valid),
  };
}

function packetToHistoryPoint(pkt: GpuTelemetryPacket): HistoryPoint {
  return {
    timestamp: pkt.timestamp,
    temperature: pkt.gpu.temperature,
    utilization: pkt.gpu.utilization,
    power: pkt.gpu.power,
    memoryUsedGb:
      pkt.gpu.memory_used !== null
        ? Math.round((pkt.gpu.memory_used / 1024) * 100) / 100
        : null,
    fanRpm: pkt.gpu.fan_rpm,
    coreClock: pkt.gpu.core_clock,
    memoryClock: pkt.gpu.memory_clock,
  };
}

function mergeGpuMetrics(raw: Partial<GpuMetrics> | null | undefined): GpuMetrics {
  return {
    name: raw?.name ?? 'NVIDIA GeForce GTX 1650',
    temperature: raw?.temperature ?? null,
    utilization: raw?.utilization ?? null,
    memory_controller_utilization: raw?.memory_controller_utilization ?? null,
    power: raw?.power ?? null,
    power_limit: raw?.power_limit ?? null,
    memory_used: raw?.memory_used ?? null,
    memory_total: raw?.memory_total ?? null,
    fan_rpm: raw?.fan_rpm ?? null,
    fan_percent: raw?.fan_percent ?? null,
    core_clock: raw?.core_clock ?? null,
    memory_clock: raw?.memory_clock ?? null,
    core_clock_max: raw?.core_clock_max ?? null,
    memory_clock_max: raw?.memory_clock_max ?? null,
    driver_version: raw?.driver_version ?? null,
    vbios_version: raw?.vbios_version ?? null,
    architecture: raw?.architecture ?? 'Turing (TU117)',
    memory_type: raw?.memory_type ?? null,
    memory_bus_width: raw?.memory_bus_width ?? '128-bit',
    cuda_cores: raw?.cuda_cores ?? 896,
    pcie_gen_current: raw?.pcie_gen_current ?? null,
    pcie_gen_max: raw?.pcie_gen_max ?? null,
    pcie_width_current: raw?.pcie_width_current ?? null,
    pcie_width_max: raw?.pcie_width_max ?? null,
    pstate: raw?.pstate ?? null,
    thermal_slowdown_temp: raw?.thermal_slowdown_temp ?? 92,
    gpu_uuid: raw?.gpu_uuid ?? null,
  };
}

const EMPTY_PACKET: GpuTelemetryPacket = {
  gpu: mergeGpuMetrics({ name: 'No GPU Connected', architecture: null, memory_bus_width: null, cuda_cores: null, thermal_slowdown_temp: null }),
  source: 'unavailable',
  isSimulated: false,
  timestamp: Date.now(),
  collectorLatencyMs: null,
};

const DEFAULT_DEVICES: DeviceRegistryItem[] = [
  {
    id: DEFAULT_DEVICE_ID,
    name: 'Lenovo Legion Y540',
    model: 'Legion Y540-15IRH',
    os: 'Windows 11',
    online: false,
    lastUpdated: null,
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<SectionTab>(() => {
    if (typeof window === 'undefined') return 'gpu';
    const tab = new URLSearchParams(window.location.search).get('tab');
    return tab === 'cpu' || tab === 'instructions' ? tab : 'gpu';
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Device & Cloud Auth state
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(DEFAULT_DEVICE_ID);
  const [devices, setDevices] = useState<DeviceRegistryItem[]>(DEFAULT_DEVICES);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudSnapshot, setCloudSnapshot] = useState<DeviceSnapshot | null>(null);
  const [cloudRawState, setCloudRawState] = useState<
    'connecting' | 'connected' | 'disconnected' | 'permission-denied'
  >('connecting');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Collector & playback state
  const [sourceMode, setSourceMode] = useState<DataSourceMode>('auto');
  const [simProfile, setSimProfile] = useState<SimulationProfile>('balanced');
  const [hideSimFanRpm, setHideSimFanRpm] = useState(false);
  const [refreshMs, setRefreshMs] = useState(1000);
  const [windowSize, setWindowSize] = useState(60);
  const [paused, setPaused] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [lastProbe, setLastProbe] = useState<BackendProbeResult | null>(null);
  const [probing, setProbing] = useState(false);
  const [packet, setPacket] = useState<GpuTelemetryPacket>(() =>
    getSimulatedSample('balanced', false),
  );
  const [history, setHistory] = useState<HistoryPoint[]>(() =>
    seedSimulatedHistory('balanced', false, 28, 1000).map(packetToHistoryPoint),
  );

  // CPU & platform state
  const [cpuState, setCpuState] = useState<{
    cpu: CpuMetrics | null;
    ram: RamMetrics | null;
    storage: StorageMetrics | null;
    battery: BatteryMetrics | null;
    network: NetworkMetrics | null;
    history: CpuHistoryPoint[];
  }>(() => {
    const seeded = seedSimulatedCpuHistory('balanced', 28, 1000);
    return {
      cpu: seeded.latest.cpu,
      ram: seeded.latest.ram,
      storage: seeded.latest.storage,
      battery: seeded.latest.battery,
      network: seeded.latest.network,
      history: seeded.history,
    };
  });

  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [activeSource, setActiveSource] = useState<ActiveDataSource>('simulation');
  const resolvedAutoSourceRef = useRef<ActiveDataSource | null>(null);
  const didInitialProbeRef = useRef(false);

  const toggleCard = useCallback((id: string) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    return subscribeToAuth((user) => {
      setFirebaseUser(user);
    });
  }, []);

  // Device registry list (only when signed in or reading cloud)
  useEffect(() => {
    if (!firebaseUser && sourceMode !== 'firebase') return;
    return subscribeToDeviceList((list) => {
      if (list.length > 0) setDevices(list);
    });
  }, [firebaseUser, sourceMode]);

  // Keep relative "Updated Xs ago" and stale-data detection accurate
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);

  // Subscribe to Firebase Realtime Database when in Firebase mode
  useEffect(() => {
    if (sourceMode !== 'firebase') return;

    const unsubscribe = subscribeToDevice(selectedDeviceId, {
      onStateChange: (state, err) => {
        setCloudRawState(state);
        setCloudError(err ?? null);
      },
      onSnapshot: (snap) => {
        setCloudSnapshot(snap);
        if (!snap) {
          setPacket(EMPTY_PACKET);
          setActiveSource('firebase');
          return;
        }
        const gpuTs = snap.gpu?.timestamp ?? snap.status.last_updated ?? Date.now();
        const gpuPkt: GpuTelemetryPacket = {
          gpu: mergeGpuMetrics(snap.gpu),
          source: 'firebase',
          isSimulated: false,
          timestamp: gpuTs,
          collectorLatencyMs: null,
        };
        setPacket(gpuPkt);
        setActiveSource('firebase');
        setHistory((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.timestamp === gpuTs) return prev;
          const next = [...prev, packetToHistoryPoint(gpuPkt)];
          return next.length > 120 ? next.slice(next.length - 120) : next;
        });

        setCpuState((prev) => {
          const cpuTs = snap.cpu?.timestamp ?? snap.status.last_updated ?? Date.now();
          const lastCpu = prev.history[prev.history.length - 1];
          const shouldAppend = snap.cpu !== null && (!lastCpu || lastCpu.timestamp !== cpuTs);
          const nextHist = shouldAppend
            ? [
                ...prev.history,
                {
                  timestamp: cpuTs,
                  utilization: snap.cpu!.utilization,
                  temperature: snap.cpu!.temperature,
                  power: snap.cpu!.power,
                  frequencyGhz:
                    snap.cpu!.frequency !== null
                      ? Math.round((snap.cpu!.frequency / 1000) * 100) / 100
                      : null,
                },
              ].slice(-120)
            : prev.history;

          return {
            cpu: snap.cpu,
            ram: snap.ram,
            storage: snap.storage,
            battery: snap.battery,
            network: snap.network,
            history: nextHist,
          };
        });
      },
    });

    return () => {
      unsubscribe();
    };
  }, [sourceMode, selectedDeviceId]);

  const cloudState: CloudConnectionState | null = useMemo(() => {
    if (sourceMode !== 'firebase') return null;
    return deriveConnectionState(cloudRawState, cloudSnapshot, nowTick);
  }, [sourceMode, cloudRawState, cloudSnapshot, nowTick]);

  const runProbe = useCallback(async () => {
    setProbing(true);
    const result = await probeHardwareBackend();
    setLastProbe(result);
    resolvedAutoSourceRef.current = result.available ? result.source : 'simulation';
    setProbing(false);
    return result;
  }, []);

  const collectOnce = useCallback(async () => {
    if (sourceMode === 'firebase') return; // Driven by live onValue() listener
    setIsRefreshing(true);
    let nextPacket: GpuTelemetryPacket;

    if (sourceMode === 'simulation') {
      nextPacket = getSimulatedSample(simProfile, hideSimFanRpm);
    } else if (sourceMode === 'live') {
      if (isTauriEnvironment()) {
        nextPacket = (await fetchFromTauri()) ?? EMPTY_PACKET;
      } else {
        nextPacket = await fetchFromLocalApi();
      }
    } else {
      const cached = resolvedAutoSourceRef.current;
      if (cached === 'tauri') {
        nextPacket =
          (await fetchFromTauri()) ?? getSimulatedSample(simProfile, hideSimFanRpm);
      } else if (cached === 'nvidia-smi') {
        nextPacket = await fetchFromLocalApi();
      } else {
        nextPacket = getSimulatedSample(simProfile, hideSimFanRpm);
      }
    }

    setPacket(nextPacket);
    setActiveSource(nextPacket.source);
    setHistory((prev) => {
      const next = [...prev, packetToHistoryPoint(nextPacket)];
      return next.length > 120 ? next.slice(next.length - 120) : next;
    });

    // Update simulated CPU & platform telemetry ONLY in simulation / auto-fallback mode
    if (nextPacket.isSimulated) {
      const sysSample = getSimulatedSystemSample(simProfile);
      setCpuState((prev) => {
        const pt: CpuHistoryPoint = {
          timestamp: sysSample.timestamp,
          utilization: sysSample.cpu.utilization,
          temperature: sysSample.cpu.temperature,
          power: sysSample.cpu.power,
          frequencyGhz:
            sysSample.cpu.frequency !== null
              ? Math.round((sysSample.cpu.frequency / 1000) * 100) / 100
              : null,
        };
        return {
          cpu: sysSample.cpu,
          ram: sysSample.ram,
          storage: sysSample.storage,
          battery: sysSample.battery,
          network: sysSample.network,
          history: [...prev.history, pt].slice(-120),
        };
      });
    } else if (sourceMode === 'live') {
      // Clear simulated CPU metrics in live-local mode so we never mix mock & live readings
      setCpuState({
        cpu: null,
        ram: null,
        storage: null,
        battery: null,
        network: null,
        history: [],
      });
    }

    setIsRefreshing(false);
  }, [sourceMode, simProfile, hideSimFanRpm]);

  // Initial local backend probe on mount
  useEffect(() => {
    if (didInitialProbeRef.current) return;
    didInitialProbeRef.current = true;
    void (async () => {
      const probe = await runProbe();
      if (probe.available && sourceMode === 'auto') {
        const live =
          probe.source === 'tauri'
            ? await fetchFromTauri()
            : await fetchFromLocalApi();
        if (live && live.source !== 'unavailable') {
          setPacket(live);
          setActiveSource(live.source);
          setHistory([packetToHistoryPoint(live)]);
        }
      }
    })();
  }, [runProbe, sourceMode]);

  const handleChangeSourceMode = useCallback(
    (mode: DataSourceMode) => {
      setSourceMode(mode);
      if (mode === 'live' || mode === 'firebase') {
        setHistory([]);
        setPacket(EMPTY_PACKET);
        setCpuState({
          cpu: null,
          ram: null,
          storage: null,
          battery: null,
          network: null,
          history: [],
        });
        setCloudSnapshot(null);
        setActiveSource(mode === 'firebase' ? 'firebase' : 'unavailable');
      } else if (mode === 'simulation') {
        const seededGpu = seedSimulatedHistory(simProfile, hideSimFanRpm, 28, refreshMs);
        setHistory(seededGpu.map(packetToHistoryPoint));
        setPacket(seededGpu[seededGpu.length - 1]);
        const seededCpu = seedSimulatedCpuHistory(simProfile, 28, refreshMs);
        setCpuState({
          cpu: seededCpu.latest.cpu,
          ram: seededCpu.latest.ram,
          storage: seededCpu.latest.storage,
          battery: seededCpu.latest.battery,
          network: seededCpu.latest.network,
          history: seededCpu.history,
        });
        setActiveSource('simulation');
      }
    },
    [simProfile, hideSimFanRpm, refreshMs],
  );

  // Polling loop (disabled in Firebase push mode or when paused / tab hidden)
  useEffect(() => {
    if (paused || sourceMode === 'firebase') return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void collectOnce();
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [paused, sourceMode, refreshMs, collectOnce]);

  const visibleHistory = useMemo(() => history.slice(-windowSize), [history, windowSize]);
  const visibleCpuHistory = useMemo(
    () => cpuState.history.slice(-windowSize),
    [cpuState.history, windowSize],
  );

  const gpu = packet.gpu;
  const vramUsedGb = gpu.memory_used !== null ? gpu.memory_used / 1024 : null;
  const vramTotalGb = gpu.memory_total !== null ? gpu.memory_total / 1024 : 4;
  const vramPct =
    gpu.memory_used !== null && gpu.memory_total !== null && gpu.memory_total > 0
      ? (gpu.memory_used / gpu.memory_total) * 100
      : null;

  const powerPct =
    gpu.power !== null && gpu.power_limit !== null && gpu.power_limit > 0
      ? (gpu.power / gpu.power_limit) * 100
      : gpu.power !== null
        ? (gpu.power / 75) * 100
        : null;

  const coreClockPct =
    gpu.core_clock !== null && gpu.core_clock_max
      ? (gpu.core_clock / gpu.core_clock_max) * 100
      : null;

  const memClockPct =
    gpu.memory_clock !== null && gpu.memory_clock_max
      ? (gpu.memory_clock / gpu.memory_clock_max) * 100
      : null;

  const tempTone: MetricTone =
    gpu.temperature === null
      ? 'unavailable'
      : gpu.temperature >= 82
        ? 'critical'
        : gpu.temperature >= 68
          ? 'warm'
          : 'nominal';

  const tempStatus =
    gpu.temperature === null
      ? undefined
      : gpu.temperature >= 82
        ? 'High Temp'
        : gpu.temperature >= 68
          ? 'Warm'
          : 'Nominal';

  const sourceBadgeText =
    activeSource === 'firebase'
      ? cloudState === 'connected'
        ? 'Live · Firebase Cloud'
        : cloudState === 'stale'
          ? 'Stale · Firebase Cloud'
          : cloudState === 'offline'
            ? 'Offline · Firebase Cloud'
            : cloudState === 'permission-denied'
              ? 'Auth Required · Firebase'
              : 'Connecting · Firebase'
      : activeSource === 'tauri'
        ? 'Live · Tauri Bridge'
        : activeSource === 'nvidia-smi'
          ? 'Live · nvidia-smi'
          : activeSource === 'simulation'
            ? 'Simulated Preview'
            : 'Unavailable';

  const stats = useMemo(
    () => ({
      util: computeStats(visibleHistory.map((h) => h.utilization)),
      temp: computeStats(visibleHistory.map((h) => h.temperature)),
      power: computeStats(visibleHistory.map((h) => h.power)),
      vram: computeStats(visibleHistory.map((h) => h.memoryUsedGb)),
      fanRpm: computeStats(visibleHistory.map((h) => h.fanRpm)),
      coreClock: computeStats(visibleHistory.map((h) => h.coreClock)),
      memClock: computeStats(visibleHistory.map((h) => h.memoryClock)),
    }),
    [visibleHistory],
  );

  const fanCardValue = gpu.fan_rpm !== null ? gpu.fan_rpm : null;
  const fanSublabel =
    gpu.fan_rpm !== null
      ? `${gpu.fan_percent ?? '—'}% duty · ${packet.isSimulated ? 'Simulated' : 'Sensor'}`
      : gpu.fan_percent !== null
        ? `${gpu.fan_percent}% duty · RPM not reported`
        : 'RPM not reported · Decorative animation';

  const fanStatusText =
    gpu.fan_rpm !== null
      ? packet.isSimulated
        ? 'Simulated'
        : 'Active'
      : 'Sensor N/A';

  const isStaleOrOfflineCloud =
    activeSource === 'firebase' &&
    (cloudState === 'stale' ||
      cloudState === 'offline' ||
      cloudState === 'permission-denied' ||
      cloudState === 'disconnected');

  return (
    <div className="min-h-screen bg-[#090a0c] text-[#f3f4f6] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090a0c]/95">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('gpu')}
            className="font-display text-xs sm:text-base font-bold tracking-[0.14em] text-[#f3f4f6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            DIAMOND SYSTEMS
          </button>

          {/* Zone 2: Primary Navigation Links (GPU / CPU / Instructions) */}
          <nav className="flex items-center gap-4 sm:gap-7" aria-label="Primary navigation">
            {(
              [
                { id: 'gpu', label: 'GPU' },
                { id: 'cpu', label: 'CPU' },
                { id: 'instructions', label: 'Instructions' },
              ] as { id: SectionTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id ? 'text-white' : 'text-[#9ca3af] hover:text-white'
                }`}
              >
                {tab.label}
                {activeTab === tab.id && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[#76b900]"
                  />
                )}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#14171d] px-3 sm:px-3.5 py-2 text-xs font-medium text-[#f3f4f6] hover:border-white/[0.24] hover:bg-[#1a1e26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#76b900]" />
              <span className="hidden sm:inline">Hardware Bridge</span>
              <span className="sm:hidden">Bridge</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {activeTab === 'instructions' ? (
          <InstructionsPage onOpenBridge={() => setDrawerOpen(true)} />
        ) : (
          <>
            {/* Device Status & Multi-Device Selector */}
            <DeviceStatusBar
              devices={devices}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={setSelectedDeviceId}
              deviceStatus={cloudSnapshot?.status ?? null}
              cloudState={cloudState}
              isSimulated={packet.isSimulated}
              lastUpdated={
                activeSource === 'firebase'
                  ? (cloudSnapshot?.status.last_updated ?? null)
                  : packet.timestamp
              }
            />

            {/* Cloud Stale / Offline / Auth Banner */}
            {isStaleOrOfflineCloud && (
              <div className="rounded-xl border border-[#f59e0b]/25 bg-[#1a150b] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-medium text-[#fde68a]">
                    {cloudState === 'permission-denied'
                      ? 'Firebase authentication required'
                      : cloudState === 'stale'
                        ? 'Displayed readings are stale'
                        : 'Device offline or not transmitting'}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#d6b978]">
                    {cloudState === 'permission-denied'
                      ? 'Sign in inside Hardware Bridge with an authorized dashboard account to read /diamond_systems/.'
                      : cloudState === 'stale'
                        ? 'No recent heartbeat arrived from the Legion Y540 collector within 12 seconds. Old values are marked stale, not live.'
                        : 'Start collector/legion_collector.py on your Windows 11 laptop, or switch to Simulated Preview to inspect the UI.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {cloudState === 'permission-denied' ? (
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(true)}
                      className="rounded-lg bg-[#76b900] px-3.5 py-2 text-xs font-medium text-[#090a0c] hover:bg-[#82c900] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Sign In
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleChangeSourceMode('simulation')}
                      className="rounded-lg border border-white/[0.14] bg-[#14171d] px-3.5 py-2 text-xs font-medium text-[#f3f4f6] hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Simulated Preview
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'cpu' ? (
              <CpuDashboard
                cpu={cpuState.cpu}
                ram={cpuState.ram}
                storage={cpuState.storage}
                battery={cpuState.battery}
                network={cpuState.network}
                history={visibleCpuHistory}
                isSimulated={packet.isSimulated}
                sourceLabel={sourceBadgeText}
              />
            ) : (
              <div className="space-y-8">
                {/* Preserved 3D GTX 1650 Hero Viewport */}
                <Gtx1650Viewport
                  fanRpm={gpu.fan_rpm}
                  fanPercent={gpu.fan_percent}
                  utilization={gpu.utilization}
                  temperature={gpu.temperature}
                  isSimulated={packet.isSimulated}
                  sourceLabel={sourceBadgeText}
                />

                {/* Workspace Telemetry Controls Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#9ca3af]">
                    <span
                      className={`font-medium ${
                        activeSource === 'simulation'
                          ? 'text-[#f59e0b]'
                          : activeSource === 'unavailable' || isStaleOrOfflineCloud
                            ? 'text-[#ef4444]'
                            : 'text-[#76b900]'
                      }`}
                    >
                      {sourceBadgeText}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums font-mono">
                      Updated {new Date(packet.timestamp).toLocaleTimeString()}
                    </span>
                    {packet.isSimulated && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => setDrawerOpen(true)}
                          className="text-[#d1d5db] underline decoration-white/25 underline-offset-2 hover:text-white cursor-pointer"
                        >
                          Configure collector
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {sourceMode !== 'firebase' && (
                      <>
                        <div
                          className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#111317] p-0.5"
                          role="group"
                          aria-label="Refresh interval"
                        >
                          {REFRESH_OPTIONS.map((opt) => (
                            <button
                              key={opt.ms}
                              type="button"
                              onClick={() => setRefreshMs(opt.ms)}
                              className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                                refreshMs === opt.ms
                                  ? 'bg-white/[0.12] text-white'
                                  : 'text-[#9ca3af] hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setPaused((p) => !p)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111317] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:border-white/[0.18] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                          {paused ? 'Resume' : 'Pause'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void collectOnce()}
                          aria-label="Refresh GPU telemetry"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111317] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:border-white/[0.18] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                          Refresh
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {activeSource === 'unavailable' && (
                  <div className="rounded-xl border border-[#f59e0b]/25 bg-[#1a150b] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-sm font-medium text-[#fde68a]">
                        Live nvidia-smi collector unavailable
                      </h2>
                      <p className="mt-1 text-xs text-[#d6b978]">
                        {packet.message ??
                          'No NVIDIA GPU utility responded on this host. Switch to Simulated Preview or Firebase Cloud.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleChangeSourceMode('simulation')}
                      className="rounded-lg bg-[#76b900] px-3.5 py-2 text-xs font-medium text-[#090a0c] hover:bg-[#82c900] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Use Simulated Preview
                    </button>
                  </div>
                )}

                {/* Primary 4 Telemetry Metrics */}
                <section aria-label="Primary GPU statistics">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <MetricCard
                      id="utilization"
                      label="GPU Utilization"
                      value={gpu.utilization}
                      unit="%"
                      sublabel={
                        gpu.memory_controller_utilization !== null
                          ? `Mem controller ${gpu.memory_controller_utilization}%`
                          : 'Core compute load'
                      }
                      progressPercent={gpu.utilization}
                      tone={gpu.utilization === null ? 'unavailable' : gpu.utilization >= 92 ? 'warm' : 'nominal'}
                      statusText={
                        gpu.utilization === null
                          ? undefined
                          : gpu.utilization >= 90
                            ? 'Heavy Load'
                            : gpu.utilization >= 35
                              ? 'Active'
                              : 'Idle'
                      }
                      isExpanded={Boolean(expandedCards.utilization)}
                      onToggle={toggleCard}
                      sessionMin={stats.util.min}
                      sessionAvg={stats.util.avg}
                      sessionMax={stats.util.max}
                      sparklineValues={visibleHistory.map((h) => h.utilization)}
                      sensorField={packet.isSimulated ? 'simulated.utilization' : 'utilization.gpu'}
                      detailNote="Percent of time over the past sample period during which one or more kernels were executing on the GPU."
                    />

                    <MetricCard
                      id="temperature"
                      label="GPU Temperature"
                      value={gpu.temperature}
                      unit="°C"
                      decimals={1}
                      sublabel={
                        gpu.thermal_slowdown_temp !== null
                          ? `Slowdown limit ${gpu.thermal_slowdown_temp} °C`
                          : 'Core die sensor'
                      }
                      progressPercent={gpu.temperature !== null ? (gpu.temperature / 95) * 100 : null}
                      tone={tempTone}
                      statusText={tempStatus}
                      isExpanded={Boolean(expandedCards.temperature)}
                      onToggle={toggleCard}
                      sessionMin={stats.temp.min}
                      sessionAvg={stats.temp.avg}
                      sessionMax={stats.temp.max}
                      sparklineValues={visibleHistory.map((h) => h.temperature)}
                      sensorField={packet.isSimulated ? 'simulated.temperature' : 'temperature.gpu'}
                      detailNote="Core temperature reported by the on-die thermal diode. Sustained temperatures below 80 °C provide healthy margin."
                    />

                    <MetricCard
                      id="power"
                      label="Power Draw"
                      value={gpu.power}
                      unit="W"
                      decimals={1}
                      sublabel={`Limit ${(gpu.power_limit ?? 75).toFixed(1)} W TDP`}
                      progressPercent={powerPct}
                      tone={powerPct === null ? 'unavailable' : powerPct >= 92 ? 'warm' : 'nominal'}
                      statusText={powerPct === null ? undefined : powerPct >= 92 ? 'Near Limit' : 'Nominal'}
                      isExpanded={Boolean(expandedCards.power)}
                      onToggle={toggleCard}
                      sessionMin={stats.power.min}
                      sessionAvg={stats.power.avg}
                      sessionMax={stats.power.max}
                      sparklineValues={visibleHistory.map((h) => h.power)}
                      sensorField={packet.isSimulated ? 'simulated.power' : 'power.draw'}
                      detailNote="Instantaneous board power draw measured against the GTX 1650 power limit."
                    />

                    <MetricCard
                      id="vram"
                      label="VRAM Usage"
                      value={vramUsedGb}
                      unit="GB"
                      decimals={2}
                      sublabel={`of ${vramTotalGb.toFixed(2)} GB total`}
                      progressPercent={vramPct}
                      tone={
                        vramPct === null
                          ? 'unavailable'
                          : vramPct >= 90
                            ? 'critical'
                            : vramPct >= 75
                              ? 'warm'
                              : 'nominal'
                      }
                      statusText={vramPct === null ? undefined : `${Math.round(vramPct)}%`}
                      isExpanded={Boolean(expandedCards.vram)}
                      onToggle={toggleCard}
                      sessionMin={stats.vram.min}
                      sessionAvg={stats.vram.avg}
                      sessionMax={stats.vram.max}
                      sparklineValues={visibleHistory.map((h) => h.memoryUsedGb)}
                      sensorField={packet.isSimulated ? 'simulated.memory_used' : 'memory.used'}
                      detailNote="Dedicated framebuffer memory allocated out of 4,096 MiB total GDDR capacity."
                    />
                  </div>
                </section>

                {/* Secondary 4 Hardware Metrics */}
                <section aria-label="Secondary GPU statistics">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <MetricCard
                      id="fan"
                      label="Fan Speed"
                      value={fanCardValue}
                      unit="RPM"
                      sublabel={fanSublabel}
                      progressPercent={
                        gpu.fan_percent !== null
                          ? gpu.fan_percent
                          : gpu.fan_rpm !== null
                            ? (gpu.fan_rpm / 3200) * 100
                            : null
                      }
                      tone={fanCardValue === null ? 'unavailable' : 'neutral'}
                      statusText={fanStatusText}
                      unavailableText="Not Reported"
                      isExpanded={Boolean(expandedCards.fan)}
                      onToggle={toggleCard}
                      sessionMin={stats.fanRpm.min}
                      sessionAvg={stats.fanRpm.avg}
                      sessionMax={stats.fanRpm.max}
                      sparklineValues={visibleHistory.map((h) => h.fanRpm)}
                      sensorField={
                        packet.isSimulated
                          ? gpu.fan_rpm === null
                            ? 'simulated.fan_rpm (null)'
                            : 'simulated.fan_rpm'
                          : 'fan.speed / NVML RPM'
                      }
                      detailNote="When RPM is unavailable, the 3D fans run a clearly labeled decorative spin and never report fake sensor values."
                    />

                    <MetricCard
                      id="coreClock"
                      label="Core Clock"
                      value={gpu.core_clock}
                      unit="MHz"
                      sublabel={
                        gpu.core_clock_max
                          ? `Max boost ${gpu.core_clock_max.toLocaleString()} MHz`
                          : 'Graphics clock domain'
                      }
                      progressPercent={coreClockPct}
                      tone="neutral"
                      statusText={gpu.pstate ?? undefined}
                      isExpanded={Boolean(expandedCards.coreClock)}
                      onToggle={toggleCard}
                      sessionMin={stats.coreClock.min}
                      sessionAvg={stats.coreClock.avg}
                      sessionMax={stats.coreClock.max}
                      sparklineValues={visibleHistory.map((h) => h.coreClock)}
                      sensorField={packet.isSimulated ? 'simulated.core_clock' : 'clocks.gr'}
                      detailNote="Active TU117 shader clock frequency dynamically adjusted by GPU Boost."
                    />

                    <MetricCard
                      id="memClock"
                      label="Memory Clock"
                      value={gpu.memory_clock}
                      unit="MHz"
                      sublabel={
                        gpu.memory_clock_max
                          ? `Max ${gpu.memory_clock_max.toLocaleString()} MHz`
                          : 'Memory bus clock'
                      }
                      progressPercent={memClockPct}
                      tone="neutral"
                      statusText={gpu.memory_type ?? undefined}
                      isExpanded={Boolean(expandedCards.memClock)}
                      onToggle={toggleCard}
                      sessionMin={stats.memClock.min}
                      sessionAvg={stats.memClock.avg}
                      sessionMax={stats.memClock.max}
                      sparklineValues={visibleHistory.map((h) => h.memoryClock)}
                      sensorField={packet.isSimulated ? 'simulated.memory_clock' : 'clocks.mem'}
                      detailNote="Effective memory frequency supporting the 128-bit GTX 1650 memory interface."
                    />

                    <MetricCard
                      id="vramHeadroom"
                      label="VRAM Free"
                      value={
                        gpu.memory_total !== null && gpu.memory_used !== null
                          ? Math.max(0, gpu.memory_total - gpu.memory_used) / 1024
                          : null
                      }
                      unit="GB"
                      decimals={2}
                      sublabel="Available framebuffer"
                      progressPercent={vramPct !== null ? Math.max(0, 100 - vramPct) : null}
                      tone={vramPct !== null && vramPct >= 88 ? 'warm' : 'neutral'}
                      statusText={gpu.memory_bus_width ?? undefined}
                      isExpanded={Boolean(expandedCards.vramHeadroom)}
                      onToggle={toggleCard}
                      sessionMin={
                        stats.vram.max !== null ? Math.max(0, vramTotalGb - stats.vram.max) : null
                      }
                      sessionAvg={
                        stats.vram.avg !== null ? Math.max(0, vramTotalGb - stats.vram.avg) : null
                      }
                      sessionMax={
                        stats.vram.min !== null ? Math.max(0, vramTotalGb - stats.vram.min) : null
                      }
                      sparklineValues={visibleHistory.map((h) =>
                        h.memoryUsedGb !== null ? Math.max(0, vramTotalGb - h.memoryUsedGb) : null,
                      )}
                      sensorField="derived (memory.total - memory.used)"
                      detailNote="Remaining unallocated GPU memory available before system RAM paging occurs."
                    />
                  </div>
                </section>

                {/* Live Real-Time Telemetry Graphs */}
                <section aria-label="Real-time GPU history charts" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[#f3f4f6]">
                        Live Telemetry History
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6b7280]">
                        Session recordings · Hover any graph to inspect exact timestamped readings
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div
                        className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#111317] p-0.5"
                        role="group"
                        aria-label="Chart history window"
                      >
                        {WINDOW_SIZES.map((w) => (
                          <button
                            key={w.count}
                            type="button"
                            onClick={() => setWindowSize(w.count)}
                            className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                              windowSize === w.count
                                ? 'bg-white/[0.12] text-white'
                                : 'text-[#9ca3af] hover:text-white'
                            }`}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setHistory([packetToHistoryPoint(packet)])}
                        aria-label="Clear session history"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111317] px-2.5 py-1.5 text-xs text-[#9ca3af] hover:border-white/[0.18] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <LiveChart
                      title="GPU Temperature"
                      metricKey="temperature"
                      data={visibleHistory}
                      unit="°C"
                      decimals={1}
                      yMin={20}
                      yMax={100}
                      yTicks={[20, 40, 60, 80, 100]}
                      strokeColor="#76b900"
                      limitValue={gpu.thermal_slowdown_temp ?? 92}
                      limitLabel="Slowdown"
                      isSimulated={packet.isSimulated}
                    />

                    <LiveChart
                      title="GPU Utilization"
                      metricKey="utilization"
                      data={visibleHistory}
                      unit="%"
                      decimals={0}
                      yMin={0}
                      yMax={100}
                      yTicks={[0, 25, 50, 75, 100]}
                      strokeColor="#38bdf8"
                      isSimulated={packet.isSimulated}
                    />

                    <LiveChart
                      title="Power Consumption"
                      metricKey="power"
                      data={visibleHistory}
                      unit="W"
                      decimals={1}
                      yMin={0}
                      yMax={90}
                      yTicks={[0, 20, 40, 60, 80]}
                      strokeColor="#a3e635"
                      limitValue={gpu.power_limit ?? 75}
                      limitLabel={`${(gpu.power_limit ?? 75).toFixed(0)}W TDP`}
                      isSimulated={packet.isSimulated}
                    />

                    <LiveChart
                      title="VRAM Usage"
                      metricKey="memoryUsedGb"
                      data={visibleHistory}
                      unit="GB"
                      decimals={2}
                      yMin={0}
                      yMax={4.5}
                      yTicks={[0, 1, 2, 3, 4]}
                      strokeColor="#2dd4bf"
                      limitValue={vramTotalGb}
                      limitLabel={`${vramTotalGb.toFixed(1)} GB Cap`}
                      isSimulated={packet.isSimulated}
                    />
                  </div>
                </section>

                {/* Hardware Specifications Panel */}
                <SpecTable gpu={gpu} isSimulated={packet.isSimulated} />
              </div>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-white/[0.06] mt-12">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-4 px-5 sm:px-8 py-6 text-xs text-[#6b7280]">
          <span>DIAMOND SYSTEMS · Cloud Hardware Monitoring Platform</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('gpu')}
              className="hover:text-[#d1d5db] transition-colors cursor-pointer"
            >
              GPU
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cpu')}
              className="hover:text-[#d1d5db] transition-colors cursor-pointer"
            >
              CPU
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('instructions')}
              className="hover:text-[#d1d5db] transition-colors cursor-pointer"
            >
              Instructions
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="hover:text-[#d1d5db] transition-colors cursor-pointer"
            >
              Hardware Bridge
            </button>
          </div>
        </div>
      </footer>

      <HardwareBridgeDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        sourceMode={sourceMode}
        onChangeSourceMode={handleChangeSourceMode}
        activeSource={activeSource}
        selectedDeviceId={selectedDeviceId}
        cloudState={cloudState}
        cloudError={cloudError}
        firebaseUser={firebaseUser}
        simProfile={simProfile}
        onChangeSimProfile={setSimProfile}
        hideSimFanRpm={hideSimFanRpm}
        onToggleHideSimFanRpm={() => setHideSimFanRpm((v) => !v)}
        lastProbe={lastProbe}
        probing={probing}
        onProbe={() => void runProbe()}
        collectorLatencyMs={packet.collectorLatencyMs}
      />
    </div>
  );
}
