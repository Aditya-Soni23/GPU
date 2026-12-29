import type { SimulationProfile } from '../types/gpu.ts';
import type {
  BatteryMetrics,
  CpuCoreMetrics,
  CpuHistoryPoint,
  CpuMetrics,
  NetworkMetrics,
  RamMetrics,
  StorageMetrics,
} from '../types/telemetry.ts';

export interface SimulatedSystemSample {
  cpu: CpuMetrics;
  ram: RamMetrics;
  storage: StorageMetrics;
  battery: BatteryMetrics;
  network: NetworkMetrics;
  timestamp: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Realistic development simulator for Intel Core i5-9300HF (4C/8T) and Legion Y540
 * platform telemetry. Always tagged as simulated in the UI and never mixed with
 * live Firebase or local hardware sensor readings.
 */
class LegionSystemSimulator {
  private util = 24;
  private temp = 52;
  private power = 16.4;
  private freq = 3150;
  private ramUsed = 4.65;
  private coreUtils = [28, 22, 26, 20];
  private step = 0;

  private readonly targets: Record<
    SimulationProfile,
    { util: number; temp: number; power: number; freq: number; ram: number }
  > = {
    idle: { util: 9, temp: 44, power: 8.2, freq: 1850, ram: 3.85 },
    balanced: { util: 34, temp: 59, power: 22.8, freq: 3450, ram: 5.15 },
    gaming: { util: 68, temp: 76, power: 38.6, freq: 3980, ram: 6.42 },
    stress: { util: 96, temp: 88, power: 44.8, freq: 3860, ram: 7.08 },
  };

  public sample(profile: SimulationProfile): SimulatedSystemSample {
    this.step += 1;
    const t = this.targets[profile];
    const wave = Math.sin(this.step * 0.48);
    const wave2 = Math.cos(this.step * 0.31);

    this.util = clamp(
      lerp(this.util, t.util + wave * 7.5 + (Math.random() - 0.5) * 5, 0.28),
      2,
      100,
    );
    this.power = clamp(
      lerp(this.power, t.power + (this.util - t.util) * 0.28 + wave2 * 1.6, 0.24),
      5.2,
      58,
    );
    this.temp = clamp(
      lerp(this.temp, t.temp + wave2 * 2.1 + (this.power - t.power) * 0.14, 0.16),
      38,
      96,
    );
    this.freq = clamp(
      lerp(this.freq, t.freq + wave * 180 + (Math.random() - 0.5) * 110, 0.25),
      800,
      4100,
    );
    this.ramUsed = clamp(
      lerp(this.ramUsed, t.ram + wave * 0.18, 0.15),
      2.6,
      7.7,
    );

    const cores: CpuCoreMetrics[] = this.coreUtils.map((prev, idx) => {
      const bias = [1.08, 0.96, 1.03, 0.92][idx];
      const phase = Math.sin(this.step * 0.52 + idx * 1.3);
      const cUtil = clamp(lerp(prev, this.util * bias + phase * 9, 0.32), 1, 100);
      this.coreUtils[idx] = cUtil;
      const cTemp = clamp(this.temp + (cUtil - this.util) * 0.11 + (idx === 0 ? 1.4 : -0.4), 36, 98);
      const cFreq = clamp(this.freq + (idx % 2 === 0 ? 60 : -45) + phase * 70, 800, 4100);
      return {
        id: idx,
        label: `Core ${idx}`,
        threads: `T${idx * 2} / T${idx * 2 + 1}`,
        utilization: Math.round(cUtil),
        temperature: Math.round(cTemp * 10) / 10,
        frequency: Math.round(cFreq),
      };
    });

    const ramTotal = 8.0;
    const ramUsedRounded = Math.round(this.ramUsed * 100) / 100;

    return {
      cpu: {
        name: 'Intel Core i5-9300HF',
        architecture: 'Coffee Lake-H (14nm)',
        utilization: Math.round(this.util),
        temperature: Math.round(this.temp * 10) / 10,
        power: Math.round(this.power * 10) / 10,
        power_limit_pl1: 45,
        power_limit_pl2: 78,
        frequency: Math.round(this.freq),
        frequency_base: 2400,
        frequency_max: 4100,
        core_count: 4,
        thread_count: 8,
        cores,
        timestamp: Date.now(),
      },
      ram: {
        used: ramUsedRounded,
        total: ramTotal,
        available: Math.round((ramTotal - ramUsedRounded) * 100) / 100,
        utilization: Math.round((ramUsedRounded / ramTotal) * 100),
      },
      storage: {
        ssd: {
          name: 'NVMe SSD (C:)',
          used_gb: 184.2,
          total_gb: 238.5,
          temperature: Math.round((39 + (this.util / 100) * 6 + wave2 * 0.8) * 10) / 10,
          activity: Math.round(clamp(4 + (this.util / 100) * 28 + Math.abs(wave) * 12, 0, 100)),
          read_mb_s: Math.round(clamp(2.4 + Math.abs(wave) * 42, 0, 900) * 10) / 10,
          write_mb_s: Math.round(clamp(0.8 + Math.abs(wave2) * 18, 0, 500) * 10) / 10,
        },
        hdd: {
          name: 'SATA HDD (D:)',
          used_gb: 412.6,
          total_gb: 931.5,
          temperature: Math.round((34 + (wave * 0.6)) * 10) / 10,
          activity: Math.round(clamp(1 + Math.abs(wave2) * 7, 0, 100)),
          read_mb_s: Math.round(clamp(Math.abs(wave2) * 6, 0, 160) * 10) / 10,
          write_mb_s: Math.round(clamp(Math.abs(wave) * 2, 0, 120) * 10) / 10,
        },
      },
      battery: {
        percentage: 86,
        health: 82,
        charging: profile === 'gaming' || profile === 'stress',
        voltage: 11.74,
      },
      network: {
        upload_speed: Math.round(clamp(1.2 + Math.abs(wave) * 6.4, 0.1, 100) * 10) / 10,
        download_speed: Math.round(clamp(8.5 + Math.abs(wave2) * 34.0, 0.2, 500) * 10) / 10,
      },
      timestamp: Date.now(),
    };
  }
}

const cpuSimulator = new LegionSystemSimulator();

export function getSimulatedSystemSample(profile: SimulationProfile): SimulatedSystemSample {
  return cpuSimulator.sample(profile);
}

export function seedSimulatedCpuHistory(
  profile: SimulationProfile,
  count = 28,
  intervalMs = 1000,
): { latest: SimulatedSystemSample; history: CpuHistoryPoint[] } {
  const now = Date.now();
  const history: CpuHistoryPoint[] = [];
  let latest = cpuSimulator.sample(profile);

  for (let i = count - 1; i >= 0; i--) {
    latest = cpuSimulator.sample(profile);
    const ts = now - i * intervalMs;
    latest.timestamp = ts;
    history.push({
      timestamp: ts,
      utilization: latest.cpu.utilization,
      temperature: latest.cpu.temperature,
      power: latest.cpu.power,
      frequencyGhz:
        latest.cpu.frequency !== null
          ? Math.round((latest.cpu.frequency / 1000) * 100) / 100
          : null,
    });
  }

  return { latest, history };
}
