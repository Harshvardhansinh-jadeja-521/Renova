import math
from typing import List, Dict, Any, Tuple


def polygon_bbox(points: List[List[float]], img_w: int, img_h: int) -> Tuple[float, float, float, float]:
    """Return (min_x_px, min_y_px, width_px, height_px) from normalized [0..1] polygon points."""
    if not points:
        return 0.0, 0.0, 0.0, 0.0
    xs = [p[0] * img_w for p in points]
    ys = [p[1] * img_h for p in points]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    return min_x, min_y, max(0.0, max_x - min_x), max(0.0, max_y - min_y)


def polygon_pixel_area(points: List[List[float]], img_w: int, img_h: int) -> float:
    """Compute polygon area in square pixels using the Shoelace formula."""
    if len(points) < 3:
        return 0.0
    pts = [(p[0] * img_w, p[1] * img_h) for p in points]
    area = 0.0
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        area += pts[i][0] * pts[j][1]
        area -= pts[j][0] * pts[i][1]
    return abs(area) / 2.0


def _point_in_polygon(x: float, y: float, poly: List[Tuple[float, float]]) -> bool:
    """Ray-casting point-in-polygon test."""
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def polygon_overlap_fraction(
    wall_pts: List[List[float]],
    opening_pts: List[List[float]],
    img_w: int,
    img_h: int,
) -> float:
    """
    Estimate what fraction [0..1] of `opening_pts` lies inside `wall_pts`
    using a deterministic 7x7 stratified grid over the opening's bounding box.
    Handles L-shaped or angled walls accurately without bounding-box false positives.
    """
    if len(wall_pts) < 3 or len(opening_pts) < 3:
        return 0.0
    w_poly = [(p[0] * img_w, p[1] * img_h) for p in wall_pts]
    o_poly = [(p[0] * img_w, p[1] * img_h) for p in opening_pts]
    ox, oy, ow, oh = polygon_bbox(opening_pts, img_w, img_h)
    if ow <= 1 or oh <= 1:
        return 0.0

    in_opening = 0
    in_both = 0
    steps = 7
    for ix in range(steps):
        for iy in range(steps):
            px = ox + (ix + 0.5) * (ow / steps)
            py = oy + (iy + 0.5) * (oh / steps)
            if _point_in_polygon(px, py, o_poly):
                in_opening += 1
                if _point_in_polygon(px, py, w_poly):
                    in_both += 1
    if in_opening == 0:
        return 0.0
    return in_both / in_opening


def estimate_region_areas(
    regions: List[Dict[str, Any]],
    img_w: int,
    img_h: int,
    measurement_config: Dict[str, Any],
) -> Dict[str, Dict[str, Any]]:
    """
    Calculate approximate real-world dimensions and surface areas for each region.
    - Uses pixel_to_ft scale from measurement_config (or reference line / assumption).
    - Subtracts overlapping window/gate openings from main_wall regions.
    - Computes pillar surface area = exposed_sides * side_width * height.
    - Computes railing running ft = horizontal width in ft.
    """
    pixel_to_ft = float(measurement_config.get("pixel_to_ft", 0.025) or 0.025)
    if pixel_to_ft <= 0:
        pixel_to_ft = 0.025

    default_confidence = measurement_config.get("confidence", "Assumption-based estimate")
    default_pillar_depth = float(measurement_config.get("default_pillar_depth_ft", 1.5) or 1.5)

    # First pass: compute raw bbox & polygon area in feet for all regions
    raw_info: Dict[str, Dict[str, Any]] = {}
    opening_regions: List[Tuple[str, List[List[float]], float]] = []

    for r in regions:
        rid = r["id"]
        rtype = r["region_type"]
        pts = r.get("points", [])
        mdata = r.get("measurement_data") or {}

        bbox = polygon_bbox(pts, img_w, img_h)
        px_area = polygon_pixel_area(pts, img_w, img_h)

        est_width_ft = round(bbox[2] * pixel_to_ft, 2)
        est_height_ft = round(bbox[3] * pixel_to_ft, 2)
        est_poly_sqft = round(px_area * (pixel_to_ft ** 2), 2)

        # Check for manual overrides
        has_manual_dims = (
            mdata.get("width_ft") is not None
            or mdata.get("height_ft") is not None
            or mdata.get("manual_area_sqft") is not None
        )
        width_ft = float(mdata["width_ft"]) if mdata.get("width_ft") is not None else est_width_ft
        height_ft = float(mdata["height_ft"]) if mdata.get("height_ft") is not None else est_height_ft
        width_ft = max(0.0, width_ft)
        height_ft = max(0.0, height_ft)

        confidence = mdata.get("confidence") or ("Manual correction" if has_manual_dims else default_confidence)

        if mdata.get("manual_area_sqft") is not None:
            gross_area_sqft = max(0.0, float(mdata["manual_area_sqft"]))
        elif rtype == "pillar":
            depth_ft = float(mdata.get("depth_ft") or default_pillar_depth)
            exposed_sides = int(mdata.get("exposed_sides") or 3)
            if exposed_sides == 4:
                perimeter_ft = 2.0 * (width_ft + depth_ft)
            elif exposed_sides == 3:
                perimeter_ft = width_ft + 2.0 * depth_ft
            elif exposed_sides == 2:
                perimeter_ft = width_ft + depth_ft
            else:
                perimeter_ft = width_ft
            gross_area_sqft = round(perimeter_ft * height_ft, 2)
        elif has_manual_dims:
            gross_area_sqft = round(width_ft * height_ft, 2)
        else:
            gross_area_sqft = est_poly_sqft if est_poly_sqft > 0 else round(width_ft * height_ft, 2)

        raw_info[rid] = {
            "region_id": rid,
            "label": r["label"],
            "region_type": rtype,
            "is_excluded": bool(r.get("is_excluded", False)),
            "points": pts,
            "width_ft": round(width_ft, 2),
            "height_ft": round(height_ft, 2),
            "gross_area_sqft": round(gross_area_sqft, 2),
            "deducted_openings_sqft": 0.0,
            "net_area_sqft": round(gross_area_sqft, 2),
            "length_ft": round(width_ft, 2),
            "confidence": confidence,
            "measurement_method": "Manual override" if has_manual_dims else f"Scale ({pixel_to_ft:.4f} ft/px)",
        }

        if rtype in ("window", "gate_area") or r.get("is_excluded"):
            opening_regions.append((rid, pts, gross_area_sqft))

    # Second pass: subtract exact polygon-overlapping openings (windows/doors) from main_wall
    for rid, info in raw_info.items():
        if info["region_type"] == "main_wall" and not info["is_excluded"]:
            wall_pts = info["points"]
            total_deducted = 0.0
            for op_id, op_pts, op_sqft in opening_regions:
                if op_id == rid:
                    continue
                frac = polygon_overlap_fraction(wall_pts, op_pts, img_w, img_h)
                if frac > 0.05:
                    total_deducted += op_sqft * frac
            info["deducted_openings_sqft"] = round(total_deducted, 2)
            info["net_area_sqft"] = round(max(0.0, info["gross_area_sqft"] - total_deducted), 2)

    for info in raw_info.values():
        info.pop("points", None)

    return raw_info


