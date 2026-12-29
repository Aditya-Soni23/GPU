import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Copy,
  Database,
  ExternalLink,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { DIAMOND_DB_ROOT, FIREBASE_DATABASE_URL, FIREBASE_PROJECT_ID } from '../config/firebase.ts';

const CHECKLIST_STORAGE_KEY = 'diamond_systems_setup_checklist_v1';

interface SetupStepItem {
  id: string;
  label: string;
}

const SETUP_CHECKLIST: SetupStepItem[] = [
  { id: 'nvidia-smi', label: 'Verified nvidia-smi output on Windows 11' },
  { id: 'lhm', label: 'Installed LibreHardwareMonitor and enabled Remote Web Server (port 8085)' },
  { id: 'fb-auth', label: 'Enabled Firebase Email/Password Auth & created device/dashboard accounts' },
  { id: 'fb-rules', label: 'Merged /diamond_systems/ RTDB security rules without modifying other paths' },
  { id: 'collector', label: 'Configured and launched collector/legion_collector.py on Legion Y540' },
  { id: 'mobile', label: 'Verified live GPU & CPU telemetry on hosted dashboard / mobile device' },
];

const SECURITY_RULES_SNIPPET = `{
  "rules": {
    "diamond_systems": {
      "devices": {
        "$deviceId": {
          ".read": "auth != null",
          ".write": "auth != null && (auth.token.diamond_device == $deviceId || auth.token.email == 'collector@yourdomain.com')"
        }
      }
    }
  }
}`;

const TROUBLESHOOTING_ITEMS = [
  {
    q: 'nvidia-smi is not recognized as a command',
    a: 'Install or repair the official NVIDIA Game Ready / Studio driver for the GTX 1650, then restart Command Prompt. You can also run it directly from "C:\\Windows\\System32\\nvidia-smi.exe".',
  },
  {
    q: 'GPU fan RPM or memory type shows Unavailable',
    a: 'Many laptop GTX 1650 configurations (including Legion Y540 variants) do not expose physical fan RPM or memory type through nvidia-smi. DIAMOND SYSTEMS strictly reports these as Unavailable rather than zero or fabricated values.',
  },
  {
    q: 'CPU package or core temperature is missing',
    a: 'Windows does not expose CPU die temperatures natively. Launch LibreHardwareMonitor as Administrator, verify Intel Core i5-9300HF temperatures appear in the tree, and ensure Options → Remote Web Server → Run is enabled on port 8085.',
  },
  {
    q: 'Firebase shows Permission Denied / Auth Required',
    a: 'Confirm Email/Password Authentication is enabled in Firebase Console, sign in inside the Hardware Bridge drawer using an authorized account, and confirm the /diamond_systems/ rules block was merged into your database rules.',
  },
  {
    q: 'Device appears Offline in the dashboard',
    a: 'Check that start_collector.bat is still running on the Legion Y540, Windows did not enter Sleep mode, and the collector window is not showing repeated authentication or network errors.',
  },
  {
    q: 'Readings stopped updating (Stale Data warning)',
    a: 'If no heartbeat timestamp arrives within 12 seconds, DIAMOND SYSTEMS marks the stream as Stale Data so old values are never presented as live. Inspect your Wi-Fi connection and check if LibreHardwareMonitor or nvidia-smi stalled.',
  },
  {
    q: 'Old readings appear after reopening the phone app',
    a: 'Firebase Realtime Database delivers the most recent snapshot stored under /diamond_systems/devices/legion_y540/. The Last Updated age counter and Stale indicator automatically reflect whether the collector is actively transmitting right now.',
  },
  {
    q: 'Internet connection dropped temporarily',
    a: 'The Python collector automatically retries with exponential backoff (2s up to 30s) and resumes live uploads the moment connectivity returns—no manual restart required.',
  },
];

