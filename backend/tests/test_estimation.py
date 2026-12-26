import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.services.estimation_service import (
    estimate_region_areas,
    calculate_material_quantity,
    calculate_cost_breakdown,
)


def test_net_wall_area_subtraction():
    """Verify Section 17.4: (20 x 10) - 20 - 21 = 159 sq. ft."""
    regions = [
        {
            "id": "w1",
            "label": "Main Wall",
            "region_type": "main_wall",
            "points": [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]],
            "is_excluded": False,
            "measurement_data": {"width_ft": 20.0, "height_ft": 10.0},
        },
        {
            "id": "win1",
            "label": "Window",
            "region_type": "window",
            "points": [[0.2, 0.2], [0.4, 0.2], [0.4, 0.4], [0.2, 0.4]],
            "is_excluded": True,
            "measurement_data": {"manual_area_sqft": 20.0},
        },
        {
            "id": "door1",
            "label": "Door",
            "region_type": "gate_area",
            "points": [[0.5, 0.4], [0.65, 0.4], [0.65, 0.85], [0.5, 0.85]],
            "is_excluded": True,
            "measurement_data": {"manual_area_sqft": 21.0},
        },
    ]
    res = estimate_region_areas(regions, 1000, 800, {"pixel_to_ft": 0.025})
    assert res["w1"]["gross_area_sqft"] == 200.0
    assert res["w1"]["deducted_openings_sqft"] == 41.0
    assert res["w1"]["net_area_sqft"] == 159.0


def test_paint_quantity_calculation():
    """Verify Section 17.5: (200 * 2 / 100) * 1.10 = 4.4 litres."""
    mat = {
        "category": "Paint",
        "unit": "Litre",
        "coverage": 100.0,
        "default_coats": 2,
        "wastage_pct": 10.0,
    }
    qty = calculate_material_quantity(mat, area_sqft=200.0, length_ft=0.0)
    assert qty["base_quantity"] == 4.0
    assert qty["final_quantity"] == 4.4


def test_tile_quantity_rounding():
    """Verify Section 12.2: (100 / 4) * 1.10 = 27.5 -> rounded up to 28 tiles."""
    mat = {
        "category": "Tiles",
        "unit": "Tiles (2x2 ft)",
        "coverage": 4.0,
        "tile_width_ft": 2.0,
        "tile_height_ft": 2.0,
        "wastage_pct": 10.0,
    }
    qty = calculate_material_quantity(mat, area_sqft=100.0, length_ft=0.0)
    assert qty["final_quantity"] == 28.0


def test_cost_calculation():
    """Verify Section 17.6: 10 units * 200 = 2000; 100 sqft * 30 = 3000; Total = 5000."""
    items = [
        {
            "region_id": "r1",
            "section_name": "Test Wall",
            "region_type": "main_wall",
            "area_sqft": 100.0,
            "length_ft": 10.0,
            "material": {
                "id": "m1",
                "name": "Test Stone",
                "category": "Stone Cladding",
                "unit": "sq. ft.",
                "coverage": 10.0,
                "default_coats": 1,
                "material_rate": 200.0,
                "labour_rate": 30.0,
                "labour_method": "area",
                "wastage_pct": 0.0,
            },
        }
    ]
    res = calculate_cost_breakdown(items)
    assert res["summary"]["total_material_cost"] == 2000.0
    assert res["summary"]["total_labour_cost"] == 3000.0
    assert res["summary"]["grand_total"] == 5000.0


if __name__ == "__main__":
    test_net_wall_area_subtraction()
    test_paint_quantity_calculation()
    test_tile_quantity_rounding()
    test_cost_calculation()
    print("All estimation unit tests passed!")
