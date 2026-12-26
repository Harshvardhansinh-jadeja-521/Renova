# Area, Quantity & Cost Estimation Methodology

## 1. Pixel-to-Real-World Scale Calibration
A 2D photograph has no inherent physical units. The system converts pixel dimensions to feet using:
$$\text{pixel\_to\_ft} = \frac{\text{Reference Real Dimension (ft)}}{\text{Reference Pixel Length (px)}}$$
By default, the system uses a clearly labelled assumption (`0.025 ft/px`, corresponding to a standard 3 ft door spanning ~120 px), which the user can adjust or override per region.

## 2. Surface Area Formulas
- **Polygon Area**: Computed using the Shoelace formula on normalized polygon vertices scaled by $(\text{pixel\_to\_ft})^2$.
- **Net Main Wall Area**:
  $$\text{Net Wall Area} = \max\left(0,\ \text{Gross Wall Area} - \sum \text{Overlapping Window/Gate Areas}\right)$$
  Any `window` or `gate_area` whose bounding box overlaps $\ge 40\%$ with a `main_wall` is automatically subtracted.
- **Pillar Surface Area**:
  $$\text{Pillar Area} = \text{Exposed Perimeter} \times \text{Height}$$
  Supports 2, 3 (default), or 4 exposed sides with configurable pillar depth.
- **Railing Length**: Measured horizontally in running feet.

## 3. Material Quantity Formulas
- **Exterior Paint**:
  $$\text{Final Litres} = \frac{\text{Net Area} \times \text{Coats}}{\text{Coverage (sq.ft/L)}} \times \left(1 + \frac{\text{Wastage \%}}{100}\right)$$
- **Exterior Tiles**:
  $$\text{Final Tiles} = \left\lceil \frac{\text{Net Area}}{\text{Tile Width} \times \text{Tile Height}} \times \left(1 + \frac{\text{Wastage \%}}{100}\right) \right\rceil$$
- **Stone Cladding / Texture Finish / Panels / Railings**:
  $$\text{Final Quantity} = \frac{\text{Measure}}{\text{Coverage}} \times \left(1 + \frac{\text{Wastage \%}}{100}\right)$$

## 4. Cost Calculation
- **Material Cost**: $\text{Final Quantity} \times \text{Material Rate}$
- **Labour Cost**:
  - *Area-based* (Paint, Stone, Tiles, Texture, Panels): $\text{Net Area} \times \text{Labour Rate}$
  - *Quantity-based* (Glass & Metal Railings): $\text{Running ft.} \times \text{Labour Rate}$
- **Grand Total**: Sum of all Material Costs + Labour Costs across all assigned regions.
