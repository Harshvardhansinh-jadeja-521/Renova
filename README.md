# RenovaVision AI — Exterior House Renovation & Cost Estimation System

An end-to-end pre-construction planning assistant that helps homeowners upload a photograph of their house exterior, map building sections, apply construction materials, preview a redesigned facade, estimate surface areas, material quantities, and labour/material costs, and download a 5-page contractor-ready PDF report.

## Features
- **Project Dashboard & Persistence**: Create, open, edit, and delete saved renovation projects stored in SQLite (`backend/renovation.db`).
- **Media Upload & Quality Validation**: Drag-and-drop JPG/JPEG/PNG upload (or 1-click sample house loading) with resolution, readability, brightness, and blur checks via Pillow & OpenCV.
- **Building Region Identification & Polygon Editor**: CV-assisted auto-detection (`OpenCV` contour/edge heuristics) combined with an interactive SVG polygon editor to draw, drag vertices, relabel (`main_wall`, `balcony`, `pillar`, `parapet_wall`, `gate_area`, `roof_edge`, `window`), and mark openings as excluded.
- **Material Catalogue & Multi-Design Versioning**: 14 exterior materials across 7 categories (`Paint`, `Stone Cladding`, `Tiles`, `Texture Finish`, `Glass Railing`, `Metal Railing`, `Panels`) with durability, maintenance, coverage, wastage, and configurable INR rates. Supports comparing multiple design versions (`Design 1`, `Design 2`, etc.).
- **Mask-Based Renovation Preview**: Procedural texture synthesis + LAB luminance-preserving blending that keeps original daylight, shadows, and windows intact, paired with an interactive Before/After split slider and side-by-side comparison.
- **Transparent Area, Quantity & Cost Engine**: Reference-scale calibration, automatic window/door deduction from main walls, pillar perimeter surface calculation, configurable wastage & paint coats, and inline-editable material/labour rates.
- **5-Page Contractor PDF Report**: Generated via `ReportLab` (`GET /api/projects/{id}/report`) with original & redesigned photos, material summary, area/quantity tables, cost breakdown, and advisory disclaimers.

## Technology Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Axios, Lucide Icons
- **Backend**: Python, FastAPI, Uvicorn, Pydantic, SQLAlchemy (SQLite)
- **Image Processing**: OpenCV, Pillow, NumPy
- **PDF Reporting**: ReportLab

## Quick Start

### 1. Backend Setup
```bash
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```
Swagger API docs are available at `http://127.0.0.1:8000/docs`.

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Run Unit Tests
```bash
python backend/tests/test_estimation.py
```

## Documentation
- [System Architecture & User Workflow](documentation/ARCHITECTURE.md)
- [Area, Quantity & Cost Estimation Methodology](documentation/ESTIMATION_METHODOLOGY.md)
- [Assumptions & System Limitations](documentation/LIMITATIONS.md)
