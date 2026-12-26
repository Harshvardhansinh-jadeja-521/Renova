export type RegionType =
  | 'main_wall'
  | 'window'
  | 'balcony'
  | 'pillar'
  | 'parapet_wall'
  | 'gate_area'
  | 'roof_edge';

export interface RegionMeasurementData {
  width_ft?: number | null;
  height_ft?: number | null;
  depth_ft?: number | null;
  exposed_sides?: number | null;
  manual_area_sqft?: number | null;
  confidence?: string;
}

export interface BuildingRegion {
  id: string;
  label: string;
  region_type: RegionType;
  points: number[][]; // [[x, y], ...] normalized 0..1
  mask_path?: string | null;
  is_excluded: boolean;
  is_confirmed: boolean;
  source: string;
  measurement_data?: RegionMeasurementData | null;
}

export interface Material {
  id: string;
  name: string;
  category: string;
  description: string;
  unit: string;
  coverage: number;
  default_coats: number;
  tile_width_ft?: number | null;
  tile_height_ft?: number | null;
  material_rate: number;
  labour_rate: number;
  labour_method: string;
  wastage_pct: number;
  color_hex: string;
  texture_type: string;
  suitable_regions: string[];
  durability: string;
  maintenance: string;
}

export interface MaterialAssignment {
  id?: string;
  region_id: string;
  material_id: string;
  design_version: string;
  material_rate_override?: number | null;
  labour_rate_override?: number | null;
  coverage_override?: number | null;
  wastage_pct_override?: number | null;
  coats_override?: number | null;
}

export interface QualityStatus {
  valid: boolean;
  status: 'good' | 'warning';
  message: string;
  warnings: string[];
  brightness: number;
  sharpness: number;
  resolution: string;
}

export interface MeasurementConfig {
  reference_type: string;
  reference_label: string;
  reference_real_ft: number;
  reference_pixel_length: number;
  pixel_to_ft: number;
  confidence: string;
  default_wall_height_ft?: number;
  default_balcony_height_ft?: number;
  default_pillar_depth_ft?: number;
}

export interface Project {
  id: string;
  name: string;
  status: string;
  original_image_path?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  quality_status?: QualityStatus | null;
  active_design_version: string;
  design_versions: string[];
  redesigned_images: Record<string, string>;
  measurement_config: MeasurementConfig;
  created_at: string;
  updated_at: string;
}

export interface LineItemEstimate {
  region_id: string;
  section_name: string;
  region_type: string;
  material_id: string;
  material_name: string;
  category: string;
  area_sqft: number;
  length_ft: number;
  applicable_measure: number;
  measure_unit: string;
  coats: number;
  coverage: number;
  wastage_pct: number;
  base_quantity: number;
  wastage_quantity: number;
  final_quantity: number;
  unit: string;
  material_rate: number;
  material_cost: number;
  labour_rate: number;
  labour_unit: string;
  labour_cost: number;
  total_cost: number;
  confidence: string;
}

export interface RegionAreaInfo {
  region_id: string;
  label: string;
  region_type: string;
  is_excluded: boolean;
  width_ft: number;
  height_ft: number;
  gross_area_sqft: number;
  deducted_openings_sqft: number;
  net_area_sqft: number;
  length_ft: number;
  confidence: string;
  measurement_method: string;
}

export interface EstimationResult {
  design_version?: string;
  line_items: LineItemEstimate[];
  category_totals: {
    category: string;
    material_cost: number;
    labour_cost: number;
    total_cost: number;
    area_or_length: number;
    measure_unit: string;
  }[];
  region_areas: RegionAreaInfo[];
  summary: {
    total_area_sqft: number;
    total_railing_ft: number;
    total_material_cost: number;
    total_labour_cost: number;
    grand_total: number;
  };
}

export type AppStep =
  | 'dashboard'
  | 'upload'
  | 'regions'
  | 'materials'
  | 'preview'
  | 'estimation'
  | 'report';
