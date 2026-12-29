import type {
  BackendProbeResult,
  GpuTelemetryPacket,
  SimulationProfile,
} from '../types/gpu.ts';

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriInternals['invoke'] | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __TAURI_INTERNALS__?: TauriInternals };
  if (w.__TAURI_INTERNALS__ && typeof w.__TAURI_INTERNALS__.invoke === 'function') {
    return w.__TAURI_INTERNALS__.invoke;
  }
  return null;
}

export function isTauriEnvironment(): boolean {
  return getTauriInvoke() !== null;
}

/**
 * Realistic stateful GTX 1650 development simulator.
 * Always emits source: 'simulation' and isSimulated: true so UI never presents
 * synthetic readings as live hardware sensor values.
 */
class Gtx1650Simulator {
  private temp = 42;
  private util = 18;
  private memCtrl = 11;
  private power = 14.5;
  private vram = 780;
  private coreClock = 450;
  private memClock = 810;
  private fanPct = 30;
  private step = 0;

  private readonly targets: Record<
    SimulationProfile,
    { util: number; temp: number; power: number; vram: number; core: number; mem: number; fan: number }
  > = {
    idle: { util: 6, temp: 36, power: 9.8, vram: 540, core: 300, mem: 405, fan: 26 },
    balanced: { util: 48, temp: 54, power: 34.2, vram: 1920, core: 1485, mem: 4000, fan: 46 },
    gaming: { util: 84, temp: 67, power: 62.4, vram: 3180, core: 1740, mem: 4000, fan: 68 },
    stress: { util: 98, temp: 76, power: 73.1, vram: 3740, core: 1695, mem: 4000, fan: 86 },
  };

  public sample(profile: SimulationProfile, hideFanRpm: boolean): GpuTelemetryPacket {
    this.step += 1;
    const target = this.targets[profile];
    const wave = Math.sin(this.step * 0.45);
    const wave2 = Math.cos(this.step * 0.27);
    const jitter = (Math.random() - 0.5);

    const nextUtil = clamp(
      lerp(this.util, target.util + wave * 6.5 + jitter * 4, 0.26),
      0,
      100,
    );
    const nextPower = clamp(
      lerp(this.power, target.power + (nextUtil - target.util) * 0.42 + wave2 * 1.4, 0.24),
      6.5,
      75,
    );
    const nextTemp = clamp(
      lerp(this.temp, target.temp + wave2 * 1.6 + (nextPower - target.power) * 0.08, 0.14),
      30,
      89,
    );
    const nextVram = clamp(
      lerp(this.vram, target.vram + wave * 95 + jitter * 35, 0.18),
      256,
      4060,
    );
    const nextCore = clamp(
      lerp(this.coreClock, target.core + wave * 35 + jitter * 22, 0.28),
      300,
      1950,
    );
    const nextMem = clamp(
      lerp(this.memClock, target.mem + (nextUtil > 20 ? 0 : wave * 80), 0.3),
      405,
      4001,
    );
    const nextFanPct = clamp(
      lerp(this.fanPct, target.fan + (nextTemp - target.temp) * 1.2 + wave * 1.8, 0.18),
      22,
      100,
    );
    const nextMemCtrl = clamp(
      lerp(this.memCtrl, nextUtil * 0.54 + wave2 * 4, 0.25),
      0,
      100,
    );

    this.util = nextUtil;
    this.power = nextPower;
    this.temp = nextTemp;
    this.vram = nextVram;
    this.coreClock = nextCore;
    this.memClock = nextMem;
    this.fanPct = nextFanPct;
    this.memCtrl = nextMemCtrl;

    const fanPercentRounded = Math.round(this.fanPct);
    const fanRpm = hideFanRpm ? null : Math.round(900 + (this.fanPct / 100) * 2150);

    return {
      gpu: {
        name: 'NVIDIA GeForce GTX 1650',
        temperature: Math.round(this.temp * 10) / 10,
        utilization: Math.round(this.util),
        memory_controller_utilization: Math.round(this.memCtrl),
        power: Math.round(this.power * 10) / 10,
        power_limit: 75.0,
        memory_used: Math.round(this.vram),
        memory_total: 4096,
        fan_rpm: fanRpm,
        fan_percent: hideFanRpm ? null : fanPercentRounded,
        core_clock: Math.round(this.coreClock),
        memory_clock: Math.round(this.memClock),
        core_clock_max: 1950,
        memory_clock_max: 4001,
        driver_version: '566.36',
        vbios_version: '90.17.1D.00.8A',
        architecture: 'Turing (TU117)',
        memory_type: 'GDDR5',
        memory_bus_width: '128-bit',
        cuda_cores: 896,
        pcie_gen_current: nextUtil > 15 ? 3 : 1,
        pcie_gen_max: 3,
        pcie_width_current: 16,
        pcie_width_max: 16,
        pstate: nextUtil > 60 ? 'P0' : nextUtil > 20 ? 'P2' : 'P8',
        thermal_slowdown_temp: 92,
        gpu_uuid: null,
      },
      source: 'simulation',
      isSimulated: true,
      timestamp: Date.now(),
      collectorLatencyMs: null,
      message: 'Simulated GTX 1650 development stream. Not live hardware sensor data.',
    };
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const simulator = new Gtx1650Simulator();

export function getSimulatedSample(
  profile: SimulationProfile,
  hideFanRpm: boolean,
): GpuTelemetryPacket {
  return simulator.sample(profile, hideFanRpm);
}

/**
 * Generates an initial short session history so live graphs render smoothly
 * immediately when entering Simulated Preview mode.
 */
export function seedSimulatedHistory(
  profile: SimulationProfile,
  hideFanRpm: boolean,
  count = 24,
  intervalMs = 1000,
): GpuTelemetryPacket[] {
  const now = Date.now();
  const packets: GpuTelemetryPacket[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const pkt = simulator.sample(profile, hideFanRpm);
    pkt.timestamp = now - i * intervalMs;
    packets.push(pkt);
  }
  return packets;
}

export async function fetchFromTauri(): Promise<GpuTelemetryPacket | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    const data = await invoke<GpuTelemetryPacket>('get_gpu_metrics');
    return data;
  } catch {
    return null;
  }
}

