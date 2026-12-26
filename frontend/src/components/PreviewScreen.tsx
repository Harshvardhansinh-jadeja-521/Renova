import { useState, useRef } from 'react';
import {
  Sparkles,
  Columns2,
  SlidersHorizontal,
  ArrowRight,
  RefreshCw,
  Palette,
  Info,
  Download,
  Layers,
} from 'lucide-react';
import type { BuildingRegion, Material, MaterialAssignment, Project } from '../types';

export type RedesignMaskMode = 'smart_surface' | 'silhouette' | 'exact_polygon' | 'ai_inpaint';

interface PreviewScreenProps {
  project: Project;
  regions: BuildingRegion[];
  materials: Material[];
  assignments: MaterialAssignment[];
  activeVersion: string;
  maskPreviewPath?: string | null;
  maskMode: RedesignMaskMode;
  maskTolerance: number;
  aiConfigured?: boolean;
  aiProvider?: string;
  onChangeMaskMode: (mode: RedesignMaskMode) => void;
  onChangeMaskTolerance: (tolerance: number) => void;
  onChangeVersion: (version: string) => void;
  onRegenerate: (modeOverride?: RedesignMaskMode, toleranceOverride?: number) => Promise<void>;
  onBackToMaterials: () => void;
  onContinueToEstimation: () => void;
}

