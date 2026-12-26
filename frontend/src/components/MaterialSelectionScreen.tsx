import { useState } from 'react';
import { Eye, Plus, Check, ShieldCheck, Wrench } from 'lucide-react';
import type { BuildingRegion, Material, MaterialAssignment, Project } from '../types';

interface MaterialSelectionScreenProps {
  project: Project;
  regions: BuildingRegion[];
  materials: Material[];
  assignments: MaterialAssignment[];
  activeVersion: string;
  onChangeVersion: (version: string) => void;
  onCreateVersion: (version: string) => void;
  onAssignMaterial: (regionId: string, materialId: string) => void;
  onGeneratePreview: () => Promise<void>;
}

const CATEGORIES = [
  'All',
  'Paint',
  'Stone Cladding',
  'Tiles',
  'Texture Finish',
  'Glass Railing',
  'Metal Railing',
  'Panels',
];

const PRESET_THEMES: { name: string; desc: string; swatches: string[]; map: Record<string, string> }[] = [
  {
    name: 'Minimalist Ivory',
    desc: 'Ivory · Charcoal · Glass',
    swatches: ['#EFE7DA', '#4A525A', '#93C5FD'],
    map: {
      main_wall: 'mat_paint_ivory',
      pillar: 'mat_paint_charcoal',
      balcony: 'mat_railing_glass',
      parapet_wall: 'mat_paint_ivory',
      roof_edge: 'mat_paint_charcoal',
      gate_area: 'mat_railing_metal_ms',
    },
  },
  {
    name: 'Warm Sandstone',
    desc: 'Sandstone · Terracotta · WPC',
    swatches: ['#C4A47C', '#B85D43', '#9C6644'],
    map: {
      main_wall: 'mat_texture_rustic',
      pillar: 'mat_stone_sandstone',
      balcony: 'mat_panel_wpc',
      parapet_wall: 'mat_tile_terracotta',
      roof_edge: 'mat_panel_hpl',
      gate_area: 'mat_stone_sandstone',
    },
  },
  {
    name: 'Coastal Sage',
    desc: 'Sage · Quartzite · SS-304',
    swatches: ['#9CAF9C', '#5E6368', '#CBD5E1'],
    map: {
      main_wall: 'mat_paint_sage',
      pillar: 'mat_stone_slate',
      balcony: 'mat_railing_ss',
      parapet_wall: 'mat_texture_concrete',
      roof_edge: 'mat_paint_charcoal',
      gate_area: 'mat_railing_ss',
    },
  },
];

function TactileSamplePlate({ material }: { material: Material }) {
  const baseStyle = { backgroundColor: material.color_hex };

  return (
    <div
      className="h-24 w-full relative overflow-hidden"
      style={
        material.texture_type === 'glass'
          ? { background: 'linear-gradient(135deg, #bae6fd 0%, #f0f9ff 48%, #38bdf8 100%)' }
          : material.texture_type === 'metal'
          ? { backgroundColor: '#1f1f24' }
          : baseStyle
      }
    >
      {material.texture_type === 'stone' && (
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'linear-gradient(to bottom, rgba(0,0,0,0.45) 1px, transparent 1px), linear-gradient(to right, rgba(0,0,0,0.3) 1px, transparent 1px)',
            backgroundSize: '42px 16px',
          }}
        />
      )}
      {material.texture_type === 'tile' && (
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '36px 22px',
          }}
        />
      )}
      {material.texture_type === 'panel' && (
        <div
          className="absolute inset-0 opacity-45"
          style={{
            backgroundImage: 'repeating-linear-gradient(90deg, rgba(0,0,0,0.45) 0 3px, transparent 3px 11px)',
          }}
        />
      )}
      {material.texture_type === 'metal' && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `repeating-linear-gradient(90deg, ${material.color_hex} 0 6px, transparent 6px 18px)`,
          }}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
      <span className="absolute bottom-2.5 left-3 text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-white">
        {material.category}
      </span>
    </div>
  );
}

