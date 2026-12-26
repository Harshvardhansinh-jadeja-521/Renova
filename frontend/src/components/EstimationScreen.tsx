import { useState, useRef, useEffect } from 'react';
import {
  Calculator,
  Ruler,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Crosshair,
} from 'lucide-react';
import type {
  BuildingRegion,
  EstimationResult,
  MaterialAssignment,
  MeasurementConfig,
  Project,
} from '../types';

interface EstimationScreenProps {
  project: Project;
  regions: BuildingRegion[];
  assignments: MaterialAssignment[];
  estimation: EstimationResult | null;
  activeVersion: string;
  onUpdateCalibration: (
    config: MeasurementConfig,
    regionMeasurements: Record<string, any>
  ) => Promise<void>;
  onUpdateAssignmentRates: (updated: MaterialAssignment[]) => Promise<void>;
  onContinueToReport: () => void;
}

const BAR_COLORS = ['#FF551A', '#10B981', '#6366F1', '#0EA5E9', '#F59E0B', '#71717A'];

export function EstimationScreen({
  project,
  regions,
  assignments,
  estimation,
  activeVersion,
  onUpdateCalibration,
  onUpdateAssignmentRates,
  onContinueToReport,
}: EstimationScreenProps) {
  const [config, setConfig] = useState<MeasurementConfig>(project.measurement_config);
  const [regionOverrides, setRegionOverrides] = useState<Record<string, any>>(() => {
    const map: Record<string, any> = {};
    regions.forEach((r) => {
      if (r.measurement_data) map[r.id] = r.measurement_data;
    });
    return map;
  });
  const [localAssignments, setLocalAssignments] = useState<MaterialAssignment[]>(assignments);
  const [recalculating, setRecalculating] = useState(false);

  useEffect(() => {
    setLocalAssignments(assignments);
  }, [assignments]);

  const [showCalibrator, setShowCalibrator] = useState(false);
  const [calPoints, setCalPoints] = useState<[number, number][]>([]);
  const [knownFeet, setKnownFeet] = useState<number>(3.0);
  const calImgRef = useRef<HTMLDivElement>(null);

  const handleCalClick = (e: React.MouseEvent) => {
    const rect = calImgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    setCalPoints((prev) => (prev.length >= 2 ? [[nx, ny]] : [...prev, [nx, ny]]));
  };

  const applyCalLine = async () => {
    if (calPoints.length !== 2 || knownFeet <= 0) return;
    const imgW = project.image_width || 1000;
    const imgH = project.image_height || 680;
    const dx = (calPoints[1][0] - calPoints[0][0]) * imgW;
    const dy = (calPoints[1][1] - calPoints[0][1]) * imgH;
    const pxDist = Math.hypot(dx, dy);
    if (pxDist < 5) return;

    const newScale = Number((knownFeet / pxDist).toFixed(5));
    const nextConfig: MeasurementConfig = {
      ...config,
      reference_type: 'photo_line',
      reference_label: `Photo Reference Line (${knownFeet} ft)`,
      reference_real_ft: knownFeet,
      reference_pixel_length: Math.round(pxDist),
      pixel_to_ft: newScale,
      confidence: 'Reference-based estimate',
    };
    setConfig(nextConfig);
    setShowCalibrator(false);
    setRecalculating(true);
    try {
      await onUpdateCalibration(nextConfig, regionOverrides);
    } finally {
      setRecalculating(false);
    }
  };

  const handleApplyCalibration = async () => {
    setRecalculating(true);
    try {
      await onUpdateCalibration(config, regionOverrides);
    } finally {
      setRecalculating(false);
    }
  };

  const handleRateChange = (
    regionId: string,
    field: 'material_rate_override' | 'labour_rate_override' | 'wastage_pct_override' | 'coats_override',
    value: number
  ) => {
    setLocalAssignments((prev) =>
      prev.map((a) =>
        a.region_id === regionId && a.design_version === activeVersion
          ? { ...a, [field]: value }
          : a
      )
    );
  };

  const handleRecalcRates = async () => {
    setRecalculating(true);
    try {
      await onUpdateAssignmentRates(
        localAssignments.filter((a) => a.design_version === activeVersion)
      );
    } finally {
      setRecalculating(false);
    }
  };

  const summary = estimation?.summary;

  return (
    <div className="w-full space-y-8">
      {/* Header */}
      <div className="animate-fade-up flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--accent-text)]">Step 06 · Estimate</p>
          <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--ink)]">
            Area &amp; cost breakdown
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="px-3 py-1.5 rounded-full bg-[var(--subtle)] border border-[var(--line)] text-xs text-[var(--muted)]">
            {activeVersion}
          </span>
          <button
            onClick={onContinueToReport}
            className="group inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer shadow-[0_10px_26px_-8px_rgba(255,85,26,0.6)] hover:-translate-y-0.5"
          >
            Export PDF
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </div>

      {/* Hero KPI Row */}
      {summary && (
        <div className="animate-fade-up delay-1 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div
            className="lg:col-span-5 rounded-2xl border border-[#FF551A]/30 bg-gradient-to-br from-[#FF551A]/[0.12] via-[var(--card-solid)] to-[var(--card-solid)] dark:from-[#FF551A]/[0.18] dark:via-[#121216] dark:to-[#0C0C10] p-6 sm:p-8 flex flex-col justify-between gap-6"
            style={{ boxShadow: 'var(--shadow-card)' }}
          >
            <span className="text-xs font-semibold text-[var(--accent-text)]">
              Estimated grand total
            </span>
            <div>
              <p className="font-display font-bold text-4xl sm:text-5xl text-[var(--ink)] tracking-tight tabular-nums leading-none">
                ₹{summary.grand_total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </p>
              <p className="text-xs text-[var(--muted)] mt-3">
                Advisory pre-construction estimate · Material + labour
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 gap-4">
            <div className="panel-surface p-5 sm:p-6 flex flex-col justify-between hover:-translate-y-0.5 transition-transform">
              <span className="text-xs text-[var(--muted)]">Net surface area</span>
              <div className="mt-3">
                <p className="font-mono-tech text-2xl sm:text-3xl font-semibold text-[var(--ink)]">
                  {summary.total_area_sqft.toLocaleString()}
                </p>
                <p className="text-xs text-[var(--muted)] mt-1">sq. ft.</p>
              </div>
            </div>

            <div className="panel-surface p-5 sm:p-6 flex flex-col justify-between hover:-translate-y-0.5 transition-transform">
              <span className="text-xs text-[var(--muted)]">Railing length</span>
              <div className="mt-3">
                <p className="font-mono-tech text-2xl sm:text-3xl font-semibold text-[var(--ink)]">
                  {summary.total_railing_ft.toLocaleString()}
                </p>
                <p className="text-xs text-[var(--muted)] mt-1">running ft.</p>
              </div>
            </div>

            <div className="panel-surface p-5 sm:p-6 flex flex-col justify-between hover:-translate-y-0.5 transition-transform">
              <span className="text-xs text-[var(--muted)]">Material cost</span>
              <div className="mt-3">
                <p className="font-mono-tech text-xl sm:text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
                  ₹{summary.total_material_cost.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </p>
                <p className="text-xs text-[var(--muted)] mt-1">
                  {summary.grand_total > 0
                    ? `${Math.round((summary.total_material_cost / summary.grand_total) * 100)}% of total`
                    : '0%'}
                </p>
              </div>
            </div>

            <div className="panel-surface p-5 sm:p-6 flex flex-col justify-between hover:-translate-y-0.5 transition-transform">
              <span className="text-xs text-[var(--muted)]">Labour cost</span>
              <div className="mt-3">
                <p className="font-mono-tech text-xl sm:text-2xl font-semibold text-[var(--ink)]">
                  ₹{summary.total_labour_cost.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </p>
                <p className="text-xs text-[var(--muted)] mt-1">
                  {summary.grand_total > 0
                    ? `${Math.round((summary.total_labour_cost / summary.grand_total) * 100)}% of total`
                    : '0%'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Allocation Bar */}
      {estimation && estimation.category_totals.length > 0 && summary && summary.grand_total > 0 && (
        <div className="animate-fade-up delay-2 panel-surface p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--ink)]">Cost distribution</span>
            <span className="text-[var(--muted)]">Material &amp; labour combined</span>
          </div>
          <div className="w-full h-3 rounded-full flex bg-[var(--subtle-strong)] overflow-hidden">
            {estimation.category_totals.map((ct, idx) => {
              const pct = (ct.total_cost / summary.grand_total) * 100;
              return (
                <div
                  key={ct.category}
                  style={{ width: `${pct}%`, backgroundColor: BAR_COLORS[idx % BAR_COLORS.length] }}
                  title={`${ct.category}: ₹${ct.total_cost.toLocaleString('en-IN')} (${pct.toFixed(1)}%)`}
                  className="h-full transition-all duration-700 ease-out"
                />
              );
            })}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
            {estimation.category_totals.map((ct, idx) => {
              const pct = ((ct.total_cost / summary.grand_total) * 100).toFixed(0);
              return (
                <div key={ct.category} className="flex items-center gap-2 text-[var(--ink)]">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: BAR_COLORS[idx % BAR_COLORS.length] }}
                  />
                  <span className="font-medium">{ct.category}</span>
                  <span className="font-mono-tech text-[11px] text-[var(--muted)]">
                    ₹{ct.total_cost.toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scale Calibration */}
      <div className="animate-fade-up delay-3 panel-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Ruler className="w-4 h-4 text-[#FF551A]" />
            <h3 className="text-sm font-semibold text-[var(--ink)]">Scale calibration</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {project.original_image_path && (
              <button
                onClick={() => {
                  setShowCalibrator((v) => !v);
                  setCalPoints([]);
                }}
                className="pill-ghost inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#FF551A]" />
                {showCalibrator ? 'Close calibrator' : 'Measure on photo'}
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--subtle)] text-[11px] text-[var(--muted)]">
              <AlertCircle className="w-3 h-3 text-[#FF551A]" /> {config.confidence}
            </span>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {showCalibrator && project.original_image_path && (
            <div className="animate-pop drafting-surface rounded-2xl border border-[var(--line)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[var(--ink-2)]">
                  Click <strong className="text-[var(--ink)]">2 points</strong> across a known span (e.g. door = 3 ft).
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={knownFeet}
                    onChange={(e) => setKnownFeet(Number(e.target.value) || 3)}
                    className="ui-input w-20 px-3 py-1.5 rounded-full font-mono-tech text-xs"
                  />
                  <span className="text-xs text-[var(--muted)]">ft</span>
                  <button
                    onClick={applyCalLine}
                    disabled={calPoints.length !== 2}
                    className="px-4 py-1.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold disabled:opacity-35 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
              <div
                ref={calImgRef}
                onClick={handleCalClick}
                className="relative max-w-3xl mx-auto rounded-xl overflow-hidden border border-[var(--line-strong)] cursor-crosshair select-none"
              >
                <img src={project.original_image_path} alt="Calibrate" className="w-full h-auto block" />
                <svg
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {calPoints.length === 2 && (
                    <line
                      x1={calPoints[0][0] * 1000}
                      y1={calPoints[0][1] * 1000}
                      x2={calPoints[1][0] * 1000}
                      y2={calPoints[1][1] * 1000}
                      stroke="#FF551A"
                      strokeWidth={4}
                    />
                  )}
                  {calPoints.map((pt, i) => (
                    <circle
                      key={i}
                      cx={pt[0] * 1000}
                      cy={pt[1] * 1000}
                      r={8.5}
                      fill="#FF551A"
                      stroke="#ffffff"
                      strokeWidth={2.5}
                    />
                  ))}
                </svg>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1.5">Reference basis</label>
              <select
                value={config.reference_type}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig((prev) => ({
                    ...prev,
                    reference_type: val,
                    reference_label:
                      val === 'standard_door'
                        ? 'Standard Entrance Door Width'
                        : val === 'front_wall'
                        ? 'Front Facade Width'
                        : 'Custom Scale Factor',
                    confidence: val === 'custom' ? 'User measured' : 'Reference-based estimate',
                  }));
                }}
                className="ui-input w-full px-3 py-2 rounded-xl text-xs"
              >
                <option value="standard_door">Standard Door (3 ft)</option>
                <option value="front_wall">Front Facade Width</option>
                <option value="photo_line">Photo Reference Line</option>
                <option value="custom">Direct ft/pixel Scale</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1.5">Scale (ft / px)</label>
              <input
                type="number"
                step="0.001"
                min="0.002"
                max="0.5"
                value={config.pixel_to_ft}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    pixel_to_ft: Number(e.target.value) || 0.025,
                    confidence: 'User measured',
                  }))
                }
                className="ui-input w-full px-3 py-2 rounded-xl font-mono-tech text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1.5">Pillar depth (ft)</label>
              <input
                type="number"
                step="0.25"
                min="0.5"
                max="5"
                value={config.default_pillar_depth_ft || 1.5}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    default_pillar_depth_ft: Number(e.target.value) || 1.5,
                  }))
                }
                className="ui-input w-full px-3 py-2 rounded-xl font-mono-tech text-xs"
              />
            </div>

            <button
              onClick={handleApplyCalibration}
              disabled={recalculating}
              className="pill-active inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
              Update scale
            </button>
          </div>

          {estimation?.region_areas && estimation.region_areas.length > 0 && (
            <div className="pt-2 space-y-2.5">
              <p className="text-xs text-[var(--muted)]">
                Mapped region areas (openings automatically deducted)
              </p>
              <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--subtle)] border-b border-[var(--line)] text-[var(--muted)]">
                      <th className="py-2.5 px-3 font-medium">Section</th>
                      <th className="py-2.5 px-3 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium">W × H</th>
                      <th className="py-2.5 px-3 font-medium">Gross</th>
                      <th className="py-2.5 px-3 font-medium">Deducted</th>
                      <th className="py-2.5 px-3 font-medium">Net</th>
                      <th className="py-2.5 px-3 font-medium">Override</th>
                      <th className="py-2.5 px-3 font-medium">Basis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {estimation.region_areas.map((ra) => (
                      <tr
                        key={ra.region_id}
                        className={ra.is_excluded ? 'bg-red-500/[0.05] text-[var(--muted)]' : 'hover:bg-[var(--subtle)]'}
                      >
                        <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{ra.label}</td>
                        <td className="py-2.5 px-3 capitalize text-[var(--muted)]">
                          {ra.region_type.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech text-[11px] text-[var(--ink-2)]">
                          {ra.width_ft} × {ra.height_ft} ft
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech text-[11px] text-[var(--muted)]">
                          {ra.gross_area_sqft}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech text-[11px] text-red-500">
                          {ra.deducted_openings_sqft > 0 ? `-${ra.deducted_openings_sqft}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech font-semibold text-emerald-600 dark:text-emerald-400">
                          {ra.net_area_sqft} sq.ft
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            placeholder="Auto"
                            value={regionOverrides[ra.region_id]?.manual_area_sqft ?? ''}
                            onChange={(e) => {
                              const val = e.target.value === '' ? null : Number(e.target.value);
                              setRegionOverrides((prev) => ({
                                ...prev,
                                [ra.region_id]: {
                                  ...(prev[ra.region_id] || {}),
                                  manual_area_sqft: val,
                                  confidence: val !== null ? 'Manual correction' : undefined,
                                },
                              }));
                            }}
                            className="ui-input w-20 px-2.5 py-1 rounded-lg font-mono-tech text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)]">
                            <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                            {ra.confidence}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quantities & Editable Rates */}
      <div className="animate-fade-up delay-4 panel-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-4 h-4 text-[#FF551A]" />
            <h3 className="text-sm font-semibold text-[var(--ink)]">
              Material quantities &amp; rates ({activeVersion})
            </h3>
          </div>
          <button
            onClick={handleRecalcRates}
            disabled={recalculating}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
            Recalculate
          </button>
        </div>

        {!estimation || estimation.line_items.length === 0 ? (
          <p className="text-sm text-[var(--muted)] py-14 text-center">
            Assign materials first to view quantities and pricing.
          </p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--line)]">
              {estimation.line_items.map((li) => {
                const localAsg = localAssignments.find(
                  (a) => a.region_id === li.region_id && a.design_version === activeVersion
                );
                return (
                  <div key={li.region_id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[var(--ink)]">{li.section_name}</p>
                        <p className="text-[var(--muted)] mt-0.5">{li.material_name}</p>
                      </div>
                      <p className="font-mono-tech font-semibold text-[var(--ink)] text-sm">
                        ₹{li.total_cost.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-tech text-[11px] text-[var(--muted)]">
                      <span>{li.applicable_measure} {li.measure_unit}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {li.final_quantity} {li.unit}
                      </span>
                    </div>
                    <div className={`grid gap-2 ${li.category === 'Paint' ? 'grid-cols-4' : 'grid-cols-3'}`}>
                      {li.category === 'Paint' && (
                        <label className="block">
                          <span className="text-[10px] text-[var(--muted)] block mb-1">Coats</span>
                          <select
                            value={localAsg?.coats_override ?? li.coats}
                            onChange={(e) =>
                              handleRateChange(li.region_id, 'coats_override', Number(e.target.value))
                            }
                            className="ui-input w-full px-1.5 py-1 rounded-lg font-mono-tech text-xs"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                          </select>
                        </label>
                      )}
                      <label className="block">
                        <span className="text-[10px] text-[var(--muted)] block mb-1">Waste %</span>
                        <input
                          type="number"
                          min="0"
                          max="50"
                          value={localAsg?.wastage_pct_override ?? li.wastage_pct}
                          onChange={(e) =>
                            handleRateChange(li.region_id, 'wastage_pct_override', Number(e.target.value))
                          }
                          className="ui-input w-full px-2 py-1 rounded-lg font-mono-tech text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-[var(--muted)] block mb-1">Mat. ₹</span>
                        <input
                          type="number"
                          min="0"
                          value={localAsg?.material_rate_override ?? li.material_rate}
                          onChange={(e) =>
                            handleRateChange(li.region_id, 'material_rate_override', Number(e.target.value))
                          }
                          className="ui-input w-full px-2 py-1 rounded-lg font-mono-tech text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-[var(--muted)] block mb-1">Lab. ₹</span>
                        <input
                          type="number"
                          min="0"
                          value={localAsg?.labour_rate_override ?? li.labour_rate}
                          onChange={(e) =>
                            handleRateChange(li.region_id, 'labour_rate_override', Number(e.target.value))
                          }
                          className="ui-input w-full px-2 py-1 rounded-lg font-mono-tech text-xs"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
              <div className="p-4 bg-[var(--subtle)] flex items-center justify-between font-semibold text-[var(--ink)]">
                <span className="text-xs">Grand total</span>
                <span className="font-mono-tech text-base text-[var(--accent-text)]">
                  ₹{estimation.summary.grand_total.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--subtle)] border-b border-[var(--line)] text-[var(--muted)]">
                    <th className="py-3 px-4 font-medium">Section</th>
                    <th className="py-3 px-3 font-medium">Material</th>
                    <th className="py-3 px-3 font-medium">Measure</th>
                    <th className="py-3 px-3 font-medium">Coats</th>
                    <th className="py-3 px-3 font-medium">Waste %</th>
                    <th className="py-3 px-3 font-medium">Required</th>
                    <th className="py-3 px-3 font-medium">Mat. Rate</th>
                    <th className="py-3 px-3 font-medium">Mat. Cost</th>
                    <th className="py-3 px-3 font-medium">Lab. Rate</th>
                    <th className="py-3 px-3 font-medium">Lab. Cost</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {estimation.line_items.map((li) => {
                    const localAsg = localAssignments.find(
                      (a) => a.region_id === li.region_id && a.design_version === activeVersion
                    );
                    return (
                      <tr key={li.region_id} className="hover:bg-[var(--subtle)] transition-colors">
                        <td className="py-3 px-4 font-semibold text-[var(--ink)]">{li.section_name}</td>
                        <td className="py-3 px-3">
                          <p className="text-[var(--ink)]">{li.material_name}</p>
                          <p className="text-[11px] text-[var(--muted)]">{li.category}</p>
                        </td>
                        <td className="py-3 px-3 font-mono-tech text-[11px] text-[var(--ink-2)]">
                          {li.applicable_measure} {li.measure_unit}
                        </td>
                        <td className="py-3 px-3">
                          {li.category === 'Paint' ? (
                            <select
                              value={localAsg?.coats_override ?? li.coats}
                              onChange={(e) =>
                                handleRateChange(li.region_id, 'coats_override', Number(e.target.value))
                              }
                              className="ui-input px-2 py-1 rounded-lg font-mono-tech text-xs"
                            >
                              <option value={1}>1</option>
                              <option value={2}>2</option>
                              <option value={3}>3</option>
                            </select>
                          ) : (
                            <span className="text-[var(--muted)]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            max="50"
                            value={localAsg?.wastage_pct_override ?? li.wastage_pct}
                            onChange={(e) =>
                              handleRateChange(li.region_id, 'wastage_pct_override', Number(e.target.value))
                            }
                            className="ui-input w-14 px-2 py-1 rounded-lg font-mono-tech text-xs"
                          />
                        </td>
                        <td className="py-3 px-3 font-mono-tech">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {li.final_quantity} {li.unit}
                          </span>
                          <span className="block text-[10px] text-[var(--muted)]">
                            {li.base_quantity} + {li.wastage_quantity}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            value={localAsg?.material_rate_override ?? li.material_rate}
                            onChange={(e) =>
                              handleRateChange(li.region_id, 'material_rate_override', Number(e.target.value))
                            }
                            className="ui-input w-20 px-2 py-1 rounded-lg font-mono-tech text-xs"
                          />
                        </td>
                        <td className="py-3 px-3 font-mono-tech text-[var(--ink-2)]">
                          ₹{li.material_cost.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            value={localAsg?.labour_rate_override ?? li.labour_rate}
                            onChange={(e) =>
                              handleRateChange(li.region_id, 'labour_rate_override', Number(e.target.value))
                            }
                            className="ui-input w-20 px-2 py-1 rounded-lg font-mono-tech text-xs"
                          />
                        </td>
                        <td className="py-3 px-3 font-mono-tech text-[var(--ink-2)]">
                          ₹{li.labour_cost.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tech font-semibold text-[var(--ink)]">
                          ₹{li.total_cost.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[var(--subtle)] border-t border-[var(--line-strong)] text-[var(--ink)]">
                    <td colSpan={7} className="py-4 px-4 text-xs font-semibold text-[var(--ink-2)]">
                      Grand total · {activeVersion}
                    </td>
                    <td className="py-4 px-3 font-mono-tech font-semibold text-emerald-600 dark:text-emerald-400">
                      ₹{estimation.summary.total_material_cost.toLocaleString('en-IN')}
                    </td>
                    <td className="py-4 px-3" />
                    <td className="py-4 px-3 font-mono-tech font-semibold">
                      ₹{estimation.summary.total_labour_cost.toLocaleString('en-IN')}
                    </td>
                    <td className="py-4 px-4 text-right font-display font-bold text-lg text-[var(--accent-text)]">
                      ₹{estimation.summary.grand_total.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
