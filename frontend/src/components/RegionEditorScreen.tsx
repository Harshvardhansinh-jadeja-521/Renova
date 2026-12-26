import { useState, useRef, useEffect } from 'react';
import {
  Wand2,
  Plus,
  Trash2,
  Save,
  ArrowRight,
  MousePointer,
  PenTool,
  Square,
  EyeOff,
  Undo2,
  ZoomIn,
  ZoomOut,
  Sparkles,
} from 'lucide-react';
import type { BuildingRegion, Project, RegionType } from '../types';

interface RegionEditorScreenProps {
  project: Project;
  regions: BuildingRegion[];
  onAutoDetect: () => Promise<BuildingRegion[]>;
  onMagicWand: (x: number, y: number, tolerance?: number) => Promise<number[][]>;
  onSaveRegions: (regions: BuildingRegion[]) => Promise<void>;
  onContinue: () => void;
}

type ToolMode = 'select' | 'wand' | 'rectangle' | 'polygon';

const REGION_TYPES: { value: RegionType; label: string; color: string }[] = [
  { value: 'main_wall', label: 'Main Wall', color: '#FF6E3B' },
  { value: 'balcony', label: 'Balcony', color: '#10B981' },
  { value: 'pillar', label: 'Pillar / Column', color: '#8B5CF6' },
  { value: 'parapet_wall', label: 'Parapet Wall', color: '#0EA5E9' },
  { value: 'gate_area', label: 'Gate / Door Area', color: '#EC4899' },
  { value: 'roof_edge', label: 'Roof Edge / Fascia', color: '#F59E0B' },
  { value: 'window', label: 'Window (Exclude)', color: '#EF4444' },
];

function getRegionColor(type: RegionType) {
  return REGION_TYPES.find((t) => t.value === type)?.color || '#0EA5E9';
}

function getCentroid(points: number[][]): [number, number] {
  if (!points.length) return [0.5, 0.5];
  const sum = points.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  return [sum[0] / points.length, sum[1] / points.length];
}

