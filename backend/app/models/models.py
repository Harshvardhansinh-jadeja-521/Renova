from datetime import datetime, timezone
from sqlalchemy import Column, String, Float, Integer, Boolean, DateTime, ForeignKey, Text, JSON
from sqlalchemy.orm import relationship
from app.database import Base


class Project(Base):
    __tablename__ = "projects"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    status = Column(String, default="draft")  # draft, regions_mapped, designed, estimated, completed
    original_image_path = Column(String, nullable=True)
    image_width = Column(Integer, nullable=True)
    image_height = Column(Integer, nullable=True)
    quality_status = Column(JSON, nullable=True)
    active_design_version = Column(String, default="Design 1")
    design_versions = Column(JSON, default=lambda: ["Design 1"])
    redesigned_images = Column(JSON, default=dict)  # { "Design 1": "/generated/..." }
    measurement_config = Column(JSON, default=lambda: {
        "reference_type": "standard_door",
        "reference_label": "Standard Entrance Door Width",
        "reference_real_ft": 3.0,
        "reference_pixel_length": 0.0,
        "pixel_to_ft": 0.025,
        "confidence": "Assumption-based estimate",
        "default_wall_height_ft": 11.0,
        "default_balcony_height_ft": 3.5,
        "default_pillar_depth_ft": 1.5,
    })
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    regions = relationship("Region", back_populates="project", cascade="all, delete-orphan")
    assignments = relationship("MaterialAssignment", back_populates="project", cascade="all, delete-orphan")
    estimates = relationship("Estimate", back_populates="project", cascade="all, delete-orphan")


class Region(Base):
    __tablename__ = "regions"

    id = Column(String, primary_key=True, index=True)
    project_id = Column(String, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    label = Column(String, nullable=False)  # e.g. "Main Wall", "Balcony 1"
    region_type = Column(String, nullable=False)  # main_wall, window, balcony, pillar, parapet_wall, gate_area, roof_edge
    points = Column(JSON, nullable=False)  # List of [x, y] normalized 0..1 or pixel coords
    mask_path = Column(String, nullable=True)
    is_excluded = Column(Boolean, default=False)
    is_confirmed = Column(Boolean, default=True)
    source = Column(String, default="manual")  # manual, cv_assisted, ai_assisted
    measurement_data = Column(JSON, nullable=True)  # width_ft, height_ft, depth_ft, exposed_sides, manual_area, confidence

    project = relationship("Project", back_populates="regions")
    assignments = relationship("MaterialAssignment", back_populates="region", cascade="all, delete-orphan")


class Material(Base):
    __tablename__ = "materials"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    category = Column(String, nullable=False)  # Paint, Stone Cladding, Tiles, Texture Finish, Glass Railing, Metal Railing, Panels
    description = Column(Text, nullable=False)
    unit = Column(String, nullable=False)  # Litre, sq. ft., Running ft., Panel
    coverage = Column(Float, nullable=False, default=1.0)  # e.g. 100 sq.ft/litre or 1 sq.ft/sq.ft
    default_coats = Column(Integer, default=1)
    tile_width_ft = Column(Float, nullable=True)
    tile_height_ft = Column(Float, nullable=True)
    material_rate = Column(Float, nullable=False)
    labour_rate = Column(Float, nullable=False)
    labour_method = Column(String, default="area")  # area or quantity
    wastage_pct = Column(Float, default=10.0)
    color_hex = Column(String, default="#E8DFD1")
    texture_type = Column(String, default="paint")  # paint, stone, tile, texture, glass, metal, panel
    suitable_regions = Column(JSON, default=list)
    durability = Column(String, default="8-12 years")
    maintenance = Column(String, default="Low; periodic washing")


class MaterialAssignment(Base):
    __tablename__ = "material_assignments"

    id = Column(String, primary_key=True, index=True)
    project_id = Column(String, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    region_id = Column(String, ForeignKey("regions.id", ondelete="CASCADE"), nullable=False)
    material_id = Column(String, ForeignKey("materials.id"), nullable=False)
    design_version = Column(String, default="Design 1", nullable=False)

    # Rate & parameter snapshots so catalogue edits don't silently alter saved projects
    material_rate_override = Column(Float, nullable=True)
    labour_rate_override = Column(Float, nullable=True)
    coverage_override = Column(Float, nullable=True)
    wastage_pct_override = Column(Float, nullable=True)
    coats_override = Column(Integer, nullable=True)

    project = relationship("Project", back_populates="assignments")
    region = relationship("Region", back_populates="assignments")
    material = relationship("Material")


class Estimate(Base):
    __tablename__ = "estimates"

    id = Column(String, primary_key=True, index=True)
    project_id = Column(String, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    design_version = Column(String, default="Design 1", nullable=False)
    total_area_sqft = Column(Float, default=0.0)
    total_railing_ft = Column(Float, default=0.0)
    total_material_cost = Column(Float, default=0.0)
    total_labour_cost = Column(Float, default=0.0)
    grand_total = Column(Float, default=0.0)
    breakdown = Column(JSON, default=dict)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    project = relationship("Project", back_populates="estimates")
