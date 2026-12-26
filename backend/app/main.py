import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

load_dotenv()

from app.database import engine, Base, SessionLocal
from app.services.material_catalog import seed_materials
from app.routes import projects, materials, estimation


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_materials(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="RenovaVision AI — Exterior House Renovation & Cost Estimation API",
    description="Backend API for house image upload, region mapping, material catalog, visual redesign, area/quantity/cost estimation, and PDF reporting.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for folder in ("uploads", "generated", "masks", "reports"):
    os.makedirs(folder, exist_ok=True)

app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")
app.mount("/generated", StaticFiles(directory="generated"), name="generated")
app.mount("/masks", StaticFiles(directory="masks"), name="masks")

sample_dir = os.path.abspath(os.path.join("..", "sample_data"))
if os.path.exists(sample_dir):
    app.mount("/sample_data", StaticFiles(directory=sample_dir), name="sample_data")

app.include_router(projects.router)
app.include_router(materials.router)
app.include_router(estimation.router)


@app.get("/api/health")
def health_check():
    from app.services.ai_detection_service import is_ai_detection_configured
    from app.services.ai_redesign_service import (
        is_ai_redesign_configured,
        is_cloudflare_configured,
        get_ai_redesign_provider,
    )
    return {
        "status": "ok",
        "service": "RenovaVision AI Backend",
        "gemini_vision_configured": is_ai_detection_configured(),
        "ai_redesign_configured": is_ai_redesign_configured(),
        "cloudflare_configured": is_cloudflare_configured(),
        "ai_redesign_provider": get_ai_redesign_provider(),
    }


@app.get("/api/samples")
def list_samples():
    if not os.path.exists(sample_dir):
        return {"samples": []}
    files = [
        {
            "filename": f,
            "name": f.rsplit(".", 1)[0].replace("_", " ").title(),
            "url": f"/sample_data/{f}",
        }
        for f in sorted(os.listdir(sample_dir))
        if f.lower().endswith((".png", ".jpg", ".jpeg"))
    ]
    return {"samples": files}