def calculate_material_quantity(
    material: Dict[str, Any],
    area_sqft: float,
    length_ft: float,
    coats_override: int = None,
    coverage_override: float = None,
    wastage_pct_override: float = None,
) -> Dict[str, Any]:
    """
    Reusable quantity calculation service.
    Supports:
    - Paint: (area * coats / coverage) * (1 + wastage%)
    - Tiles: ceil((area / tile_area) * (1 + wastage%))
    - Railings (Glass/Metal): running ft * (1 + wastage%)
    - Cladding / Texture / Panels: area * (1 + wastage%)
    """
    category = material["category"]
    unit = material["unit"]
    coverage = float(coverage_override if coverage_override is not None else material.get("coverage", 1.0))
    coverage = max(0.01, coverage)
    wastage_pct = float(wastage_pct_override if wastage_pct_override is not None else material.get("wastage_pct", 10.0))
    wastage_pct = max(0.0, wastage_pct)
    coats = int(coats_override if coats_override is not None else material.get("default_coats", 1))
    coats = max(1, coats)

    is_railing = category in ("Glass Railing", "Metal Railing") or unit.lower().startswith("running")

    if is_railing:
        applicable_measure = max(0.0, length_ft)
        base_qty = applicable_measure / coverage
        wastage_qty = base_qty * (wastage_pct / 100.0)
        final_qty = round(base_qty + wastage_qty, 2)
    elif category == "Paint":
        applicable_measure = max(0.0, area_sqft)
        base_qty = (applicable_measure * coats) / coverage
        wastage_qty = base_qty * (wastage_pct / 100.0)
        final_qty = round(base_qty + wastage_qty, 2)
    elif category == "Tiles":
        applicable_measure = max(0.0, area_sqft)
        tw = material.get("tile_width_ft")
        th = material.get("tile_height_ft")
        tile_area = (float(tw) * float(th)) if (tw and th) else coverage
        tile_area = max(0.01, tile_area)
        base_qty = applicable_measure / tile_area
        wastage_qty = base_qty * (wastage_pct / 100.0)
        final_qty = float(math.ceil(base_qty + wastage_qty))
    else:
        # Stone Cladding, Texture Finish, Panels
        applicable_measure = max(0.0, area_sqft)
        base_qty = applicable_measure / coverage
        wastage_qty = base_qty * (wastage_pct / 100.0)
        final_qty = round(base_qty + wastage_qty, 2)

    return {
        "applicable_measure": round(applicable_measure, 2),
        "measure_unit": "running ft." if is_railing else "sq. ft.",
        "is_railing": is_railing,
        "coats": coats if category == "Paint" else 1,
        "coverage": round(coverage, 2),
        "wastage_pct": round(wastage_pct, 2),
        "base_quantity": round(base_qty, 2),
        "wastage_quantity": round(wastage_qty, 2),
        "final_quantity": final_qty,
        "unit": unit,
    }


