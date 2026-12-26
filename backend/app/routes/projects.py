import os
import uuid
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import Project, Region, Material, MaterialAssignment, Estimate
from app.schemas.schemas import (
    ProjectCreate,
    ProjectUpdate,
    ProjectOut,
    RegionsBatchRequest,
    AssignmentsBatchRequest,
    MeasurementUpdateRequest,
    RedesignRequest,
    MagicWandRequest,
)
from app.services.image_service import (
    validate_and_save_upload,
    save_region_mask,
    auto_detect_regions,
    magic_wand_segment,
    generate_redesign_image,
    UPLOAD_DIR,
    GENERATED_DIR,
)
from app.services.ai_redesign_service import (
    is_ai_redesign_configured,
    is_cloudflare_configured,
    generate_ai_redesign_cloudflare,
    generate_ai_redesign_gemini,
)
from app.services.ai_detection_service import (
    is_ai_detection_configured,
    detect_regions_with_gemini,
)
from app.services.estimation_service import estimate_region_areas, calculate_cost_breakdown
from app.services.report_service import generate_pdf_report

router = APIRouter(prefix="/api/projects", tags=["Projects"])


def _project_or_404(project_id: str, db: Session) -> Project:
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    return proj


def _disk_path_from_url(url_path: str | None) -> str | None:
    if not url_path:
        return None
    clean = url_path.lstrip("/")
    return clean


@router.post("", response_model=ProjectOut)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)):
    proj = Project(
        id=f"proj_{uuid.uuid4().hex[:10]}",
        name=payload.name.strip(),
        status="draft",
    )
    db.add(proj)
    db.commit()
    db.refresh(proj)
    return proj


@router.get("", response_model=List[ProjectOut])
def list_projects(db: Session = Depends(get_db)):
    return db.query(Project).order_by(Project.updated_at.desc()).all()


