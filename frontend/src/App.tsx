import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { projectApi, materialApi, sampleApi } from './services/api';
import type {
  AppStep,
  BuildingRegion,
  EstimationResult,
  Material,
  MaterialAssignment,
  MeasurementConfig,
  Project,
} from './types';
import { StepIndicator } from './components/StepIndicator';
import { DashboardScreen } from './components/DashboardScreen';
import { UploadScreen } from './components/UploadScreen';
import { RegionEditorScreen } from './components/RegionEditorScreen';
import { MaterialSelectionScreen } from './components/MaterialSelectionScreen';
import { PreviewScreen, type RedesignMaskMode } from './components/PreviewScreen';
import { EstimationScreen } from './components/EstimationScreen';
import { ReportScreen } from './components/ReportScreen';
import { AnimatedBackground } from './components/AnimatedBackground';

export function App() {
  const [step, setStep] = useState<AppStep>('dashboard');
  const [projects, setProjects] = useState<Project[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [samples, setSamples] = useState<{ filename: string; name: string; url: string }[]>([]);

  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [regions, setRegions] = useState<BuildingRegion[]>([]);
  const [assignments, setAssignments] = useState<MaterialAssignment[]>([]);
  const [estimation, setEstimation] = useState<EstimationResult | null>(null);
  const [activeVersion, setActiveVersion] = useState<string>('Design 1');
  const [maskPreviewPath, setMaskPreviewPath] = useState<string | null>(null);
  const [maskMode, setMaskMode] = useState<RedesignMaskMode>('smart_surface');
  const [maskTolerance, setMaskTolerance] = useState<number>(0.55);
  const [aiConfigured, setAiConfigured] = useState<boolean>(false);
  const [aiProvider, setAiProvider] = useState<string>('none');
  const [visionConfigured, setVisionConfigured] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const refreshProjects = async () => {
    const list = await projectApi.list();
    setProjects(list);
  };

  useEffect(() => {
    refreshProjects();
    materialApi.list().then(setMaterials);
    sampleApi.list().then(setSamples);
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        setAiConfigured(Boolean(d?.ai_redesign_configured));
        const prov = d?.ai_redesign_provider || 'none';
        setAiProvider(prov);
        setVisionConfigured(Boolean(d?.gemini_vision_configured));
        if (prov === 'cloudflare_flux2') {
          setMaskMode('ai_inpaint');
        }
      })
      .catch(() => {});
  }, []);

  const handleCreateProject = async (name: string) => {
    const proj = await projectApi.create(name);
    setCurrentProject(proj);
    setRegions([]);
    setAssignments([]);
    setEstimation(null);
    setActiveVersion(proj.active_design_version || 'Design 1');
    await refreshProjects();
    setStep('upload');
    notify(`Project "${proj.name}" created!`);
  };

  const handleOpenProject = async (id: string) => {
    const data = await projectApi.get(id);
    setCurrentProject(data.project);
    setRegions(data.regions);
    setAssignments(data.assignments);
    setEstimation(data.latest_estimate);
    setActiveVersion(data.project.active_design_version || 'Design 1');

    if (!data.project.original_image_path) {
      setStep('upload');
    } else if (data.regions.length === 0) {
      setStep('regions');
    } else if (data.assignments.length === 0) {
      setStep('materials');
    } else {
      setStep('preview');
    }
  };

  const handleDeleteProject = async (id: string) => {
    await projectApi.delete(id);
    if (currentProject?.id === id) setCurrentProject(null);
    await refreshProjects();
    notify('Project deleted.');
  };

  const handleUploadFile = async (file: File) => {
    if (!currentProject) return;
    const res = await projectApi.uploadImage(file, currentProject.id);
    setCurrentProject(res.project);
    await refreshProjects();
    // Silently pre-warm Gemini Vision detection cache while user reviews the photo!
    projectApi.autoDetectRegions(currentProject.id).catch(() => {});
    notify('House image validated and uploaded!');
  };

  const handleSelectSample = async (filename: string) => {
    if (!currentProject) return;
    const res = await projectApi.useSample(currentProject.id, filename);
    setCurrentProject(res.project);
    await refreshProjects();
    // Silently pre-warm Gemini Vision detection cache while user reviews the photo!
    projectApi.autoDetectRegions(currentProject.id).catch(() => {});
    notify('Sample house loaded!');
  };

  const handleAutoDetect = async () => {
    if (!currentProject) return [];
    const { proposals, engine } = await projectApi.autoDetectRegions(currentProject.id);
    const label = engine === 'gemini_vision' ? 'Gemini Vision AI' : 'Local CV';
    notify(`${label} detected ${proposals.length} building regions. Review & adjust as needed.`);
    return proposals;
  };

  const handleMagicWand = async (x: number, y: number, tolerance = 0.28) => {
    if (!currentProject) return [];
    try {
      const pts = await projectApi.magicWand(currentProject.id, x, y, tolerance);
      notify('Surface polygon snapped! Adjust type or drag corners to refine.');
      return pts;
    } catch (err: any) {
      notify(err?.response?.data?.detail || 'Could not isolate a surface there. Try adjusting Snap.');
      return [];
    }
  };

  const handleSaveRegions = async (updated: BuildingRegion[]) => {
    if (!currentProject) return;
    const saved = await projectApi.saveRegions(currentProject.id, updated);
    setRegions(saved);
    notify('Building regions & masks saved.');
  };

  const handleAssignMaterial = async (regionId: string, materialId: string) => {
    if (!currentProject) return;
    const next = assignments.filter(
      (a) => !(a.region_id === regionId && a.design_version === activeVersion)
    );
    const mat = materials.find((m) => m.id === materialId);
    const newAsg: MaterialAssignment = {
      region_id: regionId,
      material_id: materialId,
      design_version: activeVersion,
      material_rate_override: mat?.material_rate,
      labour_rate_override: mat?.labour_rate,
      coverage_override: mat?.coverage,
      wastage_pct_override: mat?.wastage_pct,
      coats_override: mat?.default_coats,
    };
    const merged = [...next, newAsg];
    setAssignments(merged);
    await projectApi.saveAssignments(
      currentProject.id,
      activeVersion,
      merged.filter((a) => a.design_version === activeVersion)
    );
  };

  const handleCreateVersion = async (version: string) => {
    if (!currentProject) return;
    const updatedVersions = [...currentProject.design_versions, version];
    const updatedProj = await projectApi.update(currentProject.id, {
      design_versions: updatedVersions,
      active_design_version: version,
    });
    setCurrentProject(updatedProj);
    setActiveVersion(version);
    notify(`Created ${version}`);
  };

  const handleChangeVersion = async (version: string) => {
    if (!currentProject) return;
    setActiveVersion(version);
    const updatedProj = await projectApi.update(currentProject.id, {
      active_design_version: version,
    });
    setCurrentProject(updatedProj);
  };

  const handleGeneratePreview = async (
    modeOverride?: RedesignMaskMode,
    toleranceOverride?: number
  ) => {
    if (!currentProject) return;
    const useMode = modeOverride ?? maskMode;
    const useTol = toleranceOverride ?? maskTolerance;
    await projectApi.saveAssignments(
      currentProject.id,
      activeVersion,
      assignments.filter((a) => a.design_version === activeVersion)
    );
    const res = await projectApi.generateRedesign(currentProject.id, activeVersion, useMode, useTol);
    setCurrentProject((prev) =>
      prev
        ? {
            ...prev,
            redesigned_images: {
              ...prev.redesigned_images,
              [activeVersion]: res.redesigned_image_path,
            },
          }
        : prev
    );
    setMaskPreviewPath(res.mask_preview_path || null);
    setStep('preview');
    notify(
      res.mode_used === 'ai_inpaint'
        ? 'Photorealistic FLUX.2 renovation preview generated!'
        : 'Surface-aware renovation preview generated!'
    );
  };

  const handleOpenEstimation = async () => {
    if (!currentProject) return;
    const est = await projectApi.runEstimation(currentProject.id, activeVersion);
    setEstimation(est);
    setStep('estimation');
  };

  const handleUpdateCalibration = async (
    config: MeasurementConfig,
    regionMeasurements: Record<string, any>
  ) => {
    if (!currentProject) return;
    await projectApi.saveMeasurements(currentProject.id, config, regionMeasurements);
    setCurrentProject((prev) => (prev ? { ...prev, measurement_config: config } : prev));
    const est = await projectApi.runEstimation(currentProject.id, activeVersion);
    setEstimation(est);
    notify('Area calibration & estimates updated!');
  };

  const handleUpdateAssignmentRates = async (versionAssignments: MaterialAssignment[]) => {
    if (!currentProject) return;
    await projectApi.saveAssignments(currentProject.id, activeVersion, versionAssignments);
    const est = await projectApi.runEstimation(currentProject.id, activeVersion);
    setEstimation(est);
    notify('Rates updated & cost recalculated!');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)] studio-backdrop">
      <AnimatedBackground />
      <StepIndicator
        currentStep={step}
        onSelectStep={(s) => {
          if (s === 'estimation') {
            handleOpenEstimation();
          } else {
            setStep(s);
          }
        }}
        hasProject={!!currentProject}
        hasImage={!!currentProject?.original_image_path}
        hasRegions={regions.length > 0}
        projectName={currentProject?.name}
        visionConfigured={visionConfigured}
        aiProvider={aiProvider}
      />

      <main
        key={step}
        className="relative z-10 flex-1 min-w-0 w-full px-4 sm:px-8 lg:px-12 xl:px-14 pt-8 sm:pt-10 pb-28 sm:pb-32 animate-step-enter"
      >
        {step === 'dashboard' && (
          <DashboardScreen
            projects={projects}
            onCreateProject={handleCreateProject}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
          />
        )}

        {step === 'upload' && currentProject && (
          <UploadScreen
            project={currentProject}
            samples={samples}
            onUploadFile={handleUploadFile}
            onSelectSample={handleSelectSample}
            onContinue={() => setStep('regions')}
          />
        )}

        {step === 'regions' && currentProject && (
          <RegionEditorScreen
            project={currentProject}
            regions={regions}
            onAutoDetect={handleAutoDetect}
            onMagicWand={handleMagicWand}
            onSaveRegions={handleSaveRegions}
            onContinue={() => setStep('materials')}
          />
        )}

        {step === 'materials' && currentProject && (
          <MaterialSelectionScreen
            project={currentProject}
            regions={regions}
            materials={materials}
            assignments={assignments}
            activeVersion={activeVersion}
            onChangeVersion={handleChangeVersion}
            onCreateVersion={handleCreateVersion}
            onAssignMaterial={handleAssignMaterial}
            onGeneratePreview={handleGeneratePreview}
          />
        )}

        {step === 'preview' && currentProject && (
          <PreviewScreen
            project={currentProject}
            regions={regions}
            materials={materials}
            assignments={assignments}
            activeVersion={activeVersion}
            maskPreviewPath={maskPreviewPath}
            maskMode={maskMode}
            maskTolerance={maskTolerance}
            aiConfigured={aiConfigured}
            aiProvider={aiProvider}
            onChangeMaskMode={setMaskMode}
            onChangeMaskTolerance={setMaskTolerance}
            onChangeVersion={handleChangeVersion}
            onRegenerate={handleGeneratePreview}
            onBackToMaterials={() => setStep('materials')}
            onContinueToEstimation={handleOpenEstimation}
          />
        )}

        {step === 'estimation' && currentProject && (
          <EstimationScreen
            project={currentProject}
            regions={regions}
            assignments={assignments}
            estimation={estimation}
            activeVersion={activeVersion}
            onUpdateCalibration={handleUpdateCalibration}
            onUpdateAssignmentRates={handleUpdateAssignmentRates}
            onContinueToReport={() => setStep('report')}
          />
        )}

        {step === 'report' && currentProject && (
          <ReportScreen
            project={currentProject}
            estimation={estimation}
            activeVersion={activeVersion}
          />
        )}
      </main>

      {toast && (
        <div
          className="fixed bottom-20 left-1/2 -translate-x-1/2 sm:translate-x-0 sm:left-auto sm:right-6 obsidian-glass text-[var(--ink)] px-4 py-2.5 rounded-full border border-[var(--line-strong)] text-xs font-medium z-50 animate-toast-enter flex items-center gap-2 whitespace-nowrap"
          style={{ boxShadow: 'var(--shadow-dock)' }}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