def calculate_cost_breakdown(
    items: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Given a list of items with { section_name, region_type, material, area_sqft, length_ft, overrides... },
    returns line items, category totals, summary metrics, and grand total.
    """
    line_items = []
    category_totals: Dict[str, Dict[str, Any]] = {}

    total_area_sqft = 0.0
    total_railing_ft = 0.0
    total_material_cost = 0.0
    total_labour_cost = 0.0

    for item in items:
        mat = item["material"]
        area_sqft = float(item.get("area_sqft", 0.0) or 0.0)
        length_ft = float(item.get("length_ft", 0.0) or 0.0)

        qty_info = calculate_material_quantity(
            material=mat,
            area_sqft=area_sqft,
            length_ft=length_ft,
            coats_override=item.get("coats_override"),
            coverage_override=item.get("coverage_override"),
            wastage_pct_override=item.get("wastage_pct_override"),
        )

        mat_rate = float(
            item["material_rate_override"]
            if item.get("material_rate_override") is not None
            else mat["material_rate"]
        )
        lab_rate = float(
            item["labour_rate_override"]
            if item.get("labour_rate_override") is not None
            else mat["labour_rate"]
        )
        mat_rate = max(0.0, mat_rate)
        lab_rate = max(0.0, lab_rate)

        material_cost = round(qty_info["final_quantity"] * mat_rate, 2)

        labour_method = mat.get("labour_method", "area")
        if qty_info["is_railing"] or labour_method == "quantity":
            labour_basis = qty_info["final_quantity"] if labour_method == "quantity" and not qty_info["is_railing"] else length_ft
            if qty_info["is_railing"]:
                labour_basis = length_ft
                labour_unit = "running ft."
            else:
                labour_unit = mat["unit"]
            labour_cost = round(labour_basis * lab_rate, 2)
        else:
            labour_basis = area_sqft
            labour_unit = "sq. ft."
            labour_cost = round(area_sqft * lab_rate, 2)

        line_total = round(material_cost + labour_cost, 2)

        if qty_info["is_railing"]:
            total_railing_ft += length_ft
        else:
            total_area_sqft += area_sqft

        total_material_cost += material_cost
        total_labour_cost += labour_cost

        cat = mat["category"]
        if cat not in category_totals:
            category_totals[cat] = {
                "category": cat,
                "material_cost": 0.0,
                "labour_cost": 0.0,
                "total_cost": 0.0,
                "area_or_length": 0.0,
                "measure_unit": qty_info["measure_unit"],
            }
        category_totals[cat]["material_cost"] = round(category_totals[cat]["material_cost"] + material_cost, 2)
        category_totals[cat]["labour_cost"] = round(category_totals[cat]["labour_cost"] + labour_cost, 2)
        category_totals[cat]["total_cost"] = round(category_totals[cat]["total_cost"] + line_total, 2)
        category_totals[cat]["area_or_length"] = round(category_totals[cat]["area_or_length"] + qty_info["applicable_measure"], 2)

        line_items.append({
            "region_id": item.get("region_id"),
            "section_name": item["section_name"],
            "region_type": item["region_type"],
            "material_id": mat["id"],
            "material_name": mat["name"],
            "category": cat,
            "area_sqft": round(area_sqft, 2),
            "length_ft": round(length_ft, 2),
            "applicable_measure": qty_info["applicable_measure"],
            "measure_unit": qty_info["measure_unit"],
            "coats": qty_info["coats"],
            "coverage": qty_info["coverage"],
            "wastage_pct": qty_info["wastage_pct"],
            "base_quantity": qty_info["base_quantity"],
            "wastage_quantity": qty_info["wastage_quantity"],
            "final_quantity": qty_info["final_quantity"],
            "unit": qty_info["unit"],
            "material_rate": round(mat_rate, 2),
            "material_cost": material_cost,
            "labour_rate": round(lab_rate, 2),
            "labour_unit": labour_unit,
            "labour_cost": labour_cost,
            "total_cost": line_total,
            "confidence": item.get("confidence", "Assumption-based estimate"),
        })

    grand_total = round(total_material_cost + total_labour_cost, 2)

    return {
        "line_items": line_items,
        "category_totals": list(category_totals.values()),
        "summary": {
            "total_area_sqft": round(total_area_sqft, 2),
            "total_railing_ft": round(total_railing_ft, 2),
            "total_material_cost": round(total_material_cost, 2),
            "total_labour_cost": round(total_labour_cost, 2),
            "grand_total": grand_total,
        },
    }
