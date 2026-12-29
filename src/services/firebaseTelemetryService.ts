import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { onValue, ref, type Unsubscribe } from 'firebase/database';
import {
  DEFAULT_DEVICE_ID,
  getDevicePath,
  getDevicesRootPath,
  getFirebaseAuth,
  getFirebaseDb,
} from '../config/firebase.ts';
import type {
  BatteryMetrics,
  CloudConnectionState,
  CpuCoreMetrics,
  CpuMetrics,
  DeviceRegistryItem,
  DeviceSnapshot,
  DeviceStatus,
  NetworkMetrics,
  RamMetrics,
  StorageDriveMetrics,
} from '../types/telemetry.ts';
import type { GpuMetrics } from '../types/gpu.ts';

/** Readings older than this threshold are flagged stale and never displayed as live. */
export const STALE_THRESHOLD_MS = 12_000;

function asNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asStr(v: unknown): string | null {
  if (typeof v === 'string' && v.trim() !== '') return v.trim();
  return null;
}

function asBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  return null;
}

function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function normalizeTimestamp(raw: unknown): number | null {
  const n = asNum(raw);
  if (n === null) return null;
  // Support both Unix seconds and Unix milliseconds safely
  return n < 10_000_000_000 ? n * 1000 : n;
}

function normalizeCores(raw: unknown): CpuCoreMetrics[] {
  if (Array.isArray(raw)) {
    return raw.map((item, idx) => {
      const o = asObj(item) ?? {};
      return {
        id: asNum(o.id) ?? idx,
        label: asStr(o.label) ?? `Core ${idx}`,
        threads: asStr(o.threads) ?? `T${idx * 2} / T${idx * 2 + 1}`,
        utilization: asNum(o.utilization),
        temperature: asNum(o.temperature),
        frequency: asNum(o.frequency),
      };
    });
  }
  const obj = asObj(raw);
  if (!obj) return [];
  return Object.keys(obj)
    .sort()
    .map((key, idx) => {
      const o = asObj(obj[key]) ?? {};
      return {
        id: asNum(o.id) ?? idx,
        label: asStr(o.label) ?? `Core ${idx}`,
        threads: asStr(o.threads) ?? `T${idx * 2} / T${idx * 2 + 1}`,
        utilization: asNum(o.utilization),
        temperature: asNum(o.temperature),
        frequency: asNum(o.frequency),
      };
    });
}

function normalizeDrive(raw: unknown, fallbackName: string): StorageDriveMetrics | null {
  const o = asObj(raw);
  if (!o) return null;
  return {
    name: asStr(o.name) ?? fallbackName,
    used_gb: asNum(o.used_gb) ?? asNum(o.used),
    total_gb: asNum(o.total_gb) ?? asNum(o.total),
    temperature: asNum(o.temperature),
    activity: asNum(o.activity) ?? asNum(o.utilization),
    read_mb_s: asNum(o.read_mb_s),
    write_mb_s: asNum(o.write_mb_s),
  };
}

