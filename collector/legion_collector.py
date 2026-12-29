"""
DIAMOND SYSTEMS — Windows 11 Hardware Collector for Lenovo Legion Y540
Reads REAL sensor values from:
  - nvidia-smi (NVIDIA GeForce GTX 1650)
  - LibreHardwareMonitor Remote Web Server JSON (Intel Core i5-9300HF)
  - psutil (RAM, Storage, Battery, Network)

Security:
  - Uses Firebase Auth Email/Password REST API (no Admin SDK service-account key).
  - Writes ONLY under /diamond_systems/devices/<DEVICE_ID>/ so unrelated Firebase
    database paths are never modified or deleted.
  - Never logs passwords, API keys, or authentication tokens.
  - Strictly emits null for unavailable sensors rather than fabricating readings.
"""

import atexit
import os
import platform
import re
import signal
import subprocess
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

import psutil
import requests
from dotenv import load_dotenv

load_dotenv()

FIREBASE_API_KEY = os.getenv("FIREBASE_API_KEY", "").strip()
FIREBASE_DATABASE_URL = os.getenv(
    "FIREBASE_DATABASE_URL",
    "https://urban-growth-538ae-default-rtdb.firebaseio.com",
).rstrip("/")
FIREBASE_EMAIL = os.getenv("FIREBASE_EMAIL", "").strip()
FIREBASE_PASSWORD = os.getenv("FIREBASE_PASSWORD", "").strip()

DEVICE_ID = re.sub(r"[^a-zA-Z0-9_-]", "", os.getenv("DEVICE_ID", "legion_y540")) or "legion_y540"
DEVICE_NAME = os.getenv("DEVICE_NAME", "Lenovo Legion Y540").strip()
DEVICE_MODEL = os.getenv("DEVICE_MODEL", "Legion Y540-15IRH").strip()
LHM_URL = os.getenv("LHM_JSON_URL", "http://127.0.0.1:8085/data.json").strip()

SAMPLE_INTERVAL_SEC = max(1.0, float(os.getenv("SAMPLE_INTERVAL_SEC", "1.5")))
HISTORY_INTERVAL_SEC = max(10.0, float(os.getenv("HISTORY_INTERVAL_SEC", "15")))
MAX_HISTORY_POINTS = 180

MOCK_MODE = os.getenv("DEV_MOCK_MODE", "false").lower() == "true"

_CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0
_running = True


