# System Architecture & User Workflow

## 1. High-Level System Architecture

```mermaid
flowchart LR
    U["Homeowner / User Browser"] --> FE["React + TypeScript + Tailwind Frontend (:5173)"]
    FE -->|REST JSON / Multipart| API["FastAPI Backend (:8000)"]
    API --> DB[("SQLite Database\nProjects, Regions, Materials, Estimates")]
    API --> IMG["Image Service\nOpenCV + Pillow + NumPy"]
    API --> EST["Estimation Service\nArea, Quantity & Cost Engine"]
    API --> PDF["Report Service\nReportLab 5-Page PDF"]
    IMG --> FS[("Local Storage\nuploads/, masks/, generated/")]
    PDF --> REP[("reports/*.pdf")]
```

## 2. End-to-End User Workflow

```mermaid
flowchart TD
    S1["1. Dashboard: Create or Reopen Project"] --> S2["2. Upload Photo or Load Sample House"]
    S2 --> V{"Quality Validation\n(Format, Size, Brightness, Blur)"}
    V -->|Invalid| S2
    V -->|Valid| S3["3. Identify Building Regions\n(CV Auto-Detect + Interactive Polygon Editor)"]
    S3 --> S4["4. Select Materials & Design Versions\n(Paint, Stone, Tiles, Glass/Metal Railing, Panels)"]
    S4 --> S5["5. Generate Renovation Preview\n(Mask-Based Texture Overlay + Before/After Slider)"]
    S5 --> S6["6. Calibrate Scale & Estimate Costs\n(Net Areas, Quantities, Wastage, Editable Rates)"]
    S6 --> S7["7. Download 5-Page Contractor PDF Report"]
```

## 3. Core Backend API Endpoints
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/projects` | Create a new renovation project |
| `GET` | `/api/projects` | List all saved projects |
| `GET` | `/api/projects/{id}` | Retrieve project, regions, assignments, and latest estimate |
| `PUT` | `/api/projects/{id}` | Update project metadata or design versions |
| `DELETE` | `/api/projects/{id}` | Delete a project |
| `POST` | `/api/projects/upload` | Upload & validate house photograph |
| `POST` | `/api/projects/{id}/auto-detect` | Run OpenCV-assisted region detection |
| `POST` | `/api/projects/{id}/regions` | Save edited polygons & generate binary masks |
| `GET` | `/api/materials` | Retrieve material catalogue |
| `POST` | `/api/projects/{id}/assignments` | Save region-to-material assignments per design version |
| `POST` | `/api/projects/{id}/redesign` | Render mask-based redesigned house preview |
| `POST` | `/api/projects/{id}/measurements` | Save scale calibration & manual area overrides |
| `POST` | `/api/projects/{id}/estimation` | Compute areas, quantities, and costs |
| `GET` | `/api/projects/{id}/report` | Generate and download 5-page ReportLab PDF |