@router.post("/upload")
async def upload_project_image(
    file: UploadFile = File(...),
    project_id: str = Form(None),
    project_name: str = Form("Untitled Renovation"),
    db: Session = Depends(get_db),
):
    if project_id:
        proj = _project_or_404(project_id, db)
    else:
        proj = Project(id=f"proj_{uuid.uuid4().hex[:10]}", name=project_name.strip() or "Untitled Renovation")
        db.add(proj)
        db.flush()

    file_bytes = await file.read()
    try:
        info = validate_and_save_upload(file_bytes, file.filename or "house.jpg", proj.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    proj.original_image_path = info["image_path"]
    proj.image_width = info["width"]
    proj.image_height = info["height"]
    proj.quality_status = info["quality_status"]
    if proj.status == "draft":
        proj.status = "image_uploaded"
    db.commit()
    db.refresh(proj)

    return {
        "project": ProjectOut.model_validate(proj),
        "quality_status": info["quality_status"],
    }


@router.post("/{project_id}/use-sample")
def use_sample_image(project_id: str, sample_name: str = "modern_villa.png", db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    sample_path = os.path.join("..", "sample_data", sample_name)
    if not os.path.exists(sample_path):
        raise HTTPException(status_code=404, detail=f"Sample image '{sample_name}' not found")

    with open(sample_path, "rb") as f:
        file_bytes = f.read()

    info = validate_and_save_upload(file_bytes, sample_name, proj.id)
    proj.original_image_path = info["image_path"]
    proj.image_width = info["width"]
    proj.image_height = info["height"]
    proj.quality_status = info["quality_status"]
    proj.status = "image_uploaded"
    db.commit()
    db.refresh(proj)
    return {"project": ProjectOut.model_validate(proj), "quality_status": info["quality_status"]}


@router.get("/{project_id}")
def get_project_details(project_id: str, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    regions = db.query(Region).filter(Region.project_id == project_id).all()
    assignments = db.query(MaterialAssignment).filter(MaterialAssignment.project_id == project_id).all()
    latest_estimate = (
        db.query(Estimate)
        .filter(Estimate.project_id == project_id, Estimate.design_version == proj.active_design_version)
        .order_by(Estimate.created_at.desc())
        .first()
    )

    return {
        "project": ProjectOut.model_validate(proj),
        "regions": [
            {
                "id": r.id,
                "project_id": r.project_id,
                "label": r.label,
                "region_type": r.region_type,
                "points": r.points,
                "mask_path": r.mask_path,
                "is_excluded": r.is_excluded,
                "is_confirmed": r.is_confirmed,
                "source": r.source,
                "measurement_data": r.measurement_data,
            }
            for r in regions
        ],
        "assignments": [
            {
                "id": a.id,
                "region_id": a.region_id,
                "material_id": a.material_id,
                "design_version": a.design_version,
                "material_rate_override": a.material_rate_override,
                "labour_rate_override": a.labour_rate_override,
                "coverage_override": a.coverage_override,
                "wastage_pct_override": a.wastage_pct_override,
                "coats_override": a.coats_override,
            }
            for a in assignments
        ],
        "latest_estimate": latest_estimate.breakdown if latest_estimate else None,
    }


@router.put("/{project_id}", response_model=ProjectOut)
def update_project(project_id: str, payload: ProjectUpdate, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    if payload.name is not None:
        proj.name = payload.name.strip()
    if payload.status is not None:
        proj.status = payload.status
    if payload.active_design_version is not None:
        proj.active_design_version = payload.active_design_version
    if payload.design_versions is not None:
        proj.design_versions = payload.design_versions
    if payload.measurement_config is not None:
        proj.measurement_config = payload.measurement_config
    db.commit()
    db.refresh(proj)
    return proj


@router.delete("/{project_id}")
def delete_project(project_id: str, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    db.delete(proj)
    db.commit()
    return {"deleted": True, "id": project_id}


@router.post("/{project_id}/auto-detect")
async def auto_detect_project_regions(project_id: str, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    disk_path = _disk_path_from_url(proj.original_image_path)
    if not disk_path or not os.path.exists(disk_path):
        raise HTTPException(status_code=400, detail="Please upload a house image first.")

    if is_ai_detection_configured():
        ai_proposals = await detect_regions_with_gemini(disk_path)
        if ai_proposals:
            return {"proposals": ai_proposals, "engine": "gemini_vision"}

    proposals = auto_detect_regions(disk_path)
    return {"proposals": proposals, "engine": "local_cv"}


@router.post("/{project_id}/magic-wand")
def magic_wand_select_region(project_id: str, payload: MagicWandRequest, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    disk_path = _disk_path_from_url(proj.original_image_path)
    if not disk_path or not os.path.exists(disk_path):
        raise HTTPException(status_code=400, detail="Please upload a house image first.")
    points = magic_wand_segment(disk_path, payload.x, payload.y, payload.tolerance)
    if len(points) < 3:
        raise HTTPException(status_code=422, detail="Could not isolate a distinct surface at that point. Try adjusting tolerance or drawing a polygon.")
    return {"points": points}


@router.post("/{project_id}/regions")
def save_regions(project_id: str, payload: RegionsBatchRequest, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    img_w = proj.image_width or 1000
    img_h = proj.image_height or 700

    # Replace regions for this project cleanly while preserving IDs where provided
    existing_map = {r.id: r for r in db.query(Region).filter(Region.project_id == project_id).all()}
    incoming_ids = set()

    saved_regions = []
    for item in payload.regions:
        if len(item.points) < 3:
            continue
        rid = item.id or f"reg_{uuid.uuid4().hex[:8]}"
        incoming_ids.add(rid)
        mask_url = save_region_mask(project_id, rid, item.points, img_w, img_h)

        if rid in existing_map:
            reg = existing_map[rid]
            reg.label = item.label
            reg.region_type = item.region_type
            reg.points = item.points
            reg.mask_path = mask_url
            reg.is_excluded = item.is_excluded
            reg.is_confirmed = item.is_confirmed
            reg.source = item.source
            if item.measurement_data is not None:
                reg.measurement_data = item.measurement_data
        else:
            reg = Region(
                id=rid,
                project_id=project_id,
                label=item.label,
                region_type=item.region_type,
                points=item.points,
                mask_path=mask_url,
                is_excluded=item.is_excluded,
                is_confirmed=item.is_confirmed,
                source=item.source,
                measurement_data=item.measurement_data,
            )
            db.add(reg)
        saved_regions.append(reg)

    # Remove deleted regions
    for old_id, old_reg in existing_map.items():
        if old_id not in incoming_ids:
            db.delete(old_reg)

    proj.status = "regions_mapped"
    db.commit()

    return {
        "regions": [
            {
                "id": r.id,
                "label": r.label,
                "region_type": r.region_type,
                "points": r.points,
                "mask_path": r.mask_path,
                "is_excluded": r.is_excluded,
                "is_confirmed": r.is_confirmed,
                "source": r.source,
                "measurement_data": r.measurement_data,
            }
            for r in saved_regions
        ]
    }


@router.get("/{project_id}/regions")
def get_regions(project_id: str, db: Session = Depends(get_db)):
    _project_or_404(project_id, db)
    regions = db.query(Region).filter(Region.project_id == project_id).all()
    return {
        "regions": [
            {
                "id": r.id,
                "label": r.label,
                "region_type": r.region_type,
                "points": r.points,
                "mask_path": r.mask_path,
                "is_excluded": r.is_excluded,
                "is_confirmed": r.is_confirmed,
                "source": r.source,
                "measurement_data": r.measurement_data,
            }
            for r in regions
        ]
    }


@router.post("/{project_id}/assignments")
def save_assignments(project_id: str, payload: AssignmentsBatchRequest, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    version = payload.design_version

    # Ensure design_version is tracked in project
    versions = list(proj.design_versions or ["Design 1"])
    if version not in versions:
        versions.append(version)
        proj.design_versions = versions
    proj.active_design_version = version

    # Clear existing assignments for this design_version and replace
    db.query(MaterialAssignment).filter(
        MaterialAssignment.project_id == project_id,
        MaterialAssignment.design_version == version,
    ).delete()

    created = []
    for item in payload.assignments:
        mat = db.query(Material).filter(Material.id == item.material_id).first()
        if not mat:
            raise HTTPException(status_code=404, detail=f"Material '{item.material_id}' not found")
        a = MaterialAssignment(
            id=f"asg_{uuid.uuid4().hex[:8]}",
            project_id=project_id,
            region_id=item.region_id,
            material_id=item.material_id,
            design_version=version,
            material_rate_override=item.material_rate_override if item.material_rate_override is not None else mat.material_rate,
            labour_rate_override=item.labour_rate_override if item.labour_rate_override is not None else mat.labour_rate,
            coverage_override=item.coverage_override if item.coverage_override is not None else mat.coverage,
            wastage_pct_override=item.wastage_pct_override if item.wastage_pct_override is not None else mat.wastage_pct,
            coats_override=item.coats_override if item.coats_override is not None else mat.default_coats,
        )
        db.add(a)
        created.append(a)

    proj.status = "designed"
    db.commit()
    return {"design_version": version, "count": len(created)}


@router.get("/{project_id}/assignments")
def get_assignments(project_id: str, design_version: str = None, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    q = db.query(MaterialAssignment).filter(MaterialAssignment.project_id == project_id)
    if design_version:
        q = q.filter(MaterialAssignment.design_version == design_version)
    rows = q.all()
    return {
        "assignments": [
            {
                "id": a.id,
                "region_id": a.region_id,
                "material_id": a.material_id,
                "design_version": a.design_version,
                "material_rate_override": a.material_rate_override,
                "labour_rate_override": a.labour_rate_override,
                "coverage_override": a.coverage_override,
                "wastage_pct_override": a.wastage_pct_override,
                "coats_override": a.coats_override,
            }
            for a in rows
        ]
    }


@router.post("/{project_id}/redesign")
async def generate_project_redesign(project_id: str, payload: RedesignRequest, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    disk_path = _disk_path_from_url(proj.original_image_path)
    if not disk_path or not os.path.exists(disk_path):
        raise HTTPException(status_code=400, detail="Original house image not found.")

    regions = db.query(Region).filter(Region.project_id == project_id).all()
    assignments = (
        db.query(MaterialAssignment)
        .filter(
            MaterialAssignment.project_id == project_id,
            MaterialAssignment.design_version == payload.design_version,
        )
        .all()
    )

    assignments_by_region: Dict[str, Dict[str, Any]] = {}
    for a in assignments:
        mat = a.material
        if mat:
            assignments_by_region[a.region_id] = {
                "id": mat.id,
                "name": mat.name,
                "category": mat.category,
                "color_hex": mat.color_hex,
                "texture_type": mat.texture_type,
            }

    reg_dicts = [
        {
            "id": r.id,
            "label": r.label,
            "region_type": r.region_type,
            "points": r.points,
            "is_excluded": r.is_excluded,
        }
        for r in regions
    ]

    mode_used = payload.mode
    if mode_used not in ("smart_surface", "silhouette", "exact_polygon", "ai_inpaint"):
        mode_used = "smart_surface"

    mask_preview_path = None
    disclaimer = (
        "Surface-aware preview: automatically protects sky, trees, open grilles, and windows while preserving original lighting."
    )

    if mode_used == "ai_inpaint" and is_ai_redesign_configured():
        ai_url = None
        provider_label = "AI"
        if is_cloudflare_configured():
            provider_label = "Cloudflare FLUX.2"
            ai_url = await generate_ai_redesign_cloudflare(
                project_id=project_id,
                design_version=payload.design_version,
                disk_image_path=disk_path,
                regions=reg_dicts,
                assignments_by_region=assignments_by_region,
            )
        if not ai_url:
            provider_label = "Gemini Image"
            ai_url = await generate_ai_redesign_gemini(
                project_id=project_id,
                design_version=payload.design_version,
                disk_image_path=disk_path,
                regions=reg_dicts,
                assignments_by_region=assignments_by_region,
            )
        if ai_url:
            out_url = ai_url
            disclaimer = f"Photorealistic conceptual preview generated via {provider_label}. Verify geometry before construction."
        else:
            mode_used = "smart_surface"
            res = generate_redesign_image(
                project_id=project_id,
                design_version=payload.design_version,
                disk_image_path=disk_path,
                regions=reg_dicts,
                assignments_by_region=assignments_by_region,
                mask_mode="smart_surface",
                tolerance=payload.tolerance,
            )
            out_url = res["redesigned_image_path"]
            mask_preview_path = res["mask_preview_path"]
            disclaimer = "AI image-editing quota unavailable; fell back cleanly to surface-aware local rendering."
    else:
        if mode_used == "ai_inpaint":
            mode_used = "smart_surface"
        res = generate_redesign_image(
            project_id=project_id,
            design_version=payload.design_version,
            disk_image_path=disk_path,
            regions=reg_dicts,
            assignments_by_region=assignments_by_region,
            mask_mode=mode_used,
            tolerance=payload.tolerance,
        )
        out_url = res["redesigned_image_path"]
        mask_preview_path = res["mask_preview_path"]

    redesigned_map = dict(proj.redesigned_images or {})
    redesigned_map[payload.design_version] = out_url
    proj.redesigned_images = redesigned_map
    proj.active_design_version = payload.design_version
    proj.status = "designed"
    db.commit()

    return {
        "design_version": payload.design_version,
        "redesigned_image_path": out_url,
        "mask_preview_path": mask_preview_path,
        "mode_used": mode_used,
        "ai_configured": is_ai_redesign_configured(),
        "disclaimer": disclaimer,
    }


@router.post("/{project_id}/measurements")
def save_measurements(project_id: str, payload: MeasurementUpdateRequest, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    proj.measurement_config = payload.measurement_config

    regions = db.query(Region).filter(Region.project_id == project_id).all()
    for r in regions:
        if r.id in payload.region_measurements:
            r.measurement_data = payload.region_measurements[r.id]

    db.commit()
    return {"saved": True}


@router.post("/{project_id}/estimation")
def run_project_estimation(project_id: str, design_version: str = None, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    version = design_version or proj.active_design_version
    img_w = proj.image_width or 1000
    img_h = proj.image_height or 700

    regions = db.query(Region).filter(Region.project_id == project_id).all()
    reg_dicts = [
        {
            "id": r.id,
            "label": r.label,
            "region_type": r.region_type,
            "points": r.points,
            "is_excluded": r.is_excluded,
            "measurement_data": r.measurement_data,
        }
        for r in regions
    ]

    area_map = estimate_region_areas(
        regions=reg_dicts,
        img_w=img_w,
        img_h=img_h,
        measurement_config=proj.measurement_config or {},
    )

    assignments = (
        db.query(MaterialAssignment)
        .filter(
            MaterialAssignment.project_id == project_id,
            MaterialAssignment.design_version == version,
        )
        .all()
    )

    calc_items = []
    for a in assignments:
        r_info = area_map.get(a.region_id)
        mat = a.material
        if not r_info or not mat or r_info.get("is_excluded"):
            continue
        calc_items.append({
            "region_id": a.region_id,
            "section_name": r_info["label"],
            "region_type": r_info["region_type"],
            "area_sqft": r_info["net_area_sqft"],
            "length_ft": r_info["length_ft"],
            "material": {
                "id": mat.id,
                "name": mat.name,
                "category": mat.category,
                "unit": mat.unit,
                "coverage": mat.coverage,
                "default_coats": mat.default_coats,
                "tile_width_ft": mat.tile_width_ft,
                "tile_height_ft": mat.tile_height_ft,
                "material_rate": mat.material_rate,
                "labour_rate": mat.labour_rate,
                "labour_method": mat.labour_method,
                "wastage_pct": mat.wastage_pct,
            },
            "material_rate_override": a.material_rate_override,
            "labour_rate_override": a.labour_rate_override,
            "coverage_override": a.coverage_override,
            "wastage_pct_override": a.wastage_pct_override,
            "coats_override": a.coats_override,
            "confidence": r_info["confidence"],
        })

    breakdown = calculate_cost_breakdown(calc_items)
    breakdown["region_areas"] = list(area_map.values())
    breakdown["design_version"] = version

    # Persist estimate snapshot
    est = Estimate(
        id=f"est_{uuid.uuid4().hex[:8]}",
        project_id=project_id,
        design_version=version,
        total_area_sqft=breakdown["summary"]["total_area_sqft"],
        total_railing_ft=breakdown["summary"]["total_railing_ft"],
        total_material_cost=breakdown["summary"]["total_material_cost"],
        total_labour_cost=breakdown["summary"]["total_labour_cost"],
        grand_total=breakdown["summary"]["grand_total"],
        breakdown=breakdown,
    )
    db.add(est)
    proj.status = "estimated"
    db.commit()

    return breakdown


@router.get("/{project_id}/report")
def download_project_report(project_id: str, design_version: str = None, db: Session = Depends(get_db)):
    proj = _project_or_404(project_id, db)
    version = design_version or proj.active_design_version

    # Always run fresh estimation so report matches latest UI values
    estimation = run_project_estimation(project_id, version, db)
    regions = db.query(Region).filter(Region.project_id == project_id).all()

    orig_disk = _disk_path_from_url(proj.original_image_path) or ""
    redesign_url = (proj.redesigned_images or {}).get(version)
    redesign_disk = _disk_path_from_url(redesign_url) if redesign_url else None

    pdf_path = generate_pdf_report(
        project={
            "id": proj.id,
            "name": proj.name,
            "status": proj.status,
            "active_design_version": version,
            "measurement_config": proj.measurement_config or {},
        },
        regions=[{"id": r.id, "label": r.label, "region_type": r.region_type} for r in regions],
        estimation=estimation,
        original_disk_path=orig_disk,
        redesigned_disk_path=redesign_disk,
    )

    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in proj.name)
    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        filename=f"{safe_name}_Renovation_Report.pdf",
    )
