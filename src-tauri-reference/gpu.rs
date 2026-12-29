// Ready-to-use Tauri v2 backend command for Windows 11.
// Place in src-tauri/src/gpu.rs and register `get_gpu_metrics` in invoke_handler![].
// Uses std::process::Command directly (no cmd.exe / shell string interpolation).

use serde::Serialize;
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Serialize)]
pub struct GpuMetrics {
    pub name: String,
    pub temperature: Option<f64>,
    pub utilization: Option<f64>,
    pub memory_controller_utilization: Option<f64>,
    pub power: Option<f64>,
    pub power_limit: Option<f64>,
    pub memory_used: Option<f64>,
    pub memory_total: Option<f64>,
    pub fan_rpm: Option<f64>,
    pub fan_percent: Option<f64>,
    pub core_clock: Option<f64>,
    pub memory_clock: Option<f64>,
    pub core_clock_max: Option<f64>,
    pub memory_clock_max: Option<f64>,
    pub driver_version: Option<String>,
    pub vbios_version: Option<String>,
    pub pcie_gen_current: Option<u32>,
    pub pcie_gen_max: Option<u32>,
    pub pcie_width_current: Option<u32>,
    pub pcie_width_max: Option<u32>,
    pub pstate: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct GpuTelemetryPacket {
    pub gpu: GpuMetrics,
    pub source: &'static str,
    #[serde(rename = "isSimulated")]
    pub is_simulated: bool,
    pub timestamp: u64,
}

fn parse_opt_f64(raw: Option<&&str>) -> Option<f64> {
    let s = raw?.trim();
    if s.is_empty() || s.contains("N/A") || s.contains("Not Supported") {
        return None;
    }
    s.parse::<f64>().ok()
}

fn parse_opt_str(raw: Option<&&str>) -> Option<String> {
    let s = raw?.trim();
    if s.is_empty() || s.contains("N/A") || s.contains("Not Supported") {
        return None;
    }
    Some(s.to_string())
}

#[tauri::command]
pub fn get_gpu_metrics() -> Result<GpuTelemetryPacket, String> {
    let mut cmd = Command::new("nvidia-smi");
    cmd.args([
        "--query-gpu=name,temperature.gpu,utilization.gpu,utilization.memory,power.draw,power.limit,memory.used,memory.total,fan.speed,clocks.gr,clocks.mem,clocks.max.gr,clocks.max.mem,driver_version,vbios_version,pcie.link.gen.current,pcie.link.gen.max,pcie.link.width.current,pcie.link.width.max,pstate",
        "--format=csv,noheader,nounits",
    ]);

    // Prevent flashing console window on Windows 11
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let output = cmd.output().map_err(|e| format!("Failed to invoke nvidia-smi: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let line = stdout.lines().next().ok_or("Empty nvidia-smi response")?;
    let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();

    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    Ok(GpuTelemetryPacket {
        gpu: GpuMetrics {
            name: parse_opt_str(parts.get(0)).unwrap_or_else(|| "NVIDIA GPU".into()),
            temperature: parse_opt_f64(parts.get(1)),
            utilization: parse_opt_f64(parts.get(2)),
            memory_controller_utilization: parse_opt_f64(parts.get(3)),
            power: parse_opt_f64(parts.get(4)),
            power_limit: parse_opt_f64(parts.get(5)),
            memory_used: parse_opt_f64(parts.get(6)),
            memory_total: parse_opt_f64(parts.get(7)),
            fan_rpm: None, // Populate via NVML nvmlDeviceGetFanSpeedRPM when supported
            fan_percent: parse_opt_f64(parts.get(8)),
            core_clock: parse_opt_f64(parts.get(9)),
            memory_clock: parse_opt_f64(parts.get(10)),
            core_clock_max: parse_opt_f64(parts.get(11)),
            memory_clock_max: parse_opt_f64(parts.get(12)),
            driver_version: parse_opt_str(parts.get(13)),
            vbios_version: parse_opt_str(parts.get(14)),
            pcie_gen_current: parse_opt_f64(parts.get(15)).map(|v| v as u32),
            pcie_gen_max: parse_opt_f64(parts.get(16)).map(|v| v as u32),
            pcie_width_current: parse_opt_f64(parts.get(17)).map(|v| v as u32),
            pcie_width_max: parse_opt_f64(parts.get(18)).map(|v| v as u32),
            pstate: parse_opt_str(parts.get(19)),
        },
        source: "tauri",
        is_simulated: false,
        timestamp: ts,
    })
}
