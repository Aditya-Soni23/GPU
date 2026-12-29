import { Laptop } from 'lucide-react';
import type { CloudConnectionState, DeviceRegistryItem, DeviceStatus } from '../types/telemetry.ts';

interface DeviceStatusBarProps {
  devices: DeviceRegistryItem[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  deviceStatus: DeviceStatus | null;
  cloudState: CloudConnectionState | null;
  isSimulated: boolean;
  lastUpdated: number | null;
}

function formatAge(ts: number | null): string {
  if (!ts) return 'Never';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 3) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  return new Date(ts).toLocaleTimeString();
}

export function DeviceStatusBar({
  devices,
  selectedDeviceId,
  onSelectDevice,
  deviceStatus,
  cloudState,
  isSimulated,
  lastUpdated,
}: DeviceStatusBarProps) {
  let stateLabel = 'Simulated Preview';
  let stateClass = 'text-[#f59e0b]';

  if (!isSimulated && cloudState !== null) {
    switch (cloudState) {
      case 'connected':
        stateLabel = 'Connected · Live';
        stateClass = 'text-[#76b900]';
        break;
      case 'connecting':
        stateLabel = 'Connecting…';
        stateClass = 'text-[#9ca3af]';
        break;
      case 'stale':
        stateLabel = 'Stale Data';
        stateClass = 'text-[#f59e0b]';
        break;
      case 'offline':
        stateLabel = 'Device Offline';
        stateClass = 'text-[#ef4444]';
        break;
      case 'permission-denied':
        stateLabel = 'Auth Required';
        stateClass = 'text-[#f59e0b]';
        break;
      case 'disconnected':
      default:
        stateLabel = 'Disconnected';
        stateClass = 'text-[#ef4444]';
        break;
    }
  } else if (!isSimulated) {
    stateLabel = 'Local Collector';
    stateClass = 'text-[#76b900]';
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#111317] px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <Laptop className="h-4 w-4 text-[#9ca3af] shrink-0" aria-hidden="true" />
        <label className="sr-only" htmlFor="ds-device-select">
          Select monitored device
        </label>
        <select
          id="ds-device-select"
          value={selectedDeviceId}
          onChange={(e) => onSelectDevice(e.target.value)}
          className="bg-transparent font-medium text-[#f3f4f6] focus:outline-none cursor-pointer pr-1"
        >
          {devices.map((d) => (
            <option key={d.id} value={d.id} className="bg-[#14171d] text-[#f3f4f6]">
              {d.name}
            </option>
          ))}
        </select>

        <span className="hidden sm:inline text-[#6b7280]" aria-hidden="true">·</span>
        <span className="hidden sm:inline text-[#9ca3af]">
          {deviceStatus?.device_model || 'Lenovo Legion Y540-15IRH'}
        </span>
        <span className="hidden md:inline text-[#6b7280]" aria-hidden="true">·</span>
        <span className="hidden md:inline text-[#6b7280]">
          {deviceStatus?.os || 'Windows 11'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
        <span className={`font-sans font-medium ${stateClass}`}>{stateLabel}</span>
        <span className="text-[#6b7280]" aria-hidden="true">·</span>
        <span className="text-[#9ca3af]">
          Updated {formatAge(lastUpdated)}
        </span>
      </div>
    </div>
  );
}