export function normalizeDeviceSnapshot(deviceId: string, raw: unknown): DeviceSnapshot | null {
  const root = asObj(raw);
  if (!root) return null;

  const statusRaw = asObj(root.status) ?? {};
  const lastUpdated = normalizeTimestamp(statusRaw.last_updated);

  const status: DeviceStatus = {
    online: asBool(statusRaw.online) ?? false,
    last_updated: lastUpdated,
    device_name: asStr(statusRaw.device_name) ?? deviceId,
    device_model: asStr(statusRaw.device_model) ?? null,
    os: asStr(statusRaw.os) ?? null,
    collector_version: asStr(statusRaw.collector_version) ?? null,
  };

  const gpuRaw = asObj(root.gpu);
  const gpu: (Partial<GpuMetrics> & { timestamp?: number | null }) | null = gpuRaw
    ? {
        name: asStr(gpuRaw.name) ?? 'NVIDIA GeForce GTX 1650',
        temperature: asNum(gpuRaw.temperature),
        utilization: asNum(gpuRaw.utilization),
        memory_controller_utilization: asNum(gpuRaw.memory_controller_utilization),
        power: asNum(gpuRaw.power),
        power_limit: asNum(gpuRaw.power_limit),
        memory_used: asNum(gpuRaw.memory_used),
        memory_total: asNum(gpuRaw.memory_total),
        fan_rpm: asNum(gpuRaw.fan_rpm),
        fan_percent: asNum(gpuRaw.fan_percent),
        core_clock: asNum(gpuRaw.core_clock),
        memory_clock: asNum(gpuRaw.memory_clock),
        core_clock_max: asNum(gpuRaw.core_clock_max),
        memory_clock_max: asNum(gpuRaw.memory_clock_max),
        driver_version: asStr(gpuRaw.driver_version),
        vbios_version: asStr(gpuRaw.vbios_version),
        architecture: asStr(gpuRaw.architecture),
        memory_type: asStr(gpuRaw.memory_type),
        memory_bus_width: asStr(gpuRaw.memory_bus_width),
        cuda_cores: asNum(gpuRaw.cuda_cores),
        pcie_gen_current: asNum(gpuRaw.pcie_gen_current),
        pcie_gen_max: asNum(gpuRaw.pcie_gen_max),
        pcie_width_current: asNum(gpuRaw.pcie_width_current),
        pcie_width_max: asNum(gpuRaw.pcie_width_max),
        pstate: asStr(gpuRaw.pstate),
        thermal_slowdown_temp: asNum(gpuRaw.thermal_slowdown_temp),
        timestamp: normalizeTimestamp(gpuRaw.timestamp) ?? lastUpdated,
      }
    : null;

  const cpuRaw = asObj(root.cpu);
  const cpu: CpuMetrics | null = cpuRaw
    ? {
        name: asStr(cpuRaw.name) ?? 'Intel Core i5-9300HF',
        architecture: asStr(cpuRaw.architecture) ?? 'Coffee Lake-H',
        utilization: asNum(cpuRaw.utilization),
        temperature: asNum(cpuRaw.temperature),
        power: asNum(cpuRaw.power),
        power_limit_pl1: asNum(cpuRaw.power_limit_pl1) ?? 45,
        power_limit_pl2: asNum(cpuRaw.power_limit_pl2) ?? 78,
        frequency: asNum(cpuRaw.frequency),
        frequency_base: asNum(cpuRaw.frequency_base) ?? 2400,
        frequency_max: asNum(cpuRaw.frequency_max) ?? 4100,
        core_count: asNum(cpuRaw.core_count) ?? 4,
        thread_count: asNum(cpuRaw.thread_count) ?? 8,
        cores: normalizeCores(cpuRaw.cores),
        timestamp: normalizeTimestamp(cpuRaw.timestamp) ?? lastUpdated,
      }
    : null;

  const ramRaw = asObj(root.ram);
  const ram: RamMetrics | null = ramRaw
    ? {
        used: asNum(ramRaw.used),
        total: asNum(ramRaw.total),
        available: asNum(ramRaw.available),
        utilization: asNum(ramRaw.utilization),
      }
    : null;

  const storageRaw = asObj(root.storage);
  const storage = storageRaw
    ? {
        ssd: normalizeDrive(storageRaw.ssd, 'NVMe SSD'),
        hdd: normalizeDrive(storageRaw.hdd, 'SATA HDD'),
      }
    : null;

  const batteryRaw = asObj(root.battery);
  const battery: BatteryMetrics | null = batteryRaw
    ? {
        percentage: asNum(batteryRaw.percentage),
        health: asNum(batteryRaw.health),
        charging: asBool(batteryRaw.charging),
        voltage: asNum(batteryRaw.voltage),
      }
    : null;

  const networkRaw = asObj(root.network);
  const network: NetworkMetrics | null = networkRaw
    ? {
        upload_speed: asNum(networkRaw.upload_speed),
        download_speed: asNum(networkRaw.download_speed),
      }
    : null;

  return {
    deviceId,
    status,
    gpu,
    cpu,
    ram,
    storage,
    battery,
    network,
    isSimulated: false,
    receivedAt: Date.now(),
  };
}

