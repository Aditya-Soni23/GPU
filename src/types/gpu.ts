export type DataSourceMode = 'auto' | 'firebase' | 'live' | 'simulation';

export type ActiveDataSource = 'firebase' | 'tauri' | 'nvidia-smi' | 'simulation' | 'unavailable';

export type SimulationProfile = 'idle' | 'balanced' | 'gaming' | 'stress';

export interface GpuMetrics {
  name: string;
  temperature: number | null;
  utilization: number | null;
  memory_controller_utilization: number | null;
  power: number | null;
  power_limit: number | null;
  memory_used: number | null; // MiB
  memory_total: number | null; // MiB
  fan_rpm: number | null;
  fan_percent: number | null;
  core_clock: number | null; // MHz
  memory_clock: number | null; // MHz
  core_clock_max: number | null; // MHz
  memory_clock_max: number | null; // MHz
  driver_version: string | null;
  vbios_version: string | null;
  architecture: string | null;
  memory_type: string | null;
  memory_bus_width: string | null;
  cuda_cores: number | null;
  pcie_gen_current: number | null;
  pcie_gen_max: number | null;
  pcie_width_current: number | null;
  pcie_width_max: number | null;
  pstate: string | null;
  thermal_slowdown_temp: number | null;
  gpu_uuid: string | null;
}

export interface GpuTelemetryPacket {
  gpu: GpuMetrics;
  source: ActiveDataSource;
  isSimulated: boolean;
  timestamp: number;
  collectorLatencyMs: number | null;
  message?: string;
}

export interface HistoryPoint {
  timestamp: number;
  temperature: number | null;
  utilization: number | null;
  power: number | null;
  memoryUsedGb: number | null;
  fanRpm: number | null;
  coreClock: number | null;
  memoryClock: number | null;
}

export interface BackendProbeResult {
  available: boolean;
  source: ActiveDataSource;
  reason?: string;
  checkedAt: number;
}
