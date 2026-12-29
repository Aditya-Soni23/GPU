import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, LogOut, RefreshCw, Shield, X } from 'lucide-react';
import type {
  ActiveDataSource,
  BackendProbeResult,
  DataSourceMode,
  SimulationProfile,
} from '../types/gpu.ts';
import type { CloudConnectionState } from '../types/telemetry.ts';
import { DIAMOND_DB_ROOT, FIREBASE_PROJECT_ID } from '../config/firebase.ts';
import {
  signInDashboardUser,
  signOutDashboardUser,
} from '../services/firebaseTelemetryService.ts';

interface HardwareBridgeDrawerProps {
  open: boolean;
  onClose: () => void;
  sourceMode: DataSourceMode;
  onChangeSourceMode: (mode: DataSourceMode) => void;
  activeSource: ActiveDataSource;
  selectedDeviceId: string;
  cloudState: CloudConnectionState | null;
  cloudError: string | null;
  firebaseUser: User | null;
  simProfile: SimulationProfile;
  onChangeSimProfile: (profile: SimulationProfile) => void;
  hideSimFanRpm: boolean;
  onToggleHideSimFanRpm: () => void;
  lastProbe: BackendProbeResult | null;
  probing: boolean;
  onProbe: () => void;
  collectorLatencyMs: number | null;
}

const NVIDIA_SMI_CMD =
  'nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,power.draw,memory.used,memory.total,fan.speed,clocks.gr,clocks.mem,driver_version --format=csv,noheader,nounits';