export function MaterialSelectionScreen({
  project,
  regions,
  materials,
  assignments,
  activeVersion,
  onChangeVersion,
  onCreateVersion,
  onAssignMaterial,
  onGeneratePreview,
}: MaterialSelectionScreenProps) {
  const paintableRegions = regions.filter((r) => !r.is_excluded && r.region_type !== 'window');
  const [selectedRegionId, setSelectedRegionId] = useState<string>(paintableRegions[0]?.id || '');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [generating, setGenerating] = useState(false);

  const selectedRegion = paintableRegions.find((r) => r.id === selectedRegionId);
  const currentAssignments = assignments.filter((a) => a.design_version === activeVersion);
  const getAssignedMaterial = (regionId: string) => {
    const asg = currentAssignments.find((a) => a.region_id === regionId);
    return asg ? materials.find((m) => m.id === asg.material_id) : undefined;
  };
  const assignedCount = paintableRegions.filter((r) => Boolean(getAssignedMaterial(r.id))).length;

  const filteredMaterials = materials.filter((m) => categoryFilter === 'All' || m.category === categoryFilter);

  const handleApplyPreset = (presetMap: Record<string, string>) => {
    for (const reg of paintableRegions) {
      const matId = presetMap[reg.region_type];
      if (matId) onAssignMaterial(reg.id, matId);
    }
  };

  const handleApplyToSameType = (materialId: string) => {
    if (!selectedRegion) return;
    paintableRegions
      .filter((r) => r.region_type === selectedRegion.region_type)
      .forEach((r) => onAssignMaterial(r.id, materialId));
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await onGeneratePreview();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="w-full space-y-8">
      {/* Header */}
      <div className="animate-fade-up flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--accent-text)]">Step 04 · Materials</p>
          <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--ink)]">
            Choose finishes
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
            <button
              onClick={() => onCreateVersion(`Design ${project.design_versions.length + 1}`)}
              className="px-2.5 py-1.5 rounded-full text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>

          <button
            onClick={handleGenerate}
            disabled={generating || currentAssignments.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-40 shadow-[0_10px_26px_-8px_rgba(255,85,26,0.6)] hover:-translate-y-0.5"
          >
            <Eye className="w-4 h-4" />
            {generating ? 'Rendering…' : 'Preview design'}
          </button>
        </div>
      </div>

      {/* Curated Presets */}
      <div className="animate-fade-up delay-1 grid grid-cols-1 md:grid-cols-3 gap-4">
        {PRESET_THEMES.map((preset) => (
          <button
            key={preset.name}
            onClick={() => handleApplyPreset(preset.map)}
            className="panel-surface panel-sheen p-4 flex items-center justify-between gap-4 text-left cursor-pointer group hover:border-[#FF551A]/40 hover:-translate-y-1 transition-all"
          >
            <div>
              <p className="text-[11px] text-[var(--muted)]">Preset palette</p>
              <p className="text-sm font-semibold text-[var(--ink)] mt-0.5">{preset.name}</p>
              <p className="text-xs text-[var(--muted)] mt-0.5">{preset.desc}</p>
            </div>
            <div className="flex -space-x-2 shrink-0">
              {preset.swatches.map((hex, i) => (
                <span
                  key={hex}
                  className="w-7 h-7 rounded-full border-2 border-[var(--card-solid)] shadow-md transition-transform group-hover:scale-110"
                  style={{
                    backgroundColor: hex,
                    transitionDelay: `${i * 40}ms`,
                  }}
                />
              ))}
            </div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Sticky Schedule */}
        <aside className="animate-fade-up delay-2 xl:col-span-4 space-y-4 xl:sticky xl:top-20">
          <div className="panel-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink)]">Surfaces</span>
              <span className="font-mono-tech text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                {assignedCount}/{paintableRegions.length}
              </span>
            </div>
            <div className="divide-y divide-[var(--line)] max-h-[360px] overflow-y-auto">
              {paintableRegions.map((r) => {
                const mat = getAssignedMaterial(r.id);
                const active = r.id === selectedRegionId;
                return (
                  <button
                    key={r.id}
                    onClick={() => setSelectedRegionId(r.id)}
                    className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                      active ? 'bg-[var(--subtle-strong)]' : 'hover:bg-[var(--subtle)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--ink)] truncate">{r.label}</p>
                      <p className="text-[11px] text-[var(--muted)] capitalize">
                        {r.region_type.replace('_', ' ')}
                      </p>
                    </div>
                    {mat ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-[var(--ink-2)] max-w-[92px] truncate">
                          {mat.name}
                        </span>
                        <span
                          className="animate-pop w-4 h-4 rounded-full border border-[var(--line-strong)]"
                          style={{ backgroundColor: mat.color_hex }}
                        />
                      </div>
                    ) : (
                      <span className="text-[11px] text-[var(--muted)]">Select</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {project.original_image_path && (
            <div className="panel-surface p-3 hidden xl:block overflow-hidden">
              <div className="relative rounded-xl overflow-hidden drafting-surface">
                <img src={project.original_image_path} alt="Elevation" className="w-full h-auto block" />
                <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
                  {paintableRegions.map((r) => {
                    const mat = getAssignedMaterial(r.id);
                    const isSel = r.id === selectedRegionId;
                    return (
                      <polygon
                        key={r.id}
                        points={r.points.map((p) => `${p[0] * 1000},${p[1] * 1000}`).join(' ')}
                        fill={mat ? mat.color_hex : '#FF551A'}
                        fillOpacity={isSel ? 0.54 : 0.22}
                        stroke={isSel ? '#ffffff' : 'rgba(255,255,255,0.45)'}
                        strokeWidth={isSel ? 4 : 1.5}
                        onClick={() => setSelectedRegionId(r.id)}
                        className="cursor-pointer"
                      />
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </aside>

        {/* Catalogue */}
        <section className="animate-fade-up delay-3 xl:col-span-8 space-y-5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 cursor-pointer transition-all ${
                  categoryFilter === cat
                    ? 'pill-active shadow-sm'
                    : 'pill-ghost'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5">
            {filteredMaterials.map((mat) => {
              const assignedHere = selectedRegion && getAssignedMaterial(selectedRegion.id)?.id === mat.id;
              const isRec = selectedRegion && mat.suitable_regions.includes(selectedRegion.region_type);
              return (
                <article
                  key={mat.id}
                  className={`panel-surface panel-sheen overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5 ${
                    assignedHere
                      ? 'border-emerald-500 ring-2 ring-emerald-500/25'
                      : 'hover:border-[#FF551A]/35'
                  }`}
                >
                  <div>
                    <TactileSamplePlate material={mat} />
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[var(--ink)] leading-snug">
                          {mat.name}
                        </h4>
                        {isRec && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] shrink-0">
                            Ideal
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--muted)] leading-relaxed line-clamp-2">
                        {mat.description}
                      </p>
                      <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] font-mono-tech text-[11px]">
                        <span className="font-semibold text-[var(--ink)]">
                          ₹{mat.material_rate}
                          <span className="text-[var(--muted)] font-normal">/{mat.unit}</span>
                        </span>
                        <span className="text-[var(--muted)]">Lab ₹{mat.labour_rate}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                        <span className="flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                          {mat.durability}
                        </span>
                        <span className="flex items-center gap-1 truncate max-w-[115px]">
                          <Wrench className="w-3 h-3" />
                          {mat.maintenance}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="px-4 pb-4 flex items-center gap-1.5">
                    <button
                      disabled={!selectedRegion}
                      onClick={() => selectedRegion && onAssignMaterial(selectedRegion.id, mat.id)}
                      className={`flex-1 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        assignedHere
                          ? 'animate-pop bg-emerald-500 text-white'
                          : 'bg-[var(--subtle-strong)] hover:bg-[#FF551A] text-[var(--ink)] hover:text-white'
                      }`}
                    >
                      {assignedHere ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Applied
                        </>
                      ) : (
                        <>Apply to {selectedRegion?.label || 'region'}</>
                      )}
                    </button>
                    {selectedRegion &&
                      paintableRegions.filter((r) => r.region_type === selectedRegion.region_type).length > 1 && (
                        <button
                          onClick={() => handleApplyToSameType(mat.id)}
                          className="pill-ghost px-3 py-2 rounded-full text-[11px] font-semibold cursor-pointer"
                        >
                          All
                        </button>
                      )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