function CopyCodeBlock({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in some sandboxed contexts
    }
  };

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#090a0c] overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-2">
        <span className="text-[11px] font-medium text-[#9ca3af]">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[11px] text-[#9ca3af] hover:text-white transition-colors cursor-pointer"
        >
          {copied ? (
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
      <pre className="p-3.5 overflow-x-auto font-mono text-xs leading-relaxed text-[#d1d5db]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface InstructionsPageProps {
  onOpenBridge: () => void;
}

export function InstructionsPage({ onOpenBridge }: InstructionsPageProps) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checked));
    } catch {
      // Ignore storage quota errors
    }
  }, [checked]);

  const toggleCheck = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const completedCount = SETUP_CHECKLIST.filter((item) => checked[item.id]).length;
  const progressPct = Math.round((completedCount / SETUP_CHECKLIST.length) * 100);

  const filteredFaq = TROUBLESHOOTING_ITEMS.filter(
    (item) =>
      searchQuery.trim() === '' ||
      item.q.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.a.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="max-w-5xl mx-auto space-y-10 pb-8">
      {/* Header & Interactive Progress Bar */}
      <header className="rounded-2xl border border-white/[0.08] bg-[#111317] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs text-[#76b900] font-medium mb-2">
              Lenovo Legion Y540 Setup Guide
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#f3f4f6]">
              Connect Your Real Hardware to Firebase Cloud
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9ca3af]">
              Follow Sections A through H to stream live GTX 1650 GPU, Intel Core i5-9300HF CPU,
              memory, storage, battery, and network telemetry from your Windows 11 laptop to this
              dashboard—securely scoped under <span className="font-mono text-[#e5e7eb]">/{DIAMOND_DB_ROOT}/</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenBridge}
            className="rounded-lg border border-white/[0.12] bg-[#171a20] px-4 py-2 text-xs font-medium text-[#f3f4f6] hover:border-white/[0.24] transition-colors whitespace-nowrap cursor-pointer"
          >
            Open Hardware Bridge
          </button>
        </div>

        {/* Setup Checklist Progress */}
        <div className="border-t border-white/[0.08] pt-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9ca3af] font-medium">Setup Checklist Progress</span>
            <span className="font-mono tabular-nums text-[#f3f4f6]">
              {completedCount} / {SETUP_CHECKLIST.length} complete ({progressPct}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#76b900] transition-transform duration-300 origin-left"
              style={{ width: '100%', transform: `scaleX(${progressPct / 100})` }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
            {SETUP_CHECKLIST.map((step) => {
              const done = Boolean(checked[step.id]);
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleCheck(step.id)}
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                    done
                      ? 'border-[#76b900]/40 bg-[#76b900]/[0.06] text-[#e5e7eb]'
                      : 'border-white/[0.06] bg-[#0b0d10] text-[#9ca3af] hover:border-white/[0.14]'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 text-[#76b900] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-4 w-4 text-[#6b7280] shrink-0 mt-0.5" />
                  )}
                  <span className="leading-snug">{step.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Section A — Overview & Architecture Diagram */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3f4f6]">
          A. Architecture Overview
        </h2>
        <p className="text-sm text-[#9ca3af] leading-relaxed">
          Standard web browsers cannot execute Windows system commands like{' '}
          <span className="font-mono text-[#d1d5db]">nvidia-smi</span>. A lightweight background
          collector on your Legion Y540 reads real sensor data, authenticates with Firebase, and
          pushes updates to the cloud so desktop and mobile dashboards stay in sync.
        </p>

        <div className="rounded-xl border border-white/[0.08] bg-[#111317] p-5 overflow-x-auto">
          <div className="min-w-[680px] flex items-center justify-between gap-2 text-center">
            {[
              { title: 'Legion Y540', sub: 'GTX 1650 · i5-9300HF' },
              { title: 'Local Collector', sub: 'nvidia-smi + LHM' },
              { title: 'Firebase RTDB', sub: `/${DIAMOND_DB_ROOT}/` },
              { title: 'Hosted Dashboard', sub: 'GitHub Pages / Web' },
              { title: 'Mobile Device', sub: 'Live onValue() sync' },
            ].map((node, idx, arr) => (
              <div key={node.title} className="flex items-center gap-2 flex-1">
                <div className="w-full rounded-lg border border-white/[0.1] bg-[#0b0d10] px-3 py-4">
                  <div className="text-xs font-semibold text-[#f3f4f6]">{node.title}</div>
                  <div className="mt-1 text-[11px] font-mono text-[#76b900]">{node.sub}</div>
                </div>
                {idx < arr.length - 1 && (
                  <span className="text-[#6b7280] font-mono text-sm shrink-0" aria-hidden="true">
                    →
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section B — Requirements */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3f4f6]">B. Requirements</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { name: 'Windows 11', role: 'Host operating system running on your Lenovo Legion Y540.' },
            { name: 'NVIDIA Drivers', role: 'Official GeForce drivers exposing GTX 1650 sensors.' },
            { name: 'nvidia-smi', role: 'NVIDIA CLI bundled with drivers for GPU temp, clock, power, VRAM.' },
            { name: 'LibreHardwareMonitor', role: 'Reads Intel i5-9300HF core/package temps, RAPL power, clocks.' },
            { name: 'Python 3.10+ Collector', role: 'Included legion_collector.py script publishing to Firebase.' },
            { name: 'Firebase Project', role: `Realtime Database already linked (${FIREBASE_PROJECT_ID}).` },
          ].map((req) => (
            <div
              key={req.name}
              className="rounded-xl border border-white/[0.08] bg-[#111317] p-4 space-y-1"
            >
              <div className="text-sm font-medium text-[#f3f4f6]">{req.name}</div>
              <p className="text-xs text-[#9ca3af] leading-relaxed">{req.role}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section C — NVIDIA GPU Setup */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3f4f6]">C. NVIDIA GPU Setup</h2>
        <ol className="space-y-3 text-sm text-[#9ca3af] list-decimal list-inside">
          <li>Press <span className="font-mono text-[#e5e7eb]">Win + R</span>, type <span className="font-mono text-[#e5e7eb]">cmd</span>, and press Enter.</li>
          <li>Run the basic check below to confirm your GTX 1650 driver table appears.</li>
          <li>Run the CSV sensor query to verify exact temperature, utilization, power, and VRAM fields.</li>
        </ol>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <CopyCodeBlock label="1. Verify GPU driver & status" code="nvidia-smi" />
          <CopyCodeBlock
            label="2. Test live CSV telemetry output"
            code="nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,power.draw,memory.used,memory.total,fan.speed,clocks.gr,clocks.mem --format=csv,noheader,nounits"
          />
        </div>
        <p className="text-xs text-[#6b7280] leading-relaxed">
          Note: If a field prints <span className="font-mono">[Not Supported]</span> or{' '}
          <span className="font-mono">N/A</span> (common for <span className="font-mono">fan.speed</span> on laptops),
          the collector maps it safely to <span className="font-mono">null</span> and the dashboard displays Unavailable.
        </p>
      </section>

      {/* Section D — CPU Sensor Setup */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3f4f6]">D. CPU Sensor Setup (LibreHardwareMonitor)</h2>
        <div className="rounded-xl border border-white/[0.08] bg-[#111317] p-5 space-y-3 text-sm text-[#9ca3af]">
          <ol className="space-y-2.5 list-decimal list-inside leading-relaxed">
            <li>Download the latest release of <strong className="text-[#f3f4f6]">LibreHardwareMonitor</strong> (Windows ZIP) from its official GitHub repository.</li>
            <li>Extract to <span className="font-mono text-[#e5e7eb]">C:\Tools\LibreHardwareMonitor</span>.</li>
            <li>Right-click <span className="font-mono text-[#e5e7eb]">LibreHardwareMonitor.exe</span> → <strong className="text-[#f3f4f6]">Run as administrator</strong> (required for Intel MSR thermal sensors).</li>
            <li>Expand <strong className="text-[#f3f4f6]">Intel Core i5-9300HF</strong> in the tree and verify <em>Temperatures</em>, <em>Powers</em>, and <em>Clocks</em> populate live values.</li>
            <li>In the top menu, click <strong className="text-[#f3f4f6]">Options → Remote Web Server → Run</strong> (default port <span className="font-mono text-[#e5e7eb]">8085</span>). The collector reads <span className="font-mono text-[#e5e7eb]">http://127.0.0.1:8085/data.json</span> directly.</li>
          </ol>
        </div>
      </section>

      {/* Section E — Firebase Setup */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3f4f6]">E. Firebase Realtime Database Setup</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#76b900]/25 bg-[#111510] p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-[#a3e635]">
              <Database className="h-4 w-4" />
              Already Configured in App
            </div>
            <ul className="text-xs text-[#c7d1be] space-y-1.5 leading-relaxed">
              <li>• Project ID: <span className="font-mono">{FIREBASE_PROJECT_ID}</span></li>
              <li>• Database URL: <span className="font-mono break-all">{FIREBASE_DATABASE_URL}</span></li>
              <li>• Namespace isolation: strictly <span className="font-mono">/{DIAMOND_DB_ROOT}/</span></li>
              <li>• Singleton <span className="font-mono">onValue()</span> listener with stale detection (12s)</li>
            </ul>
          </div>

          <div className="rounded-xl border border-white/[0.1] bg-[#111317] p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-[#f3f4f6]">
              <ShieldCheck className="h-4 w-4 text-[#f59e0b]" />
              Manual Actions Required
            </div>
            <ul className="text-xs text-[#9ca3af] space-y-1.5 leading-relaxed">
              <li>• In Firebase Console → Authentication → Sign-in method, enable <strong className="text-[#f3f4f6]">Email/Password</strong>.</li>
              <li>• Create a user account for your dashboard and a dedicated account for the Legion collector.</li>
              <li>• Merge (do <strong className="text-[#f3f4f6]">not</strong> replace!) the <span className="font-mono">diamond_systems</span> block below into your existing Realtime Database rules so your other app stays untouched.</li>
            </ul>
          </div>
        </div>

        <CopyCodeBlock
          label="Scoped Security Rules — merge under top-level rules (see database.rules.diamond_systems.json)"
          code={SECURITY_RULES_SNIPPET}
        />
        <p className="text-xs text-[#6b7280]">
          Replace <span className="font-mono">collector@yourdomain.com</span> with your Legion collector
          account email. Never embed a Firebase Admin SDK service-account private key inside the frontend
          or downloadable script.
        </p>
      </section>

      {/* Section F — Connecting the Legion */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3f4f6]">F. Connecting Your Legion Y540</h2>
        <p className="text-sm text-[#9ca3af] leading-relaxed">
          All collector files are already generated inside the project&apos;s{' '}
          <span className="font-mono text-[#e5e7eb]">collector/</span> folder. Copy that folder to your
          Legion Y540 (for example <span className="font-mono text-[#e5e7eb]">C:\DiamondSystems\collector</span>),
          then run:
        </p>

        <div className="space-y-3">
          <CopyCodeBlock
            label="1. Install lightweight collector dependencies (Python 3.10+)"
            code="cd C:\DiamondSystems\collector && pip install -r requirements.txt"
          />
          <CopyCodeBlock
            label="2. Create your local environment file (never commit .env to Git)"
            code="copy .env.example .env"
          />
          <CopyCodeBlock
            label="3. Start collecting and uploading live readings"
            code="start_collector.bat"
          />
        </div>
        <p className="text-xs text-[#9ca3af] leading-relaxed">
          In <span className="font-mono text-[#e5e7eb]">.env</span>, fill in your dedicated collector
          account&apos;s <span className="font-mono">FIREBASE_EMAIL</span> and{' '}
          <span className="font-mono">FIREBASE_PASSWORD</span>. The collector signs in via standard
          Firebase Auth, auto-refreshes its ID token, uploads live telemetry every 1.5 seconds, and
          writes compact historical points every 15 seconds to minimize database writes.
        </p>
      </section>

      {/* Section G — Mobile Access & GitHub Pages */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3f4f6]">G. Mobile Access & GitHub Pages Deployment</h2>
        <div className="rounded-xl border border-white/[0.08] bg-[#111317] p-5 space-y-3 text-sm text-[#9ca3af]">
          <ol className="space-y-2 list-decimal list-inside leading-relaxed">
            <li>Push this repository to GitHub (the workflow <span className="font-mono text-[#e5e7eb]">.github/workflows/deploy-pages.yml</span> is already included).</li>
            <li>In GitHub → <strong className="text-[#f3f4f6]">Settings → Pages</strong>, set Source to <strong className="text-[#f3f4f6]">GitHub Actions</strong>.</li>
            <li>Open the published HTTPS URL on your phone (Android/iOS) and add it to your Home Screen for an app-like experience.</li>
            <li>Tap <strong className="text-[#f3f4f6]">Hardware Bridge</strong>, select <strong className="text-[#f3f4f6]">Firebase Cloud</strong>, and sign in with your dashboard email/password.</li>
            <li>Keep your Legion Y540 powered on with <span className="font-mono text-[#e5e7eb]">start_collector.bat</span> and LibreHardwareMonitor running to see live GPU and CPU telemetry anywhere.</li>
          </ol>
          <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-[#6b7280]">
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Tip: Enable your GitHub Pages domain inside Firebase Authentication → Settings → Authorized domains.</span>
          </div>
        </div>
      </section>

      {/* Section H — Troubleshooting */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#f3f4f6]">H. Troubleshooting</h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#6b7280]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search issues…"
              aria-label="Filter troubleshooting items"
              className="w-full rounded-lg border border-white/[0.1] bg-[#111317] pl-9 pr-3 py-1.5 text-xs text-[#f3f4f6] placeholder:text-[#6b7280] focus:border-[#76b900] focus:outline-none"
            />
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#111317] divide-y divide-white/[0.06]">
          {filteredFaq.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#6b7280]">
              No matching troubleshooting topics found.
            </div>
          ) : (
            filteredFaq.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-[#f3f4f6] hover:bg-white/[0.02] transition-colors cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#6b7280] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#f3f4f6]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm leading-relaxed text-[#9ca3af]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