export async function fetchFromLocalApi(): Promise<GpuTelemetryPacket> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    const res = await fetch('/api/gpu/metrics', {
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const packet = (await res.json()) as GpuTelemetryPacket;
    return packet;
  } catch {
    return {
      gpu: {
        name: 'Backend Unreachable',
        temperature: null,
        utilization: null,
        memory_controller_utilization: null,
        power: null,
        power_limit: null,
        memory_used: null,
        memory_total: null,
        fan_rpm: null,
        fan_percent: null,
        core_clock: null,
        memory_clock: null,
        core_clock_max: null,
        memory_clock_max: null,
        driver_version: null,
        vbios_version: null,
        architecture: null,
        memory_type: null,
        memory_bus_width: null,
        cuda_cores: null,
        pcie_gen_current: null,
        pcie_gen_max: null,
        pcie_width_current: null,
        pcie_width_max: null,
        pstate: null,
        thermal_slowdown_temp: null,
        gpu_uuid: null,
      },
      source: 'unavailable',
      isSimulated: false,
      timestamp: Date.now(),
      collectorLatencyMs: null,
      message: 'Could not reach /api/gpu/metrics on the local collector backend.',
    };
  }
}

export async function probeHardwareBackend(): Promise<BackendProbeResult> {
  if (isTauriEnvironment()) {
    const packet = await fetchFromTauri();
    if (packet && packet.source !== 'unavailable') {
      return {
        available: true,
        source: 'tauri',
        checkedAt: Date.now(),
      };
    }
  }
  const apiPacket = await fetchFromLocalApi();
  return {
    available: apiPacket.source === 'nvidia-smi',
    source: apiPacket.source,
    reason: apiPacket.message,
    checkedAt: Date.now(),
  };
}
