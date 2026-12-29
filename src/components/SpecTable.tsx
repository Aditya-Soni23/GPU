import type { GpuMetrics } from '../types/gpu.ts';

interface SpecTableProps {
  gpu: GpuMetrics;
  isSimulated: boolean;
}

interface SpecRow {
  label: string;
  value: string | null;
  note?: string;
}

export function SpecTable({ gpu, isSimulated }: SpecTableProps) {
  const pcieCurrent =
    gpu.pcie_gen_current !== null && gpu.pcie_width_current !== null
      ? `PCIe ${gpu.pcie_gen_current}.0 ×${gpu.pcie_width_current}`
      : null;

  const pcieMax =
    gpu.pcie_gen_max !== null && gpu.pcie_width_max !== null
      ? `Max Gen ${gpu.pcie_gen_max}.0 ×${gpu.pcie_width_max}`
      : undefined;

  const memoryTotal =
    gpu.memory_total !== null
      ? `${(gpu.memory_total / 1024).toFixed(2)} GB (${gpu.memory_total.toLocaleString()} MiB)`
      : null;

  const leftRows: SpecRow[] = [
    { label: 'GPU Model', value: gpu.name },
    { label: 'Architecture', value: gpu.architecture },
    {
      label: 'CUDA Cores',
      value: gpu.cuda_cores !== null ? gpu.cuda_cores.toLocaleString() : null,
    },
    { label: 'Driver Version', value: gpu.driver_version },
    { label: 'VBIOS Version', value: gpu.vbios_version },
    { label: 'Performance State', value: gpu.pstate },
  ];

  const rightRows: SpecRow[] = [
    { label: 'Dedicated VRAM', value: memoryTotal },
    {
      label: 'Memory Type',
      value: gpu.memory_type,
      note: gpu.memory_type === null ? 'Not reported by nvidia-smi' : undefined,
    },
    { label: 'Memory Bus Width', value: gpu.memory_bus_width },
    { label: 'PCIe Interface', value: pcieCurrent, note: pcieMax },
    {
      label: 'Power Limit (TDP)',
      value: gpu.power_limit !== null ? `${gpu.power_limit.toFixed(1)} W` : null,
    },
    {
      label: 'Thermal Slowdown',
      value: gpu.thermal_slowdown_temp !== null ? `${gpu.thermal_slowdown_temp} °C` : null,
    },
  ];

  const renderRows = (rows: SpecRow[]) => (
    <dl className="divide-y divide-white/[0.06]">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex items-baseline justify-between gap-4 py-3 text-sm"
        >
          <dt className="text-[#9ca3af] shrink-0">{row.label}</dt>
          <dd className="text-right font-mono tabular-nums text-[#f3f4f6]">
            {row.value ? (
              <span>{row.value}</span>
            ) : (
              <span className="text-[#6b7280] font-sans text-xs">Unavailable</span>
            )}
            {row.note && (
              <span className="block text-[11px] font-sans text-[#6b7280] mt-0.5">
                {row.note}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#111317] p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-[#f3f4f6]">
            Hardware Specifications
          </h2>
          <p className="mt-0.5 text-xs text-[#6b7280]">
            {isSimulated
              ? 'Reference profile for NVIDIA GeForce GTX 1650 (Simulated Preview)'
              : 'Live adapter metadata normalized from collector output'}
          </p>
        </div>
        <span className="text-xs text-[#6b7280]">
          Target Host: Windows 11 · Intel Core i5-9300HF
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-12">
        {renderRows(leftRows)}
        <div className="border-t border-white/[0.06] lg:border-t-0">
          {renderRows(rightRows)}
        </div>
      </div>
    </section>
  );
}
