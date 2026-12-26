from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models.models import Material
from app.schemas.schemas import MaterialSchema, MaterialUpdate

router = APIRouter(prefix="/api/materials", tags=["Materials"])


@router.get("", response_model=List[MaterialSchema])
def list_materials(category: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(Material)
    if category and category != "All":
        query = query.filter(Material.category == category)
    return query.all()


@router.get("/{material_id}", response_model=MaterialSchema)
def get_material(material_id: str, db: Session = Depends(get_db)):
    mat = db.query(Material).filter(Material.id == material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")
    return mat


@router.put("/{material_id}", response_model=MaterialSchema)
def update_material(material_id: str, payload: MaterialUpdate, db: Session = Depends(get_db)):
    mat = db.query(Material).filter(Material.id == material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")
    if payload.material_rate is not None:
        mat.material_rate = payload.material_rate
    if payload.labour_rate is not None:
        mat.labour_rate = payload.labour_rate
    if payload.coverage is not None:
        mat.coverage = payload.coverage
    if payload.wastage_pct is not None:
        mat.wastage_pct = payload.wastage_pct
    db.commit()
    db.refresh(mat)
    return mat
