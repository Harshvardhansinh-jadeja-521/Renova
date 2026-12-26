import axios from 'axios';
import type {
  Project,
  BuildingRegion,
  Material,
  MaterialAssignment,
  EstimationResult,
  MeasurementConfig,
} from '../types';

const api = axios.create({
  baseURL: '/api',
});

export const projectApi = {
  list: async (): Promise<Project[]> => {
    const { data } = await api.get('/projects');
    return data;
  },
  create: async (name: string): Promise<Project> => {
    const { data } = await api.post('/projects', { name });
    return data;
  },
  get: async (id: string) => {
    const { data } = await api.get(`/projects/${id}`);
    return data as {
      project: Project;
      regions: BuildingRegion[];
      assignments: MaterialAssignment[];
      latest_estimate: EstimationResult | null;
    };
  },
  update: async (id: string, payload: Partial<Project>): Promise<Project> => {
    const { data } = await api.put(`/projects/${id}`, payload);
    return data;
  },
  delete: async (id: string) => {
    const { data } = await api.delete(`/projects/${id}`);
    return data;
  },
  uploadImage: async (file: File, projectId?: string, projectName?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (projectId) form.append('project_id', projectId);
    if (projectName) form.append('project_name', projectName);
    const { data } = await api.post('/projects/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
  useSample: async (projectId: string, sampleName: string) => {
    const { data } = await api.post(`/projects/${projectId}/use-sample`, null, {
      params: { sample_name: sampleName },
    });
    return data;
  },
  autoDetectRegions: async (
    projectId: string
  ): Promise<{ proposals: BuildingRegion[]; engine: string }> => {
    const { data } = await api.post(`/projects/${projectId}/auto-detect`);
    return { proposals: data.proposals, engine: data.engine || 'local_cv' };
  },
  magicWand: async (projectId: string, x: number, y: number, tolerance = 0.28): Promise<number[][]> => {
    const { data } = await api.post(`/projects/${projectId}/magic-wand`, { x, y, tolerance });
    return data.points;
  },
  saveRegions: async (projectId: string, regions: BuildingRegion[]): Promise<BuildingRegion[]> => {
    const { data } = await api.post(`/projects/${projectId}/regions`, { regions });
    return data.regions;
  },
  saveAssignments: async (
    projectId: string,
    designVersion: string,
    assignments: MaterialAssignment[]
  ) => {
    const { data } = await api.post(`/projects/${projectId}/assignments`, {
      design_version: designVersion,
      assignments,
    });
    return data;
  },
  generateRedesign: async (
    projectId: string,
    designVersion: string,
    mode: string = 'smart_surface',
    tolerance: number = 0.55
  ) => {
    const { data } = await api.post(`/projects/${projectId}/redesign`, {
      design_version: designVersion,
      mode,
      tolerance,
    });
    return data as {
      design_version: string;
      redesigned_image_path: string;
      mask_preview_path?: string | null;
      mode_used: string;
      ai_configured?: boolean;
      disclaimer?: string;
    };
  },
  saveMeasurements: async (
    projectId: string,
    measurementConfig: MeasurementConfig,
    regionMeasurements: Record<string, any>
  ) => {
    const { data } = await api.post(`/projects/${projectId}/measurements`, {
      measurement_config: measurementConfig,
      region_measurements: regionMeasurements,
    });
    return data;
  },
  runEstimation: async (projectId: string, designVersion?: string): Promise<EstimationResult> => {
    const { data } = await api.post(`/projects/${projectId}/estimation`, null, {
      params: designVersion ? { design_version: designVersion } : undefined,
    });
    return data;
  },
  getReportUrl: (projectId: string, designVersion?: string) => {
    const q = designVersion ? `?design_version=${encodeURIComponent(designVersion)}` : '';
    return `/api/projects/${projectId}/report${q}`;
  },
};

export const materialApi = {
  list: async (category?: string): Promise<Material[]> => {
    const { data } = await api.get('/materials', {
      params: category && category !== 'All' ? { category } : undefined,
    });
    return data;
  },
};

export const sampleApi = {
  list: async () => {
    const { data } = await api.get('/samples');
    return data.samples as { filename: string; name: string; url: string }[];
  },
};
