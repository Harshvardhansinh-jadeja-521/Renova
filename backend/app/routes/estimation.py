from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.models import Material
from app.schemas.schemas import EstimationStandaloneRequest
from app.services.estimation_service import calculate_cost_breakdown

router = APIRouter(prefix="/api/estimation", tags=["Estimation"])


@router.post("/calculate")
def calculate_standalone(payload: EstimationStandaloneRequest, db: Session = Depends(get_db)):
    """Standalone estimation endpoint matching Section 13.6 of the specification."""
    items_for_calc = []
    for item in payload.items:
        mat = db.query(Material).filter(Material.id == item.material_id).first()
        if not mat:
            raise HTTPException(status_code=404, detail=f"Material '{item.material_id}' not found")
        items_for_calc.append({
            "section_name": item.section_name,
            "region_type": item.region_type,
            "area_sqft": item.area_sqft or 0.0,
            "length_ft": item.length_ft or 0.0,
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
            "coats_override": item.coats,
            "coverage_override": item.coverage,
            "wastage_pct_override": item.wastage_pct,
            "material_rate_override": item.material_rate,
            "labour_rate_override": item.labour_rate,
            "confidence": "User measured",
        })

    return calculate_cost_breakdown(items_for_calc)
