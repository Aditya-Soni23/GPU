import type { GpuMetrics } from './gpu.ts';

export type CloudConnectionState =
  | 'connected'
  | 'connecting'
  | 'disconnected'
  | 'offline'
  | 'stale'
  | 'permission-denied';

export interface DeviceStatus {
  online: boolean;
  last_updated: number | null;
  device_name: string;
  device_model: string | null;
  os: string | null;
  collector_version?: string | null;
}

export interface CpuCoreMetrics {
  id: number;
  label: string;
  threads: string;
  utilization: number | null; // %
  temperature: number | null; // °C
  frequency: number | null; // MHz
}

export interface CpuMetrics {
  name: string;
  architecture: string | null;
  utilization: number | null; // %
  temperature: number | null; // °C (package)
  power: number | null; // W (package)
  power_limit_pl1: number | null; // W sustained TDP
  power_limit_pl2: number | null; // W short burst
  frequency: number | null; // MHz current average/effective
  frequency_base: number | null; // MHz
  frequency_max: number | null; // MHz max turbo
  core_count: number | null;
  thread_count: number | null;
  cores: CpuCoreMetrics[];
  timestamp: number | null;
}

export interface RamMetrics {
  used: number | null; // GiB
  total: number | null; // GiB
  available: number | null; // GiB
  utilization: number | null; // %
}

export interface StorageDriveMetrics {
  name: string;
  used_gb: number | null;
  total_gb: number | null;
  temperature: number | null; // °C
  activity: number | null; // %
  read_mb_s: number | null;
  write_mb_s: number | null;
}

export interface StorageMetrics {
  ssd: StorageDriveMetrics | null;
  hdd: StorageDriveMetrics | null;
}

export interface BatteryMetrics {
  percentage: number | null; // %
  health: number | null; // %
  charging: boolean | null;
  voltage: number | null; // V
}

export interface NetworkMetrics {
  upload_speed: number | null; // Mbps
  download_speed: number | null; // Mbps
}

export interface CpuHistoryPoint {
  timestamp: number;
  utilization: number | null;
  temperature: number | null;
  power: number | null;
  frequencyGhz: number | null;
}

export interface DeviceSnapshot {
  deviceId: string;
  status: DeviceStatus;
  gpu: Partial<GpuMetrics> & { timestamp?: number | null } | null;
  cpu: CpuMetrics | null;
  ram: RamMetrics | null;
  storage: StorageMetrics | null;
  battery: BatteryMetrics | null;
  network: NetworkMetrics | null;
  isSimulated: boolean;
  receivedAt: number;
}

export interface DeviceRegistryItem {
  id: string;
  name: string;
  model: string | null;
  os: string | null;
  online: boolean;
  lastUpdated: number | null;
}
