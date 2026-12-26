from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    status: Optional[str] = None
    active_design_version: Optional[str] = None
    design_versions: Optional[List[str]] = None
    measurement_config: Optional[Dict[str, Any]] = None


class RegionInput(BaseModel):
    id: Optional[str] = None
    label: str
    region_type: str
    points: List[List[float]]  # [[x, y], ...] normalized 0..1
    is_excluded: bool = False
    is_confirmed: bool = True
    source: str = "manual"
    measurement_data: Optional[Dict[str, Any]] = None


class RegionsBatchRequest(BaseModel):
    regions: List[RegionInput]


class MaterialSchema(BaseModel):
    id: str
    name: str
    category: str
    description: str
    unit: str
    coverage: float
    default_coats: int
    tile_width_ft: Optional[float] = None
    tile_height_ft: Optional[float] = None
    material_rate: float
    labour_rate: float
    labour_method: str
    wastage_pct: float
    color_hex: str
    texture_type: str
    suitable_regions: List[str]
    durability: str
    maintenance: str

    class Config:
        from_attributes = True


class MaterialUpdate(BaseModel):
    material_rate: Optional[float] = Field(None, ge=0)
    labour_rate: Optional[float] = Field(None, ge=0)
    coverage: Optional[float] = Field(None, gt=0)
    wastage_pct: Optional[float] = Field(None, ge=0, le=100)


class AssignmentInput(BaseModel):
    region_id: str
    material_id: str
    design_version: str = "Design 1"
    material_rate_override: Optional[float] = Field(None, ge=0)
    labour_rate_override: Optional[float] = Field(None, ge=0)
    coverage_override: Optional[float] = Field(None, gt=0)
    wastage_pct_override: Optional[float] = Field(None, ge=0, le=100)
    coats_override: Optional[int] = Field(None, ge=1, le=5)


class AssignmentsBatchRequest(BaseModel):
    design_version: str = "Design 1"
    assignments: List[AssignmentInput]


class MeasurementUpdateRequest(BaseModel):
    measurement_config: Dict[str, Any]
    region_measurements: Dict[str, Dict[str, Any]] = Field(default_factory=dict)


class EstimationStandaloneItem(BaseModel):
    section_name: str
    region_type: str
    area_sqft: Optional[float] = 0.0
    length_ft: Optional[float] = 0.0
    material_id: str
    coats: Optional[int] = None
    coverage: Optional[float] = None
    wastage_pct: Optional[float] = None
    material_rate: Optional[float] = None
    labour_rate: Optional[float] = None


class EstimationStandaloneRequest(BaseModel):
    items: List[EstimationStandaloneItem]


class RedesignRequest(BaseModel):
    design_version: str = "Design 1"
    mode: str = "smart_surface"  # smart_surface, silhouette, exact_polygon, or ai_inpaint
    tolerance: float = Field(0.55, ge=0.05, le=1.0)


class MagicWandRequest(BaseModel):
    x: float = Field(..., ge=0.0, le=1.0)
    y: float = Field(..., ge=0.0, le=1.0)
    tolerance: float = Field(0.28, ge=0.05, le=1.0)


class ProjectOut(BaseModel):
    id: str
    name: str
    status: str
    original_image_path: Optional[str] = None
    image_width: Optional[int] = None
    image_height: Optional[int] = None
    quality_status: Optional[Dict[str, Any]] = None
    active_design_version: str
    design_versions: List[str]
    redesigned_images: Dict[str, str]
    measurement_config: Dict[str, Any]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