export function RegionEditorScreen({
  project,
  regions: initialRegions,
  onAutoDetect,
  onMagicWand,
  onSaveRegions,
  onContinue,
}: RegionEditorScreenProps) {
  const [regions, setRegions] = useState<BuildingRegion[]>(initialRegions);
  const [history, setHistory] = useState<BuildingRegion[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialRegions[0]?.id || null);
  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const [draftPoints, setDraftPoints] = useState<number[][]>([]);
  const [rectStart, setRectStart] = useState<[number, number] | null>(null);
  const [rectCurrent, setRectCurrent] = useState<[number, number] | null>(null);
  const [newRegionType, setNewRegionType] = useState<RegionType>('main_wall');
  const [draggingVertex, setDraggingVertex] = useState<{ regionId: string; ptIdx: number } | null>(null);
  const [draggingBody, setDraggingBody] = useState<{
    regionId: string;
    startPt: [number, number];
    origPoints: number[][];
  } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [wandTolerance, setWandTolerance] = useState<number>(0.28);
  const [wanding, setWanding] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const commitRegions = (updater: (prev: BuildingRegion[]) => BuildingRegion[]) => {
    setRegions((prev) => {
      setHistory((h) => [...h.slice(-19), prev]);
      return updater(prev);
    });
  };

  const handleUndo = () => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setRegions(previous);
      return h.slice(0, -1);
    });
  };

  const createRegionFromPoints = (pts: number[][]) => {
    const typeLabel = REGION_TYPES.find((t) => t.value === newRegionType)?.label.split(' ')[0] || 'Section';
    const count = regions.filter((r) => r.region_type === newRegionType).length + 1;
    const newReg: BuildingRegion = {
      id: `reg_${Math.random().toString(36).slice(2, 10)}`,
      label: `${typeLabel} ${count}`,
      region_type: newRegionType,
      points: pts,
      is_excluded: newRegionType === 'window',
      is_confirmed: true,
      source: 'manual',
    };
    commitRegions((prev) => [...prev, newReg]);
    setSelectedId(newReg.id);
    setDraftPoints([]);
    setToolMode('select');
  };

  const finishPolygon = () => {
    if (draftPoints.length < 3) return;
    createRegionFromPoints(draftPoints);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'Escape' && toolMode !== 'select') {
        setDraftPoints([]);
        setRectStart(null);
        setRectCurrent(null);
        setToolMode('select');
      } else if (e.key === 'Enter' && toolMode === 'polygon' && draftPoints.length >= 3) {
        finishPolygon();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && toolMode === 'select') {
        commitRegions((prev) => prev.filter((r) => r.id !== selectedId));
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const getNormalizedCoords = (e: React.PointerEvent | React.MouseEvent): [number, number] => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return [0, 0];
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return [Number(x.toFixed(4)), Number(y.toFixed(4))];
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (toolMode === 'rectangle') {
      const pt = getNormalizedCoords(e);
      setRectStart(pt);
      setRectCurrent(pt);
    }
  };

  const handleCanvasClick = async (e: React.MouseEvent) => {
    const pt = getNormalizedCoords(e);
    if (toolMode === 'wand') {
      if (wanding) return;
      setWanding(true);
      try {
        const polyPts = await onMagicWand(pt[0], pt[1], wandTolerance);
        if (polyPts.length >= 3) createRegionFromPoints(polyPts);
      } finally {
        setWanding(false);
      }
      return;
    }
    if (toolMode !== 'polygon') return;
    if (draftPoints.length >= 3) {
      const [fx, fy] = draftPoints[0];
      if (Math.hypot(pt[0] - fx, pt[1] - fy) < 0.025) {
        finishPolygon();
        return;
      }
    }
    setDraftPoints((prev) => [...prev, pt]);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const [nx, ny] = getNormalizedCoords(e);
    if (toolMode === 'rectangle' && rectStart) {
      setRectCurrent([nx, ny]);
      return;
    }
    if (draggingVertex) {
      setRegions((prev) =>
        prev.map((r) =>
          r.id === draggingVertex.regionId
            ? {
                ...r,
                points: r.points.map((pt, idx) => (idx === draggingVertex.ptIdx ? [nx, ny] : pt)),
                is_confirmed: true,
              }
            : r
        )
      );
      return;
    }
    if (draggingBody) {
      const dx = nx - draggingBody.startPt[0];
      const dy = ny - draggingBody.startPt[1];
      setRegions((prev) =>
        prev.map((r) =>
          r.id === draggingBody.regionId
            ? {
                ...r,
                points: draggingBody.origPoints.map(([px, py]) => [
                  Number(Math.min(1, Math.max(0, px + dx)).toFixed(4)),
                  Number(Math.min(1, Math.max(0, py + dy)).toFixed(4)),
                ]),
                is_confirmed: true,
              }
            : r
        )
      );
    }
  };

  const handlePointerUp = () => {
    if (toolMode === 'rectangle' && rectStart && rectCurrent) {
      const x0 = Math.min(rectStart[0], rectCurrent[0]);
      const y0 = Math.min(rectStart[1], rectCurrent[1]);
      const x1 = Math.max(rectStart[0], rectCurrent[0]);
      const y1 = Math.max(rectStart[1], rectCurrent[1]);
      if (x1 - x0 > 0.015 && y1 - y0 > 0.015) {
        createRegionFromPoints([
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ]);
      }
      setRectStart(null);
      setRectCurrent(null);
    }
    setDraggingVertex(null);
    setDraggingBody(null);
  };

  const handleInsertVertex = (regionId: string, afterIdx: number, midPt: [number, number]) => {
    commitRegions((prev) =>
      prev.map((r) => {
        if (r.id !== regionId) return r;
        const nextPts = [...r.points];
        nextPts.splice(afterIdx + 1, 0, midPt);
        return { ...r, points: nextPts, is_confirmed: true };
      })
    );
  };

  const handleDeleteVertex = (regionId: string, ptIdx: number) => {
    commitRegions((prev) =>
      prev.map((r) => {
        if (r.id !== regionId || r.points.length <= 3) return r;
        return { ...r, points: r.points.filter((_, i) => i !== ptIdx), is_confirmed: true };
      })
    );
  };

  const handleAutoDetect = async () => {
    setDetecting(true);
    try {
      const proposals = await onAutoDetect();
      commitRegions(() => proposals);
      if (proposals.length > 0) setSelectedId(proposals[0].id);
    } finally {
      setDetecting(false);
    }
  };

  const handleSave = async (proceed = false) => {
    setSaving(true);
    try {
      await onSaveRegions(regions);
      if (proceed) onContinue();
    } finally {
      setSaving(false);
    }
  };

  const selectedRegion = regions.find((r) => r.id === selectedId);
  const surfaceCount = regions.filter((r) => !r.is_excluded && r.region_type !== 'window').length;
  const excludedCount = regions.length - surfaceCount;

  const toolTipText: Record<ToolMode, string> = {
    select: 'Drag corners to reshape · Drag inside to move · Click edge dot to add · Right-click corner to remove',
    wand: 'Click any surface to snap a polygon automatically',
    rectangle: 'Click and drag diagonally to box a wall, window, or railing',
    polygon: 'Click corners around sloped shapes · Click the green start dot or press Enter',
  };

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <div className="animate-fade-up flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--accent-text)]">Step 03 · Map surfaces</p>
          <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--ink)]">
            Building regions
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleAutoDetect}
            disabled={detecting}
            className="pill-ghost group inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            <Wand2
              className={`w-4 h-4 text-[#FF551A] ${
                detecting ? 'animate-spin' : 'group-hover:rotate-12 transition-transform'
              }`}
            />
            {detecting ? 'Detecting…' : 'Auto-detect'}
          </button>
          <button
            onClick={() => handleSave(false)}
            disabled={saving || regions.length === 0}
            className="pill-ghost inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-medium cursor-pointer disabled:opacity-40"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            onClick={() => handleSave(true)}
            disabled={saving || regions.length === 0}
            className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-40 shadow-[0_10px_26px_-8px_rgba(255,85,26,0.6)] hover:-translate-y-0.5"
          >
            Materials
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="animate-fade-up delay-1 xl:col-span-9 panel-surface overflow-hidden">
          {/* Toolbar */}
          <div className="px-3.5 py-2.5 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-[var(--subtle)] border border-[var(--line)] rounded-full p-1">
              {[
                { id: 'select', label: 'Select', icon: MousePointer },
                { id: 'wand', label: wanding ? 'Snapping…' : 'Wand', icon: Sparkles },
                { id: 'rectangle', label: 'Box', icon: Square },
                { id: 'polygon', label: 'Polygon', icon: PenTool },
              ].map((t) => {
                const Icon = t.icon;
                const active = toolMode === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setToolMode(t.id as ToolMode);
                      setDraftPoints([]);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                      active
                        ? 'pill-active shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {toolMode !== 'select' && (
                <select
                  value={newRegionType}
                  onChange={(e) => setNewRegionType(e.target.value as RegionType)}
                  className="ui-input text-xs rounded-full px-3 py-1.5"
                >
                  {REGION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              )}

              {toolMode === 'wand' && (
                <label className="flex items-center gap-2 text-[11px] text-[var(--muted)] px-2">
                  Snap
                  <input
                    type="range"
                    min={0.08}
                    max={0.75}
                    step={0.02}
                    value={wandTolerance}
                    onChange={(e) => setWandTolerance(Number(e.target.value))}
                    className="w-16 accent-[#FF551A] cursor-pointer"
                  />
                </label>
              )}

              {toolMode === 'polygon' && draftPoints.length >= 3 && (
                <button
                  onClick={finishPolygon}
                  className="animate-pop inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Close ({draftPoints.length})
                </button>
              )}

              <button
                onClick={handleUndo}
                disabled={history.length === 0}
                title="Undo (Ctrl+Z)"
                className="p-2 rounded-full bg-[var(--subtle)] hover:bg-[var(--subtle-strong)] text-[var(--ink-2)] disabled:opacity-30 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-0.5 rounded-full bg-[var(--subtle)] border border-[var(--line)] px-1 py-0.5">
                <button
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                  disabled={zoom <= 1}
                  className="p-1.5 rounded-full text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-tech text-[11px] text-[var(--ink)] w-8 text-center">
                  {zoom}x
                </span>
                <button
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                  disabled={zoom >= 2.5}
                  className="p-1.5 rounded-full text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Canvas */}
          <div className="w-full overflow-auto drafting-surface max-h-[72vh] p-4 sm:p-6 relative">
            <div
              ref={containerRef}
              onPointerDown={handleCanvasPointerDown}
              onClick={handleCanvasClick}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              style={{ width: `${zoom * 100}%` }}
              className={`relative mx-auto select-none touch-none rounded-xl overflow-hidden shadow-xl ${
                toolMode !== 'select' ? 'cursor-crosshair' : 'cursor-default'
              }`}
            >
              {project.original_image_path && (
                <img
                  src={project.original_image_path}
                  alt="House Facade"
                  className="w-full h-auto block pointer-events-none"
                />
              )}

              {detecting && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
                  <div className="absolute inset-x-0 h-20 soft-scan-beam" />
                  <div className="animate-pop absolute top-4 left-4 obsidian-glass rounded-full border border-[var(--line-strong)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#FF551A] animate-pulse-live" />
                    Scanning facade…
                  </div>
                </div>
              )}

              <svg
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full"
              >
                {regions.map((r) => {
                  const color = getRegionColor(r.region_type);
                  const isSelected = r.id === selectedId;
                  const ptsStr = r.points.map((p) => `${p[0] * 1000},${p[1] * 1000}`).join(' ');
                  const [cx, cy] = getCentroid(r.points);
                  return (
                    <g key={r.id}>
                      <polygon
                        points={ptsStr}
                        fill={color}
                        fillOpacity={r.is_excluded ? 0.3 : isSelected ? 0.34 : 0.16}
                        stroke={isSelected ? '#ffffff' : color}
                        strokeWidth={isSelected ? 3 : 1.8}
                        strokeDasharray={r.is_excluded ? '7 4' : undefined}
                        onPointerDown={(e) => {
                          if (toolMode !== 'select') return;
                          e.stopPropagation();
                          setSelectedId(r.id);
                          const pt = getNormalizedCoords(e);
                          setHistory((h) => [...h.slice(-19), regions]);
                          setDraggingBody({
                            regionId: r.id,
                            startPt: pt,
                            origPoints: r.points.map((p) => [...p]),
                          });
                        }}
                        className={toolMode === 'select' ? 'cursor-move' : 'pointer-events-none'}
                      />
                      <g transform={`translate(${cx * 1000}, ${cy * 1000})`} className="pointer-events-none">
                        <rect
                          x={-52}
                          y={-11}
                          width={104}
                          height={22}
                          rx={11}
                          fill="#111115"
                          fillOpacity={isSelected ? 0.92 : 0.72}
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#F5F5F7"
                          fontSize={10.5}
                          fontWeight={600}
                        >
                          {r.label.length > 13 ? r.label.slice(0, 12) + '…' : r.label}
                        </text>
                      </g>

                      {isSelected &&
                        toolMode === 'select' &&
                        r.points.map((pt, idx) => {
                          const next = r.points[(idx + 1) % r.points.length];
                          const mx = (pt[0] + next[0]) / 2;
                          const my = (pt[1] + next[1]) / 2;
                          return (
                            <circle
                              key={`mid-${idx}`}
                              cx={mx * 1000}
                              cy={my * 1000}
                              r={4.5}
                              fill={color}
                              stroke="#ffffff"
                              strokeWidth={1.5}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                handleInsertVertex(r.id, idx, [Number(mx.toFixed(4)), Number(my.toFixed(4))]);
                              }}
                              className="cursor-copy"
                            />
                          );
                        })}

                      {isSelected &&
                        toolMode === 'select' &&
                        r.points.map((pt, idx) => (
                          <circle
                            key={idx}
                            cx={pt[0] * 1000}
                            cy={pt[1] * 1000}
                            r={7.5}
                            fill="#ffffff"
                            stroke={color}
                            strokeWidth={2.5}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleDeleteVertex(r.id, idx);
                            }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              if (e.altKey) {
                                handleDeleteVertex(r.id, idx);
                                return;
                              }
                              (e.target as Element).releasePointerCapture?.(e.pointerId);
                              setHistory((h) => [...h.slice(-19), regions]);
                              setDraggingVertex({ regionId: r.id, ptIdx: idx });
                            }}
                            className="cursor-grab active:cursor-grabbing"
                          />
                        ))}
                    </g>
                  );
                })}

                {toolMode === 'rectangle' && rectStart && rectCurrent && (
                  <rect
                    x={Math.min(rectStart[0], rectCurrent[0]) * 1000}
                    y={Math.min(rectStart[1], rectCurrent[1]) * 1000}
                    width={Math.abs(rectCurrent[0] - rectStart[0]) * 1000}
                    height={Math.abs(rectCurrent[1] - rectStart[1]) * 1000}
                    fill="#FF551A"
                    fillOpacity={0.18}
                    stroke="#FF551A"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                  />
                )}

                {toolMode === 'polygon' && draftPoints.length > 0 && (
                  <g>
                    <polyline
                      points={draftPoints.map((p) => `${p[0] * 1000},${p[1] * 1000}`).join(' ')}
                      fill="none"
                      stroke="#FF551A"
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                    />
                    {draftPoints.map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt[0] * 1000}
                        cy={pt[1] * 1000}
                        r={idx === 0 && draftPoints.length >= 3 ? 9 : 5.5}
                        fill={idx === 0 && draftPoints.length >= 3 ? '#10B981' : '#FF551A'}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                    ))}
                  </g>
                )}
              </svg>
            </div>
          </div>

          <div className="px-4 py-2.5 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
            <span>{toolTipText[toolMode]}</span>
            <span className="font-mono-tech text-[var(--ink-2)]">
              {surfaceCount} surfaces · {excludedCount} excluded
            </span>
          </div>
        </div>

        {/* Right Sidebar */}
        <aside className="animate-fade-up delay-2 xl:col-span-3 space-y-4">
          <div className="panel-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--ink)]">Layers</h3>
              <span className="font-mono-tech text-[11px] text-[var(--muted)]">{regions.length}</span>
            </div>

            {regions.length === 0 ? (
              <p className="text-xs text-[var(--muted)] px-4 py-8 text-center">
                Click <strong className="text-[var(--ink)]">Auto-detect</strong> or <strong className="text-[var(--ink)]">Wand</strong> to start mapping.
              </p>
            ) : (
              <div className="max-h-[340px] overflow-y-auto divide-y divide-[var(--line)]">
                {regions.map((r) => {
                  const color = getRegionColor(r.region_type);
                  const active = r.id === selectedId;
                  return (
                    <div
                      key={r.id}
                      onClick={() => setSelectedId(r.id)}
                      className={`px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        active ? 'bg-[var(--subtle-strong)]' : 'hover:bg-[var(--subtle)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 transition-transform"
                          style={{ backgroundColor: color, transform: active ? 'scale(1.25)' : undefined }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--ink)] truncate">{r.label}</p>
                          <p className="text-[11px] text-[var(--muted)] capitalize truncate">
                            {r.region_type.replace('_', ' ')}
                            {r.is_excluded ? ' · excluded' : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          commitRegions((prev) => prev.filter((item) => item.id !== r.id));
                          if (selectedId === r.id) setSelectedId(null);
                        }}
                        className="p-1 rounded-full text-[var(--muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedRegion && (
            <div className="animate-pop panel-surface p-4 space-y-3.5">
              <p className="text-xs font-semibold text-[var(--ink)]">Selected region</p>
              <div>
                <label className="block text-[11px] text-[var(--muted)] mb-1">Label</label>
                <input
                  type="text"
                  value={selectedRegion.label}
                  onChange={(e) =>
                    setRegions((prev) =>
                      prev.map((r) => (r.id === selectedRegion.id ? { ...r, label: e.target.value } : r))
                    )
                  }
                  className="ui-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--muted)] mb-1">Type</label>
                <select
                  value={selectedRegion.region_type}
                  onChange={(e) => {
                    const rt = e.target.value as RegionType;
                    commitRegions((prev) =>
                      prev.map((r) =>
                        r.id === selectedRegion.id
                          ? { ...r, region_type: rt, is_excluded: rt === 'window', is_confirmed: true }
                          : r
                      )
                    );
                  }}
                  className="ui-input w-full px-3 py-2 rounded-xl text-xs"
                >
                  {REGION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--ink-2)] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedRegion.is_excluded}
                  onChange={(e) =>
                    commitRegions((prev) =>
                      prev.map((r) =>
                        r.id === selectedRegion.id ? { ...r, is_excluded: e.target.checked } : r
                      )
                    )
                  }
                  className="accent-[#FF551A]"
                />
                <EyeOff className="w-3.5 h-3.5 text-[var(--muted)]" />
                Exclude from finishes
              </label>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 capitalize pt-1 font-medium">
                Source: {selectedRegion.source.replace('_', ' ')}
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