export function HardwareBridgeDrawer({
  open,
  onClose,
  sourceMode,
  onChangeSourceMode,
  activeSource,
  selectedDeviceId,
  cloudState,
  cloudError,
  firebaseUser,
  simProfile,
  onChangeSimProfile,
  hideSimFanRpm,
  onToggleHideSimFanRpm,
  lastProbe,
  probing,
  onProbe,
  collectorLatencyMs,
}: HardwareBridgeDrawerProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(NVIDIA_SMI_CMD);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard blocked in sandboxed iframe
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    setAuthBusy(true);
    try {
      await signInDashboardUser(email, password);
      setPassword('');
    } catch (err) {
      const msg = (err as { message?: string })?.message || 'Sign-in failed.';
      setAuthErr(msg.replace('Firebase: ', ''));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthErr(null);
    setAuthBusy(true);
    try {
      await signOutDashboardUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const activeSourceLabel =
    activeSource === 'firebase'
      ? `Firebase Cloud (${cloudState ?? 'connecting'})`
      : activeSource === 'tauri'
        ? 'Tauri Desktop Bridge (Live)'
        : activeSource === 'nvidia-smi'
          ? 'Local Server nvidia-smi (Live)'
          : activeSource === 'simulation'
            ? 'Simulated Development Stream'
            : 'No Hardware Source Connected';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bridge-drawer-title"
    >
      <div
        className="absolute inset-0 bg-black/65"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative w-full max-w-md h-full overflow-y-auto border-l border-white/[0.1] bg-[#0e1014] px-6 py-6 flex flex-col gap-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h2 id="bridge-drawer-title" className="text-lg font-semibold text-[#f3f4f6]">
              Hardware Bridge
            </h2>
            <p className="mt-1 text-xs text-[#9ca3af]">
              Configure Firebase Cloud, local collectors, and development preview.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hardware bridge drawer"
            className="rounded-lg p-1.5 text-[#9ca3af] hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Stream Status */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-[#9ca3af]">Active Stream</h3>
            <button
              type="button"
              onClick={onProbe}
              disabled={probing}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#76b900] hover:text-[#8de000] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              {probing ? 'Probing…' : 'Probe Local'}
            </button>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#14171d] p-4 space-y-2">
            <div className="text-sm font-medium text-[#f3f4f6]">{activeSourceLabel}</div>
            <div className="text-xs text-[#9ca3af] leading-relaxed">
              {activeSource === 'firebase'
                ? cloudError ||
                  `Listening to /${DIAMOND_DB_ROOT}/devices/${selectedDeviceId} in project ${FIREBASE_PROJECT_ID}.`
                : activeSource === 'simulation'
                  ? 'Running synthetic GTX 1650 & i5-9300HF curves for preview testing. Readings are explicitly marked simulated.'
                  : lastProbe?.reason ||
                    (collectorLatencyMs !== null
                      ? `Collector response time: ${collectorLatencyMs} ms`
                      : 'Ready to query local nvidia-smi or subscribe to Firebase Realtime Database.')}
            </div>
          </div>
        </section>

        {/* Source Mode Selection */}
        <section className="space-y-3">
          <h3 className="text-xs font-medium text-[#9ca3af]">Telemetry Source</h3>
          <div className="grid grid-cols-1 gap-2">
            {(
              [
                {
                  id: 'firebase',
                  title: 'Firebase Realtime Cloud',
                  desc: `Live onValue() stream from /${DIAMOND_DB_ROOT}/devices/${selectedDeviceId}. Never substitutes fake readings.`,
                },
                {
                  id: 'auto',
                  title: 'Auto Detect',
                  desc: 'Tries Tauri bridge, then local /api/gpu/metrics, falling back to clearly labeled Simulated Preview.',
                },
                {
                  id: 'live',
                  title: 'Local nvidia-smi Only',
                  desc: 'Connects strictly to local Windows Tauri or Express collector. Shows Unavailable if unreachable.',
                },
                {
                  id: 'simulation',
                  title: 'Simulated Preview',
                  desc: 'Synthetic GTX 1650 & Core i5-9300HF stream for UI preview and threshold testing.',
                },
              ] as { id: DataSourceMode; title: string; desc: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeSourceMode(opt.id)}
                className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                  sourceMode === opt.id
                    ? 'border-[#76b900]/70 bg-[#76b900]/[0.07]'
                    : 'border-white/[0.08] bg-[#111317] hover:border-white/[0.16]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[#f3f4f6]">{opt.title}</span>
                  {sourceMode === opt.id && (
                    <span className="text-[11px] font-medium text-[#76b900]">Selected</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#9ca3af] leading-relaxed">{opt.desc}</p>
              </button>
            ))}
          </div>
        </section>

        {/* Firebase Authentication */}
        <section className="space-y-3 border-t border-white/[0.08] pt-6">
          <div className="flex items-center gap-2 text-xs font-medium text-[#9ca3af]">
            <Shield className="h-3.5 w-3.5 text-[#76b900]" />
            <span>Firebase Authentication</span>
          </div>

          {firebaseUser ? (
            <div className="rounded-lg border border-white/[0.08] bg-[#14171d] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[#76b900] font-medium">Signed In</div>
                <div className="text-sm text-[#f3f4f6] truncate">{firebaseUser.email}</div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-[#d1d5db] hover:bg-white/[0.08] cursor-pointer shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <form onSubmit={handleSignIn} className="space-y-2.5">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Dashboard email"
                autoComplete="email"
                className="w-full rounded-lg border border-white/[0.1] bg-[#111317] px-3 py-2 text-xs text-[#f3f4f6] placeholder:text-[#6b7280] focus:border-[#76b900] focus:outline-none"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="w-full rounded-lg border border-white/[0.1] bg-[#111317] px-3 py-2 text-xs text-[#f3f4f6] placeholder:text-[#6b7280] focus:border-[#76b900] focus:outline-none"
              />
              {authErr && (
                <p className="text-xs text-[#ef4444] leading-snug">{authErr}</p>
              )}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-lg bg-[#76b900] py-2 text-xs font-medium text-[#090a0c] hover:bg-[#82c900] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {authBusy ? 'Signing in…' : 'Sign In for Cloud Access'}
              </button>
            </form>
          )}
        </section>

        {/* Simulation Controls */}
        <section className="space-y-3 border-t border-white/[0.08] pt-6">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-medium text-[#9ca3af]">Simulation Workload</h3>
            <span className="text-[11px] text-[#6b7280]">Dev mode only</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-[#14171d] p-1 border border-white/[0.06]">
            {(['idle', 'balanced', 'gaming', 'stress'] as SimulationProfile[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onChangeSimProfile(p)}
                className={`rounded-md py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  simProfile === p
                    ? 'bg-white/[0.14] text-white'
                    : 'text-[#9ca3af] hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <label className="flex items-start justify-between gap-4 pt-2 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#f3f4f6]">
                Simulate unavailable fan RPM
              </div>
              <p className="mt-0.5 text-xs text-[#6b7280] leading-relaxed">
                Sets <span className="font-mono">fan_rpm</span> to <span className="font-mono">null</span> so you can verify decorative spin fallback vs real sensor RPM.
              </p>
            </div>
            <input
              type="checkbox"
              checked={hideSimFanRpm}
              onChange={onToggleHideSimFanRpm}
              className="mt-1 h-4 w-4 accent-[#76b900] cursor-pointer shrink-0"
            />
          </label>
        </section>

        {/* PowerShell Test Query */}
        <section className="space-y-3 border-t border-white/[0.08] pt-6">
          <h3 className="text-xs font-medium text-[#9ca3af]">Quick GPU Check</h3>
          <div className="rounded-lg border border-white/[0.08] bg-[#090a0c] p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-medium text-[#6b7280]">
                Run on Windows 11
              </span>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="inline-flex items-center gap-1 text-[11px] text-[#9ca3af] hover:text-white transition-colors cursor-pointer"
              >
                {copiedCmd ? (
                  <>
                    <Check className="h-3 w-3 text-[#76b900]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <code className="block break-all font-mono text-[11px] leading-relaxed text-[#d1d5db]">
              {NVIDIA_SMI_CMD}
            </code>
          </div>
        </section>
      </aside>
    </div>
  );
}