export function deriveConnectionState(
  rawState: 'connecting' | 'connected' | 'disconnected' | 'permission-denied',
  snapshot: DeviceSnapshot | null,
  now = Date.now(),
): CloudConnectionState {
  if (rawState === 'permission-denied') return 'permission-denied';
  if (rawState === 'connecting') return 'connecting';
  if (rawState === 'disconnected') return 'disconnected';
  if (!snapshot) return 'offline';
  if (!snapshot.status.online) return 'offline';
  const lastTs = snapshot.status.last_updated;
  if (lastTs === null || now - lastTs > STALE_THRESHOLD_MS) {
    return 'stale';
  }
  return 'connected';
}

export interface DeviceSubscriptionCallbacks {
  onSnapshot: (snapshot: DeviceSnapshot | null) => void;
  onStateChange: (state: 'connecting' | 'connected' | 'disconnected' | 'permission-denied', error?: string) => void;
}

// Active subscription guard so duplicate RTDB listeners are never stacked
let activeUnsub: Unsubscribe | null = null;
let activeDeviceKey: string | null = null;

export function subscribeToDevice(
  deviceId: string,
  callbacks: DeviceSubscriptionCallbacks,
): () => void {
  const safeId = deviceId || DEFAULT_DEVICE_ID;

  // Clean up any previous listener before attaching a new one
  if (activeUnsub) {
    activeUnsub();
    activeUnsub = null;
    activeDeviceKey = null;
  }

  callbacks.onStateChange('connecting');
  const db = getFirebaseDb();
  const deviceRef = ref(db, getDevicePath(safeId));
  activeDeviceKey = safeId;

  const unsubscribe = onValue(
    deviceRef,
    (snap) => {
      if (!snap.exists()) {
        callbacks.onSnapshot(null);
        callbacks.onStateChange('connected');
        return;
      }
      const normalized = normalizeDeviceSnapshot(safeId, snap.val());
      callbacks.onSnapshot(normalized);
      callbacks.onStateChange('connected');
    },
    (error) => {
      const msg = error?.message || 'Unable to read Firebase Realtime Database.';
      const isPerm =
        msg.toLowerCase().includes('permission') ||
        (error as { code?: string })?.code === 'PERMISSION_DENIED';
      callbacks.onStateChange(isPerm ? 'permission-denied' : 'disconnected', msg);
    },
  );

  activeUnsub = unsubscribe;

  return () => {
    if (activeUnsub === unsubscribe && activeDeviceKey === safeId) {
      unsubscribe();
      activeUnsub = null;
      activeDeviceKey = null;
    }
  };
}

export function subscribeToDeviceList(
  onList: (devices: DeviceRegistryItem[]) => void,
): () => void {
  const db = getFirebaseDb();
  const devicesRef = ref(db, getDevicesRootPath());
  return onValue(
    devicesRef,
    (snap) => {
      if (!snap.exists()) {
        onList([
          {
            id: DEFAULT_DEVICE_ID,
            name: 'Lenovo Legion Y540',
            model: 'Legion Y540-15IRH',
            os: 'Windows 11',
            online: false,
            lastUpdated: null,
          },
        ]);
        return;
      }
      const val = asObj(snap.val()) ?? {};
      const items: DeviceRegistryItem[] = Object.keys(val).map((id) => {
        const d = asObj(val[id]) ?? {};
        const st = asObj(d.status) ?? {};
        return {
          id,
          name: asStr(st.device_name) ?? id,
          model: asStr(st.device_model),
          os: asStr(st.os),
          online: asBool(st.online) ?? false,
          lastUpdated: normalizeTimestamp(st.last_updated),
        };
      });
      onList(items);
    },
    () => {
      // Silently preserve default registry list if user lacks list permission
    },
  );
}

export function subscribeToAuth(cb: (user: User | null) => void): () => void {
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, cb);
}

export async function signInDashboardUser(email: string, password: string): Promise<User> {
  const auth = getFirebaseAuth();
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signOutDashboardUser(): Promise<void> {
  const auth = getFirebaseAuth();
  await signOut(auth);
}
