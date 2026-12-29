import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GpuMetrics, GpuTelemetryPacket } from '../src/types/gpu.ts';

const execFileAsync = promisify(execFile);

const NVIDIA_SMI_QUERY_FIELDS = [
  'name',
  'temperature.gpu',
  'utilization.gpu',
  'utilization.memory',
  'power.draw',
  'power.limit',
  'memory.used',
  'memory.total',
  'fan.speed',
  'clocks.gr',
  'clocks.mem',
  'clocks.max.gr',
  'clocks.max.mem',
  'driver_version',
  'vbios_version',
  'pcie.link.gen.current',
  'pcie.link.gen.max',
  'pcie.link.width.current',
  'pcie.link.width.max',
  'pstate',
  'uuid',
] as const;

const KNOWN_SPECS: Record<
  string,
  { architecture: string; cuda_cores: number; memory_bus_width: string; thermal_slowdown_temp: number }
> = {
  'GTX 1650': {
    architecture: 'Turing (TU117)',
    cuda_cores: 896,
    memory_bus_width: '128-bit',
    thermal_slowdown_temp: 92,
  },
};

function parseNullableNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    trimmed === 'N/A' ||
    trimmed === '[N/A]' ||
    trimmed === '[Not Supported]' ||
    trimmed === '[Unknown Error]'
  ) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parseNullableString(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    trimmed === 'N/A' ||
    trimmed === '[N/A]' ||
    trimmed === '[Not Supported]' ||
    trimmed === '[Unknown Error]'
  ) {
    return null;
  }
  return trimmed;
}

function createEmptyMetrics(name = 'Unavailable'): GpuMetrics {
  return {
    name,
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
  };
}

let cachedUnavailableUntil = 0;

/**
 * Safely executes nvidia-smi without a shell and normalizes output into GpuTelemetryPacket.
 * Distinguishes unavailable fields (null) strictly from zero values (0).
 */
export async function collectNvidiaSmiMetrics(): Promise<GpuTelemetryPacket> {
  const now = Date.now();
  if (now < cachedUnavailableUntil) {
    return {
      gpu: createEmptyMetrics('No NVIDIA GPU Detected'),
      source: 'unavailable',
      isSimulated: false,
      timestamp: now,
      collectorLatencyMs: null,
      message: 'nvidia-smi is not available on this host. Switch to Simulated Preview or run via the Windows Tauri companion.',
    };
  }

  const start = performance.now();
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      [`--query-gpu=${NVIDIA_SMI_QUERY_FIELDS.join(',')}`, '--format=csv,noheader,nounits'],
      {
        timeout: 2500,
        windowsHide: true,
        maxBuffer: 1024 * 64,
      },
    );

    const elapsedMs = Math.round((performance.now() - start) * 10) / 10;
    const firstLine = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0);

    if (!firstLine) {
      return {
        gpu: createEmptyMetrics('No GPU Output'),
        source: 'unavailable',
        isSimulated: false,
        timestamp: Date.now(),
        collectorLatencyMs: elapsedMs,
        message: 'nvidia-smi returned empty output.',
      };
    }

    const parts = firstLine.split(',').map((s) => s.trim());
    const name = parseNullableString(parts[0]) ?? 'NVIDIA GPU';
    const knownKey = Object.keys(KNOWN_SPECS).find((k) => name.toUpperCase().includes(k));
    const known = knownKey ? KNOWN_SPECS[knownKey] : null;

    // Note: nvidia-smi reports fan.speed in %, not RPM directly on most GTX 1650 laptops/cards.
    // We keep fan_rpm as null unless supplied by NVML/vendor SDK so we never fabricate RPM.
    const gpu: GpuMetrics = {
      name,
      temperature: parseNullableNumber(parts[1]),
      utilization: parseNullableNumber(parts[2]),
      memory_controller_utilization: parseNullableNumber(parts[3]),
      power: parseNullableNumber(parts[4]),
      power_limit: parseNullableNumber(parts[5]),
      memory_used: parseNullableNumber(parts[6]),
      memory_total: parseNullableNumber(parts[7]),
      fan_rpm: null,
      fan_percent: parseNullableNumber(parts[8]),
      core_clock: parseNullableNumber(parts[9]),
      memory_clock: parseNullableNumber(parts[10]),
      core_clock_max: parseNullableNumber(parts[11]),
      memory_clock_max: parseNullableNumber(parts[12]),
      driver_version: parseNullableString(parts[13]),
      vbios_version: parseNullableString(parts[14]),
      architecture: known ? known.architecture : null,
      memory_type: null, // Not exposed by standard nvidia-smi CSV query
      memory_bus_width: known ? known.memory_bus_width : null,
      cuda_cores: known ? known.cuda_cores : null,
      pcie_gen_current: parseNullableNumber(parts[15]),
      pcie_gen_max: parseNullableNumber(parts[16]),
      pcie_width_current: parseNullableNumber(parts[17]),
      pcie_width_max: parseNullableNumber(parts[18]),
      pstate: parseNullableString(parts[19]),
      thermal_slowdown_temp: known ? known.thermal_slowdown_temp : null,
      gpu_uuid: parseNullableString(parts[20]),
    };

    return {
      gpu,
      source: 'nvidia-smi',
      isSimulated: false,
      timestamp: Date.now(),
      collectorLatencyMs: elapsedMs,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      // Cache absence briefly so repeated polls stay zero-overhead
      cachedUnavailableUntil = Date.now() + 15000;
    }
    return {
      gpu: createEmptyMetrics('No NVIDIA GPU Detected'),
      source: 'unavailable',
      isSimulated: false,
      timestamp: Date.now(),
      collectorLatencyMs: null,
      message:
        code === 'ENOENT'
          ? 'nvidia-smi executable not found on this host. Connect via Windows Tauri backend or use Simulated Preview.'
          : 'Unable to query nvidia-smi on this host.',
    };
  }
}