class FirebaseAuthClient:
    """Manages short-lived Firebase ID tokens via standard Email/Password Auth."""

    def __init__(self, api_key: str, email: str, password: str) -> None:
        self.api_key = api_key
        self.email = email
        self.password = password
        self.id_token: Optional[str] = None
        self.refresh_token: Optional[str] = None
        self.expires_at: float = 0.0

    def _validate(self) -> None:
        if not self.api_key or not self.email or not self.password:
            raise RuntimeError(
                "Missing FIREBASE_API_KEY, FIREBASE_EMAIL, or FIREBASE_PASSWORD in .env"
            )

    def sign_in(self) -> None:
        self._validate()
        url = f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={self.api_key}"
        resp = requests.post(
            url,
            json={
                "email": self.email,
                "password": self.password,
                "returnSecureToken": True,
            },
            timeout=10,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Firebase sign-in failed (HTTP {resp.status_code}). Check .env credentials.")
        data = resp.json()
        self.id_token = data["idToken"]
        self.refresh_token = data["refreshToken"]
        self.expires_at = time.time() + int(data.get("expiresIn", 3600)) - 120

    def _refresh(self) -> None:
        if not self.refresh_token:
            self.sign_in()
            return
        url = f"https://securetoken.googleapis.com/v1/token?key={self.api_key}"
        resp = requests.post(
            url,
            data={"grant_type": "refresh_token", "refresh_token": self.refresh_token},
            timeout=10,
        )
        if resp.status_code != 200:
            self.sign_in()
            return
        data = resp.json()
        self.id_token = data["id_token"]
        self.refresh_token = data["refresh_token"]
        self.expires_at = time.time() + int(data.get("expires_in", 3600)) - 120

    def get_token(self) -> str:
        if not self.id_token:
            self.sign_in()
        elif time.time() >= self.expires_at:
            self._refresh()
        return self.id_token or ""


def _parse_float(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or "N/A" in s or "Not Supported" in s or "Unknown" in s:
        return None
    match = re.search(r"-?\d+(?:\.\d+)?", s)
    if not match:
        return None
    try:
        return float(match.group(0))
    except ValueError:
        return None


def _parse_str(raw: Any) -> Optional[str]:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or "N/A" in s or "Not Supported" in s:
        return None
    return s


def read_nvidia_gpu(now_ms: int) -> Dict[str, Any]:
    fields = [
        "name",
        "temperature.gpu",
        "utilization.gpu",
        "utilization.memory",
        "power.draw",
        "power.limit",
        "memory.used",
        "memory.total",
        "fan.speed",
        "clocks.gr",
        "clocks.mem",
        "clocks.max.gr",
        "clocks.max.mem",
        "driver_version",
        "vbios_version",
        "pcie.link.gen.current",
        "pcie.link.gen.max",
        "pcie.link.width.current",
        "pcie.link.width.max",
        "pstate",
    ]
    base: Dict[str, Any] = {
        "name": "Unavailable",
        "temperature": None,
        "utilization": None,
        "memory_controller_utilization": None,
        "power": None,
        "power_limit": None,
        "memory_used": None,
        "memory_total": None,
        "fan_rpm": None,  # NVML RPM rarely exposed on laptop GTX 1650 via nvidia-smi
        "fan_percent": None,
        "core_clock": None,
        "memory_clock": None,
        "core_clock_max": None,
        "memory_clock_max": None,
        "driver_version": None,
        "vbios_version": None,
        "architecture": "Turing (TU117)",
        "memory_type": None,
        "memory_bus_width": "128-bit",
        "cuda_cores": 896,
        "pcie_gen_current": None,
        "pcie_gen_max": None,
        "pcie_width_current": None,
        "pcie_width_max": None,
        "pstate": None,
        "thermal_slowdown_temp": 92,
        "timestamp": now_ms,
    }
    try:
        proc = subprocess.run(
            [
                "nvidia-smi",
                f"--query-gpu={','.join(fields)}",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=2.5,
            creationflags=_CREATE_NO_WINDOW,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return base
        line = proc.stdout.strip().splitlines()[0]
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 13:
            return base
        base.update(
            {
                "name": _parse_str(parts[0]) or "NVIDIA GeForce GTX 1650",
                "temperature": _parse_float(parts[1]),
                "utilization": _parse_float(parts[2]),
                "memory_controller_utilization": _parse_float(parts[3]),
                "power": _parse_float(parts[4]),
                "power_limit": _parse_float(parts[5]),
                "memory_used": _parse_float(parts[6]),
                "memory_total": _parse_float(parts[7]),
                "fan_percent": _parse_float(parts[8]),
                "core_clock": _parse_float(parts[9]),
                "memory_clock": _parse_float(parts[10]),
                "core_clock_max": _parse_float(parts[11]),
                "memory_clock_max": _parse_float(parts[12]),
                "driver_version": _parse_str(parts[13]) if len(parts) > 13 else None,
                "vbios_version": _parse_str(parts[14]) if len(parts) > 14 else None,
                "pcie_gen_current": _parse_float(parts[15]) if len(parts) > 15 else None,
                "pcie_gen_max": _parse_float(parts[16]) if len(parts) > 16 else None,
                "pcie_width_current": _parse_float(parts[17]) if len(parts) > 17 else None,
                "pcie_width_max": _parse_float(parts[18]) if len(parts) > 18 else None,
                "pstate": _parse_str(parts[19]) if len(parts) > 19 else None,
            }
        )
    except Exception:
        pass
    return base


def _walk_lhm_nodes(node: Dict[str, Any], path: List[str], out: List[Tuple[List[str], Dict[str, Any]]]) -> None:
    label = str(node.get("Text", ""))
    current_path = path + [label]
    if "Value" in node and node.get("Value") not in (None, ""):
        out.append((current_path, node))
    for child in node.get("Children", []) or []:
        _walk_lhm_nodes(child, current_path, out)


def read_lhm_sensors() -> Dict[str, Any]:
    """Reads CPU temps/power/clocks + storage temps from LibreHardwareMonitor JSON."""
    result: Dict[str, Any] = {
        "cpu_temp": None,
        "cpu_power": None,
        "core_temps": {},
        "core_clocks": {},
        "ssd_temp": None,
        "hdd_temp": None,
    }
    try:
        resp = requests.get(LHM_URL, timeout=1.5)
        if resp.status_code != 200:
            return result
        tree = resp.json()
        leaves: List[Tuple[List[str], Dict[str, Any]]] = []
        _walk_lhm_nodes(tree, [], leaves)

        for path, leaf in leaves:
            joined = " / ".join(path).lower()
            name = str(leaf.get("Text", "")).strip()
            val = _parse_float(leaf.get("Value"))
            if val is None:
                continue

            if "intel" in joined or "core i5" in joined or "cpu" in joined:
                if "temperatures" in joined:
                    if "package" in name.lower():
                        result["cpu_temp"] = round(val, 1)
                    else:
                        m = re.search(r"core\s*#\s*(\d+)", name.lower())
                        if m:
                            idx = int(m.group(1)) - 1
                            result["core_temps"][idx] = round(val, 1)
                elif "powers" in joined and "package" in name.lower():
                    result["cpu_power"] = round(val, 1)
                elif "clocks" in joined:
                    m = re.search(r"core\s*#\s*(\d+)", name.lower())
                    if m:
                        idx = int(m.group(1)) - 1
                        result["core_clocks"][idx] = round(val)
            elif "nvme" in joined or "ssd" in joined:
                if "temperature" in name.lower():
                    result["ssd_temp"] = round(val, 1)
            elif "hdd" in joined or "st1000" in joined or "wdc" in joined:
                if "temperature" in name.lower():
                    result["hdd_temp"] = round(val, 1)
    except Exception:
        pass
    return result


class NetworkRateTracker:
    def __init__(self) -> None:
        self.prev_io = psutil.net_io_counters()
        self.prev_ts = time.time()

    def sample_mbps(self) -> Dict[str, Optional[float]]:
        try:
            now_io = psutil.net_io_counters()
            now_ts = time.time()
            dt = max(now_ts - self.prev_ts, 0.25)
            up_mbps = ((now_io.bytes_sent - self.prev_io.bytes_sent) * 8.0) / (dt * 1_000_000)
            down_mbps = ((now_io.bytes_recv - self.prev_io.bytes_recv) * 8.0) / (dt * 1_000_000)
            self.prev_io = now_io
            self.prev_ts = now_ts
            return {
                "upload_speed": round(max(0.0, up_mbps), 2),
                "download_speed": round(max(0.0, down_mbps), 2),
            }
        except Exception:
            return {"upload_speed": None, "download_speed": None}


def read_cpu_and_system(now_ms: int, net_tracker: NetworkRateTracker) -> Dict[str, Any]:
    lhm = read_lhm_sensors()
    logical_utils = psutil.cpu_percent(interval=None, percpu=True)
    overall_util = round(sum(logical_utils) / len(logical_utils)) if logical_utils else None
    freq_info = psutil.cpu_freq()
    avg_freq = round(freq_info.current) if freq_info and freq_info.current else None

    # Pair Hyper-Threading logical threads into 4 physical cores (T0/T1 -> Core 0, etc.)
    cores = []
    for c_idx in range(4):
        t_pair = logical_utils[c_idx * 2 : c_idx * 2 + 2]
        c_util = round(sum(t_pair) / len(t_pair)) if t_pair else None
        cores.append(
            {
                "id": c_idx,
                "label": f"Core {c_idx}",
                "threads": f"T{c_idx * 2} / T{c_idx * 2 + 1}",
                "utilization": c_util,
                "temperature": lhm["core_temps"].get(c_idx),
                "frequency": lhm["core_clocks"].get(c_idx) or avg_freq,
            }
        )

    mem = psutil.virtual_memory()
    ram = {
        "used": round((mem.total - mem.available) / (1024 ** 3), 2),
        "total": round(mem.total / (1024 ** 3), 2),
        "available": round(mem.available / (1024 ** 3), 2),
        "utilization": round(mem.percent),
    }

    ssd_usage = None
    hdd_usage = None
    try:
        c_disk = psutil.disk_usage("C:\\" if os.name == "nt" else "/")
        ssd_usage = {
            "name": "NVMe SSD (C:)",
            "used_gb": round(c_disk.used / (1024 ** 3), 1),
            "total_gb": round(c_disk.total / (1024 ** 3), 1),
            "temperature": lhm["ssd_temp"],
            "activity": None,
            "read_mb_s": None,
            "write_mb_s": None,
        }
    except Exception:
        pass

    if os.name == "nt" and os.path.exists("D:\\"):
        try:
            d_disk = psutil.disk_usage("D:\\")
            hdd_usage = {
                "name": "SATA HDD (D:)",
                "used_gb": round(d_disk.used / (1024 ** 3), 1),
                "total_gb": round(d_disk.total / (1024 ** 3), 1),
                "temperature": lhm["hdd_temp"],
                "activity": None,
                "read_mb_s": None,
                "write_mb_s": None,
            }
        except Exception:
            pass

    batt = psutil.sensors_battery()
    battery = {
        "percentage": round(batt.percent) if batt else None,
        "health": None,  # Requires WMI / vendor battery report
        "charging": bool(batt.power_plugged) if batt else None,
        "voltage": None,
    }

    return {
        "cpu": {
            "name": "Intel Core i5-9300HF",
            "architecture": "Coffee Lake-H (14nm)",
            "utilization": overall_util,
            "temperature": lhm["cpu_temp"],
            "power": lhm["cpu_power"],
            "power_limit_pl1": 45,
            "power_limit_pl2": 78,
            "frequency": avg_freq,
            "frequency_base": 2400,
            "frequency_max": 4100,
            "core_count": 4,
            "thread_count": 8,
            "cores": cores,
            "timestamp": now_ms,
        },
        "ram": ram,
        "storage": {"ssd": ssd_usage, "hdd": hdd_usage},
        "battery": battery,
        "network": net_tracker.sample_mbps(),
    }


def fb_patch(auth: FirebaseAuthClient, sub_path: str, payload: Dict[str, Any]) -> None:
    token = auth.get_token()
    url = f"{FIREBASE_DATABASE_URL}/diamond_systems/devices/{DEVICE_ID}/{sub_path}.json?auth={token}"
    resp = requests.patch(url, json=payload, timeout=8)
    if resp.status_code == 401:
        auth.sign_in()
        token = auth.get_token()
        url = f"{FIREBASE_DATABASE_URL}/diamond_systems/devices/{DEVICE_ID}/{sub_path}.json?auth={token}"
        resp = requests.patch(url, json=payload, timeout=8)
    resp.raise_for_status()


def fb_post(auth: FirebaseAuthClient, sub_path: str, payload: Dict[str, Any]) -> None:
    token = auth.get_token()
    url = f"{FIREBASE_DATABASE_URL}/diamond_systems/devices/{DEVICE_ID}/{sub_path}.json?auth={token}"
    resp = requests.post(url, json=payload, timeout=8)
    resp.raise_for_status()


def mark_offline(auth: FirebaseAuthClient) -> None:
    try:
        fb_patch(
            auth,
            "status",
            {
                "online": False,
                "last_updated": int(time.time() * 1000),
            },
        )
    except Exception:
        pass


def handle_exit_signal(_signum: int, _frame: Any) -> None:
    global _running
    _running = False


def main() -> None:
    global _running
    if MOCK_MODE:
        print("DEV_MOCK_MODE is enabled. Use the web dashboard Simulated Preview for mock tests.")
        sys.exit(1)

    auth = FirebaseAuthClient(FIREBASE_API_KEY, FIREBASE_EMAIL, FIREBASE_PASSWORD)
    signal.signal(signal.SIGINT, handle_exit_signal)
    signal.signal(signal.SIGTERM, handle_exit_signal)

    print(f"DIAMOND SYSTEMS collector starting for device '{DEVICE_ID}'...")
    auth.sign_in()
    print("Authenticated with Firebase Auth successfully.")

    atexit.register(mark_offline, auth)

    net_tracker = NetworkRateTracker()
    psutil.cpu_percent(interval=None, percpu=True)  # Prime psutil counters
    last_history_ts = 0.0
    backoff = 2.0

    while _running:
        now = time.time()
        now_ms = int(now * 1000)

        gpu = read_nvidia_gpu(now_ms)
        sys_data = read_cpu_and_system(now_ms, net_tracker)

        snapshot = {
            "status": {
                "online": True,
                "last_updated": now_ms,
                "device_name": DEVICE_NAME,
                "device_model": DEVICE_MODEL,
                "os": f"{platform.system()} {platform.release()}",
                "collector_version": "2.0.0",
            },
            "gpu": gpu,
            "cpu": sys_data["cpu"],
            "ram": sys_data["ram"],
            "storage": sys_data["storage"],
            "battery": sys_data["battery"],
            "network": sys_data["network"],
        }

        try:
            fb_patch(auth, "", snapshot)

            if now - last_history_ts >= HISTORY_INTERVAL_SEC:
                fb_post(
                    auth,
                    "history/gpu",
                    {
                        "t": now_ms,
                        "temp": gpu["temperature"],
                        "util": gpu["utilization"],
                        "power": gpu["power"],
                        "vram": gpu["memory_used"],
                    },
                )
                fb_post(
                    auth,
                    "history/cpu",
                    {
                        "t": now_ms,
                        "temp": sys_data["cpu"]["temperature"],
                        "util": sys_data["cpu"]["utilization"],
                        "power": sys_data["cpu"]["power"],
                        "freq": sys_data["cpu"]["frequency"],
                    },
                )
                last_history_ts = now

            backoff = 2.0
            print(
                f"[{time.strftime('%H:%M:%S')}] Uploaded | "
                f"GPU {gpu['temperature']}°C {gpu['utilization']}% | "
                f"CPU {sys_data['cpu']['temperature']}°C {sys_data['cpu']['utilization']}%"
            )
            time.sleep(SAMPLE_INTERVAL_SEC)
        except Exception as exc:
            print(f"[{time.strftime('%H:%M:%S')}] Upload error ({type(exc).__name__}). Retrying in {backoff:.0f}s...")
            time.sleep(backoff)
            backoff = min(30.0, backoff * 1.8)

    mark_offline(auth)
    print("Collector stopped cleanly.")


if __name__ == "__main__":
    main()
