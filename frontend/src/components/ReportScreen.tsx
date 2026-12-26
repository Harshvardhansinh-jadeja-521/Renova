import { FileDown, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { EstimationResult, Project } from '../types';
import { projectApi } from '../services/api';

interface ReportScreenProps {
  project: Project;
  estimation: EstimationResult | null;
  activeVersion: string;
}

const REPORT_CHAPTERS = [
  { num: '01', title: 'Overview', desc: 'Metadata & photo' },
  { num: '02', title: 'Preview', desc: 'Before & after' },
  { num: '03', title: 'Quantities', desc: 'Areas & wastage' },
  { num: '04', title: 'Costs', desc: 'Material & labour' },
  { num: '05', title: 'Assumptions', desc: 'Disclaimer' },
];

export function ReportScreen({ project, estimation, activeVersion }: ReportScreenProps) {
  const reportUrl = projectApi.getReportUrl(project.id, activeVersion);
  const redesignedUrl = project.redesigned_images?.[activeVersion];

  return (
    <div className="w-full space-y-8">
      {/* Header */}
      <div className="animate-fade-up flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--accent-text)]">Step 07 · Report</p>
          <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--ink)]">
            Contractor PDF report
          </h2>
        </div>

        <a
          href={reportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shrink-0 cursor-pointer shadow-[0_10px_26px_-8px_rgba(255,85,26,0.6)] hover:-translate-y-0.5"
        >
          <FileDown className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" />
          Download 5-page PDF
        </a>
      </div>

      {/* Chapter Strip */}
      <div className="animate-fade-up delay-1 grid grid-cols-2 sm:grid-cols-5 gap-3">
        {REPORT_CHAPTERS.map((p, idx) => (
          <div
            key={p.num}
            className={`panel-surface p-4 hover:-translate-y-0.5 hover:border-[#FF551A]/35 transition-all ${
              idx === REPORT_CHAPTERS.length - 1 ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <span className="font-mono-tech text-[10px] font-semibold text-[var(--accent-text)]">
              Page {p.num}
            </span>
            <p className="text-sm font-semibold text-[var(--ink)] mt-1">{p.title}</p>
            <p className="text-xs text-[var(--muted)] mt-0.5">{p.desc}</p>
          </div>
        ))}
      </div>

      {/* Real-Paper Document Sheet */}
      <article
        className="animate-fade-up delay-2 rounded-3xl bg-white text-[#141417] p-6 sm:p-10 space-y-10 border border-black/[0.08]"
        style={{ boxShadow: 'var(--shadow-dock)' }}
      >
        <header className="border-b border-black/10 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#FF551A]">
              Renova · Exterior Renovation Report
            </p>
            <h3 className="font-display font-bold text-3xl sm:text-4xl text-[#141417] leading-tight">
              {project.name}
            </h3>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-3 text-xs shrink-0">
            <div>
              <dt className="text-zinc-500">Version</dt>
              <dd className="font-semibold text-[#141417] mt-0.5">{activeVersion}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">Project ID</dt>
              <dd className="font-mono-tech text-[#141417] mt-0.5">{project.id}</dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-zinc-500">Scale basis</dt>
              <dd className="font-semibold text-[#141417] mt-0.5 truncate max-w-[180px]">
                {project.measurement_config?.reference_label || 'Standard reference'}
              </dd>
            </div>
          </dl>
        </header>

        {/* Visual Comparison */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <figure className="space-y-2">
            <div className="rounded-2xl overflow-hidden bg-[#F5F4F0] border border-black/[0.08] p-2">
              {project.original_image_path ? (
                <img
                  src={project.original_image_path}
                  alt="Original"
                  className="w-full max-h-[400px] object-contain rounded-xl block"
                />
              ) : (
                <div className="h-52 flex items-center justify-center text-xs text-zinc-400">
                  No source image
                </div>
              )}
            </div>
            <figcaption className="flex items-center justify-between text-xs text-zinc-500 px-1">
              <span>Original exterior</span>
              {project.image_width && project.image_height && (
                <span className="font-mono-tech">
                  {project.image_width} × {project.image_height}
                </span>
              )}
            </figcaption>
          </figure>

          <figure className="space-y-2">
            <div className="rounded-2xl overflow-hidden bg-[#F5F4F0] border border-[#FF551A]/40 p-2">
              {redesignedUrl ? (
                <img
                  src={redesignedUrl}
                  alt="Redesigned"
                  className="w-full max-h-[400px] object-contain rounded-xl block"
                />
              ) : (
                <div className="h-52 flex items-center justify-center text-xs text-zinc-400">
                  No redesigned preview generated yet
                </div>
              )}
            </div>
            <figcaption className="flex items-center justify-between text-xs text-[#E0440F] font-semibold px-1">
              <span>Proposed finish</span>
              <span>{activeVersion}</span>
            </figcaption>
          </figure>
        </section>

        {/* Cost Summary */}
        {estimation && (
          <section className="space-y-6 pt-4 border-t border-black/10">
            {estimation.category_totals.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {estimation.category_totals.map((ct) => (
                  <div
                    key={ct.category}
                    className="rounded-2xl bg-[#F8F7F4] border border-black/[0.07] p-5 space-y-1.5"
                  >
                    <p className="text-xs text-zinc-500">{ct.category}</p>
                    <p className="font-display font-bold text-2xl text-[#141417] tabular-nums">
                      ₹{ct.total_cost.toLocaleString('en-IN')}
                    </p>
                    <p className="font-mono-tech text-[11px] text-zinc-500">
                      {ct.area_or_length} {ct.measure_unit}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {estimation.line_items.length > 0 && (
              <>
                <div className="md:hidden rounded-2xl border border-black/[0.08] divide-y divide-black/[0.06] text-xs bg-[#F8F7F4]">
                  {estimation.line_items.map((li) => (
                    <div key={li.region_id} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#141417] truncate">{li.section_name}</p>
                        <p className="text-zinc-500 truncate mt-0.5">
                          {li.material_name} · {li.final_quantity} {li.unit}
                        </p>
                      </div>
                      <span className="font-mono-tech font-semibold text-[#141417] shrink-0">
                        ₹{li.total_cost.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto rounded-2xl border border-black/[0.08]">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F5F4F0] border-b border-black/[0.08] text-zinc-600">
                        <th className="py-3 px-4 font-medium">Section</th>
                        <th className="py-3 px-3 font-medium">Material</th>
                        <th className="py-3 px-3 font-medium">Quantity</th>
                        <th className="py-3 px-3 font-medium text-right">Material</th>
                        <th className="py-3 px-3 font-medium text-right">Labour</th>
                        <th className="py-3 px-4 font-medium text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {estimation.line_items.map((li) => (
                        <tr key={li.region_id}>
                          <td className="py-2.5 px-4 font-semibold text-[#141417]">
                            {li.section_name}
                          </td>
                          <td className="py-2.5 px-3 text-zinc-600">{li.material_name}</td>
                          <td className="py-2.5 px-3 font-mono-tech text-[11px]">
                            {li.final_quantity} {li.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tech text-[11px]">
                            ₹{li.material_cost.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tech text-[11px]">
                            ₹{li.labour_cost.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-tech font-semibold text-[#141417]">
                            ₹{li.total_cost.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="rounded-2xl bg-[#141417] text-[#F5F5F7] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-400">Estimated grand total</p>
                <p className="font-mono-tech text-xs text-zinc-300 mt-0.5">
                  Material ₹{estimation.summary.total_material_cost.toLocaleString('en-IN')} · Labour ₹
                  {estimation.summary.total_labour_cost.toLocaleString('en-IN')}
                </p>
              </div>
              <p className="font-display font-bold text-3xl sm:text-4xl text-white tabular-nums">
                ₹{estimation.summary.grand_total.toLocaleString('en-IN')}
              </p>
            </div>
          </section>
        )}

        {/* Assumptions */}
        <footer className="rounded-2xl bg-[#F8F7F4] border border-black/[0.07] p-5 sm:p-6 space-y-3">
          <p className="text-xs font-semibold text-[#141417] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#FF551A]" />
            Assumptions &amp; disclaimer
          </p>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 text-xs text-zinc-600">
            {[
              'Single-image 2D measurements are approximate and calibrated from reference assumptions.',
              'Window and gate openings are subtracted from overlapping main wall areas.',
              'Material and labour rates are configurable sample values unless verified by a contractor.',
              'Generated visuals are conceptual previews and not construction-ready architectural drawings.',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#FF551A] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </footer>
      </article>
    </div>
  );
}