export function PreviewScreen({
  project,
  regions,
  materials,
  assignments,
  activeVersion,
  maskPreviewPath,
  maskMode,
  maskTolerance,
  aiConfigured,
  aiProvider,
  onChangeMaskMode,
  onChangeMaskTolerance,
  onChangeVersion,
  onRegenerate,
  onBackToMaterials,
  onContinueToEstimation,
}: PreviewScreenProps) {
  const [viewMode, setViewMode] = useState<'slider' | 'side_by_side' | 'mask'>('slider');
  const [sliderPos, setSliderPos] = useState(55);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [cacheBust, setCacheBust] = useState<number>(() => Date.now());
  const sliderContainerRef = useRef<HTMLDivElement>(null);

  const updateSliderFromPointer = (clientX: number) => {
    const rect = sliderContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    setSliderPos(Math.round(pct));
  };

  const originalUrl = project.original_image_path || '';
  const redesignedUrl = project.redesigned_images?.[activeVersion] || '';
  const currentAssignments = assignments.filter((a) => a.design_version === activeVersion);
  const renderedVersions = Object.entries(project.redesigned_images || {});

  const handleRegen = async (nextMode?: RedesignMaskMode, nextTol?: number) => {
    setRegenerating(true);
    try {
      await onRegenerate(nextMode, nextTol);
      setCacheBust(Date.now());
    } finally {
      setRegenerating(false);
    }
  };

  const modeLabel =
    maskMode === 'ai_inpaint'
      ? aiProvider === 'cloudflare_flux2'
        ? 'FLUX.2'
        : 'AI Edit'
      : maskMode === 'smart_surface'
      ? 'Smart Surface'
      : maskMode === 'silhouette'
      ? 'Full Silhouette'
      : 'Exact Polygon';

  return (
    <div className="w-full space-y-8">
      {/* Header */}
      <div className="animate-fade-up flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--accent-text)]">Step 05 · Preview</p>
          <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--ink)]">
            Before &amp; after
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-full bg-[var(--subtle)] border border-[var(--line)] p-1">
            {project.design_versions.map((v) => (
              <button
                key={v}
                onClick={() => onChangeVersion(v)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                  v === activeVersion
                    ? 'pill-active shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <button
            onClick={onBackToMaterials}
            className="pill-ghost inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-medium cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5" />
            Materials
          </button>

          <button
            onClick={onContinueToEstimation}
            className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer shadow-[0_10px_26px_-8px_rgba(255,85,26,0.6)] hover:-translate-y-0.5"
          >
            Estimate
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="animate-fade-up delay-1 xl:col-span-9 space-y-4">
          <div className="panel-surface overflow-hidden">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--line)]">
              <div className="flex flex-wrap items-center gap-1 bg-[var(--subtle)] border border-[var(--line)] rounded-full p-1">
                <button
                  onClick={() => setViewMode('slider')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                    viewMode === 'slider'
                      ? 'pill-active shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Split
                </button>
                <button
                  onClick={() => setViewMode('side_by_side')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                    viewMode === 'side_by_side'
                      ? 'pill-active shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Columns2 className="w-3 h-3" />
                  Side-by-side
                </button>
                {maskPreviewPath && (
                  <button
                    onClick={() => setViewMode('mask')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                      viewMode === 'mask'
                        ? 'bg-emerald-500 text-white'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    Mask
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={maskMode}
                  onChange={(e) => {
                    const m = e.target.value as RedesignMaskMode;
                    onChangeMaskMode(m);
                    handleRegen(m, maskTolerance);
                  }}
                  className="ui-input rounded-full text-xs px-3 py-1.5 cursor-pointer"
                  title="Choose how tightly materials snap to the actual building surface"
                >
                  <option value="smart_surface">Smart Surface</option>
                  <option value="silhouette">Full Silhouette</option>
                  <option value="exact_polygon">Exact Polygon</option>
                  {aiConfigured && (
                    <option value="ai_inpaint">
                      {aiProvider === 'cloudflare_flux2'
                        ? 'AI Edit (FLUX.2)'
                        : 'AI Photorealistic Edit'}
                    </option>
                  )}
                </select>

                {maskMode === 'smart_surface' && (
                  <label className="flex items-center gap-2 text-[11px] text-[var(--muted)] px-1">
                    <span className="hidden sm:inline">Tolerance</span>
                    <input
                      type="range"
                      min={0.15}
                      max={0.95}
                      step={0.05}
                      value={maskTolerance}
                      onChange={(e) => onChangeMaskTolerance(Number(e.target.value))}
                      className="w-20 accent-[#FF551A] cursor-pointer"
                    />
                    <span className="font-mono-tech w-8 text-[var(--ink)]">
                      {Math.round(maskTolerance * 100)}%
                    </span>
                  </label>
                )}

                {redesignedUrl && (
                  <a
                    href={redesignedUrl}
                    download={`${project.name}_${activeVersion}.png`}
                    className="pill-ghost inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Save</span>
                  </a>
                )}

                <button
                  onClick={() => handleRegen()}
                  disabled={regenerating}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                  {regenerating ? 'Rendering…' : 'Regenerate'}
                </button>
              </div>
            </div>

            {/* Viewport */}
            <div className="drafting-surface p-4 sm:p-5">
              {!redesignedUrl ? (
                <div className="min-h-[380px] rounded-2xl border border-dashed border-[var(--line-strong)] flex flex-col items-center justify-center p-10 text-center space-y-4">
                  <Sparkles className="w-9 h-9 text-[#FF551A] animate-float" />
                  <div className="space-y-1">
                    <p className="font-display font-semibold text-xl text-[var(--ink)]">
                      No preview for {activeVersion}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      Render a preview using your assigned materials ({modeLabel}).
                    </p>
                  </div>
                  <button
                    onClick={() => handleRegen()}
                    disabled={regenerating}
                    className="px-5 py-2.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {regenerating ? 'Rendering…' : 'Generate preview'}
                  </button>
                </div>
              ) : viewMode === 'mask' && maskPreviewPath ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      Edited pixel mask
                    </span>
                    <span className="text-[var(--muted)]">
                      Green marks modified pixels; sky, grilles &amp; windows remain untouched
                    </span>
                  </div>
                  <div className="rounded-2xl overflow-hidden border border-[var(--line)] bg-black">
                    <img
                      src={`${maskPreviewPath}?v=${cacheBust}`}
                      alt="Edited Surface Mask"
                      className="w-full h-auto block"
                    />
                  </div>
                </div>
              ) : viewMode === 'slider' ? (
                <div className="space-y-4">
                  <div
                    ref={sliderContainerRef}
                    onPointerDown={(e) => {
                      if (regenerating) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setIsScrubbing(true);
                      updateSliderFromPointer(e.clientX);
                    }}
                    onPointerMove={(e) => {
                      if (isScrubbing && !regenerating) updateSliderFromPointer(e.clientX);
                    }}
                    onPointerUp={(e) => {
                      setIsScrubbing(false);
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    }}
                    onPointerCancel={() => setIsScrubbing(false)}
                    className="relative w-full overflow-hidden rounded-2xl bg-black border border-[var(--line)] shadow-xl select-none touch-none cursor-ew-resize"
                  >
                    <img
                      src={originalUrl}
                      alt="Original"
                      className="w-full h-auto block pointer-events-none"
                    />

                    <div
                      className="absolute inset-0 overflow-hidden pointer-events-none"
                      style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                    >
                      <img
                        src={`${redesignedUrl}?v=${cacheBust}`}
                        alt="Redesigned"
                        className="w-full h-auto block"
                      />
                    </div>

                    <div
                      className="absolute top-0 bottom-0 w-px bg-white shadow-[0_0_16px_rgba(255,255,255,0.7)] pointer-events-none z-10"
                      style={{ left: `${sliderPos}%` }}
                    >
                      <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white text-[#141417] shadow-xl flex items-center justify-center text-xs font-bold">
                        ‹›
                      </div>
                    </div>

                    <span className="absolute top-4 left-4 px-3 py-1 rounded-full bg-[#FF551A]/95 text-white text-[11px] font-semibold pointer-events-none z-10 shadow-md">
                      {activeVersion}
                    </span>
                    <span className="absolute top-4 right-4 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white text-[11px] font-medium pointer-events-none z-10">
                      Original
                    </span>

                    {regenerating && (
                      <div className="absolute inset-0 shimmer-overlay flex items-center justify-center backdrop-blur-[3px] z-30 overflow-hidden">
                        <div className="pointer-events-none absolute inset-x-0 h-20 soft-scan-beam" />
                        <div className="animate-pop bg-[#111115]/90 border border-white/15 rounded-full px-5 py-2.5 text-xs font-medium text-white flex items-center gap-2.5 shadow-xl">
                          <RefreshCw className="w-4 h-4 text-[#FF551A] animate-spin" />
                          <span>Rendering {modeLabel}…</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 px-1">
                    <span className="text-xs text-[var(--muted)] shrink-0">Original</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPos}
                      onChange={(e) => setSliderPos(Number(e.target.value))}
                      className="flex-1 accent-[#FF551A] cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-[var(--ink)] font-mono-tech shrink-0">
                      {sliderPos}%
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-xs text-[var(--muted)] font-medium">Original</p>
                    <div className="rounded-2xl overflow-hidden border border-[var(--line)] bg-black">
                      <img src={originalUrl} alt="Original" className="w-full h-auto block" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs text-[var(--accent-text)] font-semibold">
                      Proposed ({activeVersion})
                    </p>
                    <div className="rounded-2xl overflow-hidden border-2 border-[#FF551A]/50 bg-black relative">
                      <img
                        src={`${redesignedUrl}?v=${cacheBust}`}
                        alt="Redesigned"
                        className="w-full h-auto block"
                      />
                      {regenerating && (
                        <div className="absolute inset-0 shimmer-overlay flex items-center justify-center">
                          <RefreshCw className="w-5 h-5 text-[#FF551A] animate-spin" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="panel-surface px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--muted)]">
            <Info className="w-4 h-4 text-[#FF551A] shrink-0 mt-0.5" />
            <span>
              {maskMode === 'ai_inpaint' ? (
                <>
                  <strong className="text-[var(--ink)]">
                    AI preview ({aiProvider === 'cloudflare_flux2' ? 'Cloudflare FLUX.2' : 'AI'}):
                  </strong>{' '}
                  Visualizes your selected finishes on the original house. Always confirm geometry and dimensions before construction.
                </>
              ) : (
                <>
                  <strong className="text-[var(--ink)]">Surface-aware preview:</strong> Materials lock onto valid architectural planes while protecting sky, open grilles, foliage, and excluded windows.
                </>
              )}
            </span>
          </div>
        </div>

        {/* Right Rail */}
        <div className="animate-fade-up delay-2 xl:col-span-3 space-y-4">
          {renderedVersions.length > 1 && (
            <div className="panel-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--ink)]">Versions</span>
                <span className="font-mono-tech text-[11px] text-[var(--muted)]">
                  {renderedVersions.length}
                </span>
              </div>
              <div className="p-3 grid grid-cols-2 gap-2.5">
                {renderedVersions.map(([ver, url]) => {
                  const isActive = ver === activeVersion;
                  return (
                    <button
                      key={ver}
                      onClick={() => onChangeVersion(ver)}
                      className={`text-left rounded-xl border cursor-pointer overflow-hidden transition-all hover:-translate-y-0.5 ${
                        isActive
                          ? 'border-[#FF551A] ring-2 ring-[#FF551A]/25'
                          : 'border-[var(--line)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <img
                        src={isActive ? `${url}?v=${cacheBust}` : url}
                        alt={ver}
                        className="w-full h-20 object-cover block"
                      />
                      <div
                        className={`px-2 py-1.5 text-[11px] font-medium truncate ${
                          isActive
                            ? 'text-[var(--accent-text)] bg-[var(--accent-soft)] font-semibold'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {ver}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="panel-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink)]">Applied finishes</span>
              <span className="text-[11px] text-[var(--muted)]">{activeVersion}</span>
            </div>

            {currentAssignments.length === 0 ? (
              <p className="p-4 text-xs text-[var(--muted)]">No materials assigned yet.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {currentAssignments.map((a) => {
                  const reg = regions.find((r) => r.id === a.region_id);
                  const mat = materials.find((m) => m.id === a.material_id);
                  if (!reg || !mat) return null;
                  return (
                    <div key={a.region_id} className="px-4 py-3 flex items-start gap-3">
                      <span
                        className="w-5 h-5 rounded-full border border-[var(--line-strong)] shrink-0 mt-0.5"
                        style={{ backgroundColor: mat.color_hex }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold text-[var(--ink)] truncate">
                            {reg.label}
                          </p>
                          <span className="text-[10px] text-[var(--muted)] shrink-0">
                            {mat.category}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--ink-2)] truncate mt-0.5">{mat.name}</p>
                        <p className="font-mono-tech text-[10px] text-[var(--muted)] mt-1">
                          ₹{a.material_rate_override ?? mat.material_rate} / {mat.unit}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
