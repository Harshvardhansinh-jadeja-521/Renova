import os
import uuid
import re
from typing import List, Dict, Any, Tuple, Optional
import numpy as np
import cv2
from PIL import Image, ImageOps

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
GENERATED_DIR = os.getenv("GENERATED_DIR", "generated")
MASKS_DIR = os.getenv("MASKS_DIR", "masks")

for d in (UPLOAD_DIR, GENERATED_DIR, MASKS_DIR):
    os.makedirs(d, exist_ok=True)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png"}
MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB
MIN_WIDTH = 320
MIN_HEIGHT = 240
MAX_PROCESS_DIM = 1400


def validate_and_save_upload(file_bytes: bytes, filename: str, project_id: str) -> Dict[str, Any]:
    ext = os.path.splitext(filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported file format '{ext or 'unknown'}'. Please upload a JPG, JPEG, or PNG image.")

    if len(file_bytes) == 0:
        raise ValueError("Uploaded file is empty.")
    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        raise ValueError("File size exceeds 15 MB limit. Please upload a smaller image.")

    import io
    try:
        pil_img = Image.open(io.BytesIO(file_bytes))
        pil_img = ImageOps.exif_transpose(pil_img)
        pil_img.verify()
        pil_img = Image.open(io.BytesIO(file_bytes))
        pil_img = ImageOps.exif_transpose(pil_img).convert("RGB")
    except Exception:
        raise ValueError("Corrupted or unreadable image file. Please upload a valid JPG or PNG photograph.")

    w, h = pil_img.size
    if w < MIN_WIDTH or h < MIN_HEIGHT:
        raise ValueError(
            f"Image resolution ({w}x{h}) is too low. Minimum required is {MIN_WIDTH}x{MIN_HEIGHT} pixels for clear exterior mapping."
        )

    if max(w, h) > MAX_PROCESS_DIM:
        scale = MAX_PROCESS_DIM / max(w, h)
        new_w, new_h = int(w * scale), int(h * scale)
        pil_img = pil_img.resize((new_w, new_h), Image.Resampling.LANCZOS)
        w, h = new_w, new_h

    np_rgb = np.array(pil_img)
    gray = cv2.cvtColor(np_rgb, cv2.COLOR_RGB2GRAY)
    brightness = float(np.mean(gray))
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    warnings: List[str] = []
    if brightness < 35:
        warnings.append("Image appears quite dark. Lighter daytime photos yield better material previews.")
    elif brightness > 235:
        warnings.append("Image appears overexposed. Some wall textures may look washed out.")

    if sharpness < 20:
        warnings.append("Image appears slightly blurry. Sharp front-facing photos improve region accuracy.")

    if brightness < 15:
        raise ValueError("Image is extremely dark and unusable. Please upload a clearer daytime exterior photograph.")

    out_filename = f"{project_id}_original.png"
    out_path = os.path.join(UPLOAD_DIR, out_filename)
    pil_img.save(out_path, format="PNG")

    return {
        "image_path": f"/uploads/{out_filename}",
        "disk_path": out_path,
        "width": w,
        "height": h,
        "quality_status": {
            "valid": True,
            "status": "good" if not warnings else "warning",
            "message": "Image uploaded and validated successfully." if not warnings else "Image uploaded with minor quality advisories.",
            "warnings": warnings,
            "brightness": round(brightness, 1),
            "sharpness": round(sharpness, 1),
            "resolution": f"{w} x {h}",
        },
    }


def save_region_mask(project_id: str, region_id: str, points: List[List[float]], img_w: int, img_h: int) -> str:
    """Create a binary mask (white=region, black=background) and save to masks/."""
    mask = np.zeros((img_h, img_w), dtype=np.uint8)
    if len(points) >= 3:
        pts = np.array([[int(p[0] * img_w), int(p[1] * img_h)] for p in points], dtype=np.int32)
        cv2.fillPoly(mask, [pts], 255)
    filename = f"{project_id}_{region_id}.png"
    disk_path = os.path.join(MASKS_DIR, filename)
    cv2.imwrite(disk_path, mask)
    return f"/masks/{filename}"


def _build_scene_background_masks(orig_bgr: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Detect non-renovable natural/background elements automatically:
    - sky_mask (float32 0..1): open sky at top/sides AND sky pockets visible through open CNC grilles/railings.
    - foliage_mask (float32 0..1): trees, bushes, potted plants, lawn (distinguished from flat green painted walls by texture).
    - emissive_mask (float32 0..1): bright spotlights, LED downlights, intense specular glare.
    """
    h, w = orig_bgr.shape[:2]
    gray = cv2.cvtColor(orig_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    lab = cv2.cvtColor(orig_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    hsv = cv2.cvtColor(orig_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)

    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    grad = np.hypot(gx, gy)

    # -------- 1. SKY MASK --------
    top_band_h = max(8, int(h * 0.055))
    side_w = max(6, int(w * 0.04))
    upper_h = max(16, int(h * 0.25))

    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[:top_band_h, :] = True
    border_mask[:upper_h, :side_w] = True
    border_mask[:upper_h, w - side_w:] = True

    smooth_border = border_mask & (grad < 22.0) & (lab[:, :, 0] > 125.0)
    sky_mask = np.zeros((h, w), dtype=np.uint8)

    if np.sum(smooth_border) > 40:
        sky_samples = lab[smooth_border]
        sky_med = np.median(sky_samples, axis=0)
        is_plausible_sky = (sky_med[0] > 135.0) and (sky_med[2] < 138.0) and (abs(sky_med[1] - 128.0) < 18.0)

        if is_plausible_sky:
            dL = np.abs(lab[:, :, 0] - sky_med[0])
            da = np.abs(lab[:, :, 1] - sky_med[1])
            db = np.abs(lab[:, :, 2] - sky_med[2])

            sky_broad = (dL < 58.0) & (da < 11.0) & (db < 16.0) & (grad < 32.0) & (lab[:, :, 0] > 120.0)
            sky_broad[int(h * 0.72):, :] = False

            num_labels, labels = cv2.connectedComponents(sky_broad.astype(np.uint8))
            border_labels = np.unique(labels[border_mask])
            border_labels = border_labels[border_labels > 0]
            open_sky = np.isin(labels, border_labels)

            pocket_band = np.zeros((h, w), dtype=bool)
            pocket_band[:int(h * 0.40), :] = True
            sky_chroma_dist = np.hypot(da * 1.4, db * 1.4)
            sky_pockets = (
                pocket_band
                & (sky_chroma_dist < 10.5)
                & (dL < 34.0)
                & (lab[:, :, 0] > 130.0)
                & (grad < 45.0)
            )
            num_p, p_labels, p_stats, _ = cv2.connectedComponentsWithStats(sky_pockets.astype(np.uint8))
            max_pocket_area = int(h * w * 0.035)
            keep_pockets = np.zeros((h, w), dtype=bool)
            for lbl in range(1, num_p):
                area = p_stats[lbl, cv2.CC_STAT_AREA]
                top = p_stats[lbl, cv2.CC_STAT_TOP]
                if area >= 6 and area <= max_pocket_area and top < int(h * 0.24):
                    mean_b = float(np.mean(lab[p_labels == lbl, 2]))
                    if mean_b <= sky_med[2] + 4.0:
                        keep_pockets |= (p_labels == lbl)

            combined_sky = open_sky | keep_pockets
            sky_dilated = cv2.dilate(combined_sky.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=1)
            sky_edge_absorb = (sky_dilated > 0) & (lab[:, :, 0] > sky_med[0] - 42.0) & (np.hypot(da, db) < 16.0)
            sky_mask = (combined_sky | sky_edge_absorb).astype(np.uint8)

    # -------- 2. FOLIAGE / VEGETATION MASK --------
    b_ch, g_ch, r_ch = cv2.split(orig_bgr.astype(np.float32))
    exg = 2.0 * g_ch - r_ch - b_ch
    mean_g = cv2.blur(gray, (7, 7))
    mean_g2 = cv2.blur(gray * gray, (7, 7))
    local_std = np.sqrt(np.maximum(0.0, mean_g2 - mean_g * mean_g))

    green_hue = (hsv[:, :, 0] >= 26.0) & (hsv[:, :, 0] <= 98.0) & (hsv[:, :, 1] >= 36.0) & (hsv[:, :, 2] >= 18.0) & (hsv[:, :, 2] <= 220.0)
    foliage = (exg > 24.0) | (green_hue & ((local_std > 9.0) | (exg > 12.0)))
    # Also catch very dark shadowed leaf clusters adjacent to bright green foliage
    foliage_u8 = foliage.astype(np.uint8)
    foliage_u8 = cv2.morphologyEx(foliage_u8, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    foliage_u8 = cv2.morphologyEx(foliage_u8, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    # -------- 3. EMISSIVE LIGHTS / GLARE MASK --------
    bright_spot = (lab[:, :, 0] > 244.0) & (grad < 80.0)
    warm_glow = (lab[:, :, 0] > 218.0) & (lab[:, :, 2] > 148.0) & (hsv[:, :, 1] > 75.0)
    emissive = (bright_spot | warm_glow).astype(np.uint8)
    # Only treat as light fixture if relatively small component (not an entire sunlit white wall)
    num_e, e_labels, e_stats, _ = cv2.connectedComponentsWithStats(emissive)
    emissive_clean = np.zeros((h, w), dtype=np.uint8)
    max_light_area = int(h * w * 0.02)
    for lbl in range(1, num_e):
        if 4 <= e_stats[lbl, cv2.CC_STAT_AREA] <= max_light_area:
            emissive_clean[e_labels == lbl] = 1
    # Small soft halo around light bulbs
    emissive_clean = cv2.dilate(emissive_clean, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)), iterations=1)

    return sky_mask.astype(np.float32), foliage_u8.astype(np.float32), emissive_clean.astype(np.float32)


def _edge_aware_alpha(mask_f32: np.ndarray, guide_gray: np.ndarray) -> np.ndarray:
    """
    Fast edge-preserving alpha feathering:
    Smooths mask transitions in flat areas while stopping sharply along real architectural edges.
    """
    gx = cv2.Sobel(guide_gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(guide_gray, cv2.CV_32F, 0, 1, ksize=3)
    grad = np.hypot(gx, gy)
    edge_stop = np.clip(1.0 - (grad / 45.0), 0.0, 1.0)
    blurred = cv2.GaussianBlur(mask_f32, (3, 3), 0.65)
    # On sharp edges keep the crisp unblurred mask; in smooth areas blend softly
    return np.clip(mask_f32 * (1.0 - edge_stop) + blurred * edge_stop, 0.0, 1.0)


def _refine_surface_mask(
    orig_bgr: np.ndarray,
    orig_lab: np.ndarray,
    poly_mask: np.ndarray,
    excl_mask: np.ndarray,
    sky_mask: np.ndarray,
    foliage_mask: np.ndarray,
    emissive_mask: np.ndarray,
    region_type: str,
    mask_mode: str = "smart_surface",
    tolerance: float = 0.55,
) -> np.ndarray:
    """
    Refine a user/auto-detected polygon mask so materials apply ONLY to actual target architectural surface pixels:
    - 'smart_surface': Removes sky, open CNC grille sky pockets, foliage, lights, AND locks onto the dominant
                       LAB chroma-weighted surface inside the polygon (so windows, trim, marble, wood stay untouched).
    - 'silhouette':    Removes sky, grille cutouts, foliage, lights, and excluded openings, preserving full solid structure.
    - 'exact_polygon': Uses the raw polygon minus explicitly excluded regions.
    """
    base = np.clip(poly_mask * (1.0 - excl_mask), 0.0, 1.0)
    if mask_mode == "exact_polygon" or np.sum(base) < 20:
        return _edge_aware_alpha(base, cv2.cvtColor(orig_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32))

    # Both smart_surface and silhouette strictly exclude sky, foliage, and glowing lights
    clean = np.clip(base * (1.0 - sky_mask) * (1.0 - foliage_mask) * (1.0 - emissive_mask), 0.0, 1.0)
    if np.sum(clean) < 20:
        return np.zeros_like(base)

    gray = cv2.cvtColor(orig_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)

    if mask_mode == "silhouette":
        return _edge_aware_alpha(clean, gray)

    # Smart Surface: LAB chroma-weighted dominant surface segmentation
    # Tolerance 0.0..1.0 maps to perceptual distance threshold
    valid_bool = clean > 0.5

    # Prefer interior pixels (away from border edges) to pick the true wall/fascia surface seed
    interior = cv2.erode(valid_bool.astype(np.uint8), np.ones((5, 5), np.uint8), iterations=1) > 0
    sample_mask = interior if np.sum(interior) > 80 else valid_bool
    samples = orig_lab[sample_mask].astype(np.float32)

    if len(samples) < 30:
        return _edge_aware_alpha(clean, gray)

    # Use OpenCV k-means (k=3 or 4) in chroma-weighted LAB space to find the dominant surface cluster
    # Higher weight on (a, b) keeps sunlit & shaded areas of the SAME wall together!
    weighted = np.column_stack([
        samples[:, 0] * 0.45,
        samples[:, 1] * 1.40,
        samples[:, 2] * 1.40,
    ]).astype(np.float32)

    # Subsample for instant performance on large regions
    if len(weighted) > 6000:
        step = len(weighted) // 6000
        weighted_sub = weighted[::step]
        samples_sub = samples[::step]
    else:
        weighted_sub = weighted
        samples_sub = samples

    k = min(4, max(2, len(weighted_sub) // 250))
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 12, 1.0)
    _, labels, _ = cv2.kmeans(weighted_sub, k, None, criteria, 3, cv2.KMEANS_PP_CENTERS)

    # Score clusters: prefer largest solid low-texture architectural surface (avoid dark window glass or noisy foliage)
    best_cluster = 0
    best_score = -1.0
    for c in range(k):
        c_pts = samples_sub[labels.ravel() == c]
        if len(c_pts) == 0:
            continue
        frac = len(c_pts) / len(samples_sub)
        med_l = float(np.median(c_pts[:, 0]))
        # Gently down-weight extreme pitch-black window cavities on walls
        dark_penalty = 0.55 if (region_type == "main_wall" and med_l < 42.0) else 1.0
        score = frac * dark_penalty
        if score > best_score:
            best_score = score
            best_cluster = c

    seed_pts = samples_sub[labels.ravel() == best_cluster]
    seed_med = np.median(seed_pts, axis=0)
    seed_std = np.std(seed_pts, axis=0)

    # Compute shadow-tolerant perceptual distance for every pixel inside `clean`
    dL = np.abs(orig_lab[:, :, 0] - seed_med[0])
    da = np.abs(orig_lab[:, :, 1] - seed_med[1])
    db = np.abs(orig_lab[:, :, 2] - seed_med[2])

    # Adaptive threshold driven by user tolerance slider [0.1 .. 1.0]
    tol_scale = 0.45 + float(np.clip(tolerance, 0.05, 1.0)) * 1.15
    dist = np.sqrt((0.40 * dL) ** 2 + (1.45 * da) ** 2 + (1.45 * db) ** 2)
    base_thresh = max(14.0, min(36.0, 12.0 + float(np.hypot(seed_std[1], seed_std[2])) * 1.35)) * tol_scale

    # Hard ceiling on luminance jump so dark black marble/windows (or pure white text) never slip into ivory wall mask
    # Slightly wider allowance on main_wall so sunlit + shaded halves of the SAME wall stay uniformly covered!
    l_limit = (68.0 * tol_scale + 22.0) if region_type == "main_wall" else (55.0 * tol_scale + 18.0)
    surface_keep = valid_bool & (dist <= base_thresh) & (dL <= l_limit)

    # Protect crisp pure-white text/watermark rectangles (e.g., L > 245, neutral chroma) if seed isn't pure white
    if seed_med[0] < 228.0:
        pure_white_badge = (orig_lab[:, :, 0] > 242.0) & (np.hypot(orig_lab[:, :, 1] - 128.0, orig_lab[:, :, 2] - 128.0) < 6.0)
        surface_keep &= (~pure_white_badge)

    # Clean tiny isolated noise pixels without closing real CNC grille sky gaps
    surf_u8 = surface_keep.astype(np.uint8)
    surf_u8 = cv2.morphologyEx(surf_u8, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    surf_u8 = cv2.morphologyEx(surf_u8, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    # Filter out small disconnected patches (e.g. ground paving tiles separated from a main wall by planters/curbs)
    if region_type in ("main_wall", "pillar", "parapet_wall"):
        num_c, c_labels, c_stats, _ = cv2.connectedComponentsWithStats(surf_u8)
        if num_c > 2:
            areas = c_stats[1:, cv2.CC_STAT_AREA]
            max_area = float(np.max(areas)) if len(areas) > 0 else 0.0
            keep_comp = np.zeros_like(surf_u8)
            for lbl in range(1, num_c):
                a = c_stats[lbl, cv2.CC_STAT_AREA]
                top_y = c_stats[lbl, cv2.CC_STAT_TOP]
                # Keep main connected component plus significant structural walls (>= 8% of largest) not stuck at very bottom strip
                is_bottom_paving = (top_y > int(orig_bgr.shape[0] * 0.84)) and (a < max_area * 0.35)
                if (a >= max(120, max_area * 0.05)) and not is_bottom_paving:
                    keep_comp[c_labels == lbl] = 1
            if np.sum(keep_comp) > 30:
                surf_u8 = keep_comp

    # Strictly re-enforce sky/foliage/emissive/excluded boundaries after morphological close
    surf_f = np.clip(
        surf_u8.astype(np.float32) * (1.0 - excl_mask) * (1.0 - sky_mask) * (1.0 - foliage_mask) * (1.0 - emissive_mask),
        0.0,
        1.0,
    )

    # Safety fallback if clustering removed almost everything unexpectedly
    if np.sum(surf_f) < 15:
        surf_f = clean

    return _edge_aware_alpha(surf_f, gray)


def _build_scene_detection_bg_masks(img_bgr: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Precision background masks for building region detection:
    - sky_mask: Deep blue sky, overcast skies, pale horizons, AND white clouds connected to top border;
                stopped strictly by sharp roofline edges (grad >= 11.5) so pale walls stay intact!
    - foliage_mask: Trees, shrubs, potted plants, lawn (texture-verified so flat green walls stay intact).
    - ground_mask: Grass lawn and wide flat road/asphalt strips touching the bottom edge.
    """
    h, w = img_bgr.shape[:2]
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    b_ch, g_ch, r_ch = cv2.split(img_bgr.astype(np.float32))

    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    grad = np.hypot(gx, gy)

    mean_g = cv2.blur(gray, (5, 5))
    mean_g2 = cv2.blur(gray * gray, (5, 5))
    local_std = np.sqrt(np.maximum(0.0, mean_g2 - mean_g * mean_g))

    top_band = np.zeros((h, w), dtype=bool)
    top_band[:max(5, int(h * 0.035)), :] = True
    smooth_top = top_band & (grad < 18.0) & (lab[:, :, 0] > 120.0)

    sky_mask = np.zeros((h, w), dtype=np.uint8)
    if np.sum(smooth_top) > 20:
        sky_med = np.median(lab[smooth_top], axis=0)
        is_plausible_sky = (sky_med[0] > 125.0) and (sky_med[2] < 138.0) and (abs(sky_med[1] - 128.0) < 18.0)

        if is_plausible_sky:
            dL_sky = np.abs(lab[:, :, 0] - sky_med[0])
            da_sky = np.abs(lab[:, :, 1] - sky_med[1])
            db_sky = np.abs(lab[:, :, 2] - sky_med[2])
            d_chroma = np.hypot(da_sky, db_sky)

            is_smooth = (grad < 12.0) & (local_std < 6.5)
            is_blue_sky = is_smooth & (b_ch >= r_ch + 2.0) & (lab[:, :, 0] > 125.0) & (lab[:, :, 2] <= 128.0) & (np.abs(lab[:, :, 1] - 128.0) < 15.0)
            is_neutral_sky = is_smooth & (d_chroma < 6.5) & (dL_sky < 32.0) & (lab[:, :, 0] > 150.0)
            is_cloud = is_smooth & (lab[:, :, 0] > 205.0) & (hsv[:, :, 1] < 38.0) & (b_ch >= r_ch - 3.0)

            sky_passable = is_blue_sky | is_neutral_sky | is_cloud
            sky_passable[int(h * 0.85):, :] = False
            barrier = (grad >= 11.5).astype(np.uint8)
            sky_passable &= (barrier == 0)

            border_seed = np.zeros((h, w), dtype=bool)
            border_seed[:max(4, int(h * 0.025)), :] = True
            border_seed[:int(h * 0.35), :2] = True
            border_seed[:int(h * 0.35), w - 2:] = True

            num_l, labels = cv2.connectedComponents(sky_passable.astype(np.uint8))
            seed_labels = np.unique(labels[border_seed & sky_passable])
            seed_labels = seed_labels[seed_labels > 0]
            open_sky = np.isin(labels, seed_labels)

            side_band = np.zeros((h, w), dtype=bool)
            side_band[:int(h * 0.78), :int(w * 0.14)] = True
            side_band[:int(h * 0.78), int(w * 0.86):] = True
            side_cand = side_band & (is_blue_sky | is_cloud | is_neutral_sky) & (barrier == 0)
            side_touch = np.zeros((h, w), dtype=bool)
            side_touch[:int(h * 0.78), :2] = True
            side_touch[:int(h * 0.78), w - 2:] = True
            num_s, s_lbls = cv2.connectedComponents(side_cand.astype(np.uint8))
            s_seeds = np.unique(s_lbls[side_touch])
            s_seeds = s_seeds[s_seeds > 0]
            side_sky = np.isin(s_lbls, s_seeds)

            pock_band = np.zeros((h, w), dtype=bool)
            pock_band[:int(h * 0.22), :] = True
            pock = pock_band & (d_chroma < 10.0) & (dL_sky < 38.0) & (lab[:, :, 0] > 140.0) & (b_ch >= r_ch - 2.0)
            num_p, p_lbls, p_stats, _ = cv2.connectedComponentsWithStats(pock.astype(np.uint8))
            keep_p = np.zeros((h, w), dtype=bool)
            for lbl in range(1, num_p):
                if 4 <= p_stats[lbl, cv2.CC_STAT_AREA] <= int(h * w * 0.03):
                    keep_p |= (p_lbls == lbl)

            combined_sky = open_sky | side_sky | keep_p
            sky_dil = cv2.dilate(combined_sky.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=1)
            sky_mask = (combined_sky | ((sky_dil > 0) & (d_chroma < 14.0) & (lab[:, :, 0] > sky_med[0] - 35.0))).astype(np.uint8)

    exg = 2.0 * g_ch - r_ch - b_ch
    green_hue = (hsv[:, :, 0] >= 25.0) & (hsv[:, :, 0] <= 98.0) & (hsv[:, :, 1] >= 35.0) & (hsv[:, :, 2] >= 15.0) & (hsv[:, :, 2] <= 225.0)
    foliage = (exg > 22.0) | (green_hue & ((local_std > 7.0) | (exg > 10.0)))
    foliage_mask = cv2.morphologyEx(foliage.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    foliage_mask = cv2.morphologyEx(foliage_mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))

    bottom_band = np.zeros((h, w), dtype=bool)
    bottom_band[int(h * 0.94):, :] = True
    ground_mask = (foliage_mask > 0).astype(np.uint8)
    bot_non_sky = bottom_band & (sky_mask == 0)
    if np.sum(bot_non_sky) > 20:
        road_med = np.median(lab[bot_non_sky], axis=0)
        is_flat_road = (np.abs(lab[:, :, 1] - 128.0) < 12.0) & (np.abs(lab[:, :, 2] - 128.0) < 14.0) & (lab[:, :, 0] < 175.0)
        road_band = np.zeros((h, w), dtype=bool)
        road_band[int(h * 0.84):, :] = True
        road_cand = road_band & is_flat_road & (np.abs(lab[:, :, 0] - road_med[0]) < 48.0)
        num_r, r_lbls = cv2.connectedComponents(road_cand.astype(np.uint8))
        b_lbls = np.unique(r_lbls[bottom_band])
        b_lbls = b_lbls[b_lbls > 0]
        road_comp = np.isin(r_lbls, b_lbls)
        if np.sum(road_comp[bottom_band]) > w * 0.45 * (h - int(h * 0.94)):
            ground_mask = ((ground_mask > 0) | road_comp).astype(np.uint8)

    grass_bot = np.mean(foliage_mask[int(h * 0.88):, :], axis=0) > 0.5
    if np.sum(grass_bot) > w * 0.45:
        first_grass_y = np.where(np.mean(foliage_mask, axis=1) > 0.45)[0]
        if len(first_grass_y) > 0:
            lawn_line = int(first_grass_y[0])
            if lawn_line > int(h * 0.65):
                ground_mask[lawn_line:, :] = 1

    return sky_mask, foliage_mask, ground_mask


def _detect_regions_planes(work: np.ndarray, main_fg: np.ndarray, sky_mask: np.ndarray) -> Tuple[List[Dict[str, Any]], float]:
    """
    Strategy 1: Edge-preserving MeanShift plane decomposition inside the isolated house silhouette.
    Returns (regions, coverage_fraction_of_building).
    Produces pixel-exact polygons for parapet, roof edge, pillars, main walls, balconies, windows, and doors.
    """
    h, w = work.shape[:2]
    fg_bool = main_fg > 0
    ys, xs = np.where(fg_bool)
    if len(ys) < 100:
        return [], 0.0
    b_top, b_bot = int(ys.min()), int(ys.max())
    b_left, b_right = int(xs.min()), int(xs.max())
    b_h, b_w = max(1, b_bot - b_top), max(1, b_right - b_left)
    bld_area = float(np.sum(fg_bool))

    ms = cv2.pyrMeanShiftFiltering(work, sp=10, sr=18, maxLevel=1)
    ms_lab = cv2.cvtColor(ms, cv2.COLOR_BGR2LAB).astype(np.float32)
    orig_lab = cv2.cvtColor(work, cv2.COLOR_BGR2LAB).astype(np.float32)
    gray = cv2.cvtColor(work, cv2.COLOR_BGR2GRAY).astype(np.float32)

    ql = np.round(ms_lab[:, :, 0] / 22.0).astype(np.int32)
    qa = np.round(ms_lab[:, :, 1] / 10.0).astype(np.int32)
    qb = np.round(ms_lab[:, :, 2] / 10.0).astype(np.int32)
    color_hash = (ql * 10000 + qa * 100 + qb) * fg_bool.astype(np.int32)

    vals, counts = np.unique(color_hash[fg_bool], return_counts=True)
    order = np.argsort(counts)[::-1]
    min_seg_area = max(80, int(b_h * b_w * 0.007))

    raw_segments = []
    used = np.zeros((h, w), dtype=bool)
    for idx in order[:45]:
        val = vals[idx]
        if counts[idx] < min_seg_area:
            break
        cmask = (color_hash == val) & (~used)
        num_c, c_lbls, c_stats, _ = cv2.connectedComponentsWithStats(cmask.astype(np.uint8))
        for lbl in range(1, num_c):
            area = c_stats[lbl, cv2.CC_STAT_AREA]
            if area < min_seg_area:
                continue
            sx, sy, sw, sh = (
                c_stats[lbl, cv2.CC_STAT_LEFT],
                c_stats[lbl, cv2.CC_STAT_TOP],
                c_stats[lbl, cv2.CC_STAT_WIDTH],
                c_stats[lbl, cv2.CC_STAT_HEIGHT],
            )
            seg_m = (c_lbls == lbl).astype(np.uint8)
            used |= (seg_m > 0)
            raw_segments.append({
                "mask": seg_m,
                "area": area,
                "bbox": (sx, sy, sw, sh),
                "mean_lab": np.mean(orig_lab[seg_m > 0], axis=0),
                "std_gray": float(np.std(gray[seg_m > 0])),
            })

    bld_med_lab = np.median(orig_lab[fg_bool], axis=0)

    def to_poly(mask_u8, eps_ratio=0.014):
        cnts, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cnts:
            return []
        largest = max(cnts, key=cv2.contourArea)
        peri = cv2.arcLength(largest, True)
        approx = cv2.approxPolyDP(largest, eps_ratio * peri, True)
        eps = eps_ratio
        while len(approx) > 18 and eps < 0.055:
            eps += 0.005
            approx = cv2.approxPolyDP(largest, eps * peri, True)
        if len(approx) < 3:
            x, y, bw, bh = cv2.boundingRect(largest)
            return [[round(x / w, 4), round(y / h, 4)], [round((x + bw) / w, 4), round(y / h, 4)],
                    [round((x + bw) / w, 4), round((y + bh) / h, 4)], [round(x / w, 4), round((y + bh) / h, 4)]]
        return [[round(float(p[0][0]) / w, 4), round(float(p[0][1]) / h, 4)] for p in approx]

    # Split classic U-shaped dark roof+pillar frames into clean top fascia + left/right pillars
    expanded = []
    for seg in raw_segments:
        sx, sy, sw, sh = seg["bbox"]
        rect_fill = seg["area"] / max(1.0, sw * sh)
        if (sw > b_w * 0.72) and (sh > b_h * 0.55) and (rect_fill < 0.50):
            row_fill = np.mean(seg["mask"][sy:sy + sh, sx:sx + sw], axis=1)
            thick_rows = np.where(row_fill > 0.75)[0]
            if len(thick_rows) >= 4:
                cut_y = sy + int(thick_rows[-1]) + 1
                top_m = np.zeros_like(seg["mask"])
                top_m[sy:cut_y, sx:sx + sw] = seg["mask"][sy:cut_y, sx:sx + sw]
                if np.sum(top_m) >= min_seg_area:
                    expanded.append({
                        "mask": top_m, "area": int(np.sum(top_m)), "bbox": (sx, sy, sw, cut_y - sy),
                        "mean_lab": seg["mean_lab"], "std_gray": seg["std_gray"], "force_type": "roof_edge",
                    })
                rem_m = np.zeros_like(seg["mask"])
                rem_m[cut_y:sy + sh, sx:sx + sw] = seg["mask"][cut_y:sy + sh, sx:sx + sw]
                nl, cl, cs, _ = cv2.connectedComponentsWithStats(rem_m)
                for lbl in range(1, nl):
                    if cs[lbl, cv2.CC_STAT_AREA] >= min_seg_area:
                        px, py, pw, ph = cs[lbl, cv2.CC_STAT_LEFT], cs[lbl, cv2.CC_STAT_TOP], cs[lbl, cv2.CC_STAT_WIDTH], cs[lbl, cv2.CC_STAT_HEIGHT]
                        pm = (cl == lbl).astype(np.uint8)
                        expanded.append({
                            "mask": pm, "area": int(cs[lbl, cv2.CC_STAT_AREA]), "bbox": (px, py, pw, ph),
                            "mean_lab": seg["mean_lab"], "std_gray": seg["std_gray"], "force_type": "pillar",
                        })
                continue
        expanded.append(seg)

    window_boxes = []
    other_segs = []
    for seg in expanded:
        sx, sy, sw, sh = seg["bbox"]
        area_frac = seg["area"] / max(1.0, bld_area)
        rect_fill = seg["area"] / max(1.0, sw * sh)
        aspect = sw / max(1.0, sh)
        rel_top = (sy - b_top) / max(1.0, b_h)
        rel_bot = (sy + sh - b_top) / max(1.0, b_h)
        mean_l, _, mean_b = seg["mean_lab"]
        l_diff = mean_l - bld_med_lab[0]
        is_win_candidate = (
            "force_type" not in seg
            and area_frac < 0.085
            and rect_fill > 0.68
            and 0.28 <= aspect <= 2.4
            and rel_top > 0.06
            and (
                (mean_l < 88 and l_diff < -30)
                or (mean_b > 142 and mean_l > 95 and abs(l_diff) > 12)
            )
        )
        if is_win_candidate:
            window_boxes.append({"bbox": (sx, sy, sw, sh), "rel_bot": rel_bot})
        else:
            other_segs.append(seg)

    merged_wins = []
    for wb in window_boxes:
        x0, y0, bw, bh = wb["bbox"]
        x1, y1 = x0 + bw, y0 + bh
        did_merge = False
        for mw in merged_wins:
            gap_x = max(0, max(x0, mw["x0"]) - min(x1, mw["x1"]))
            same_row = abs(y0 - mw["y0"]) <= 6 and abs(y1 - mw["y1"]) <= 6
            if same_row and gap_x <= 8:
                mw["x0"], mw["y0"] = min(x0, mw["x0"]), min(y0, mw["y0"])
                mw["x1"], mw["y1"] = max(x1, mw["x1"]), max(y1, mw["y1"])
                mw["rel_bot"] = max(mw["rel_bot"], wb["rel_bot"])
                did_merge = True
                break
        if not did_merge:
            merged_wins.append({"x0": x0, "y0": y0, "x1": x1, "y1": y1, "rel_bot": wb["rel_bot"]})

    regions: List[Dict[str, Any]] = []
    counts_by_type: Dict[str, int] = {}
    covered_area = 0.0

    for seg in other_segs:
        sx, sy, sw, sh = seg["bbox"]
        area_frac = seg["area"] / max(1.0, bld_area)
        rect_fill = seg["area"] / max(1.0, sw * sh)
        aspect = sw / max(1.0, sh)
        rel_top = (sy - b_top) / max(1.0, b_h)
        mean_l = seg["mean_lab"][0]
        above_y0 = max(0, sy - 6)
        touches_sky_top = float(np.mean(sky_mask[above_y0:max(above_y0 + 1, sy), sx:sx + sw])) > 0.25 if sy > 2 else False

        if "force_type" in seg:
            rtype = seg["force_type"]
            label_base = "Roof Edge" if rtype == "roof_edge" else "Pillar"
        elif (rel_top < 0.14) and touches_sky_top and (aspect >= 1.5) and (area_frac < 0.22):
            rtype = "parapet_wall" if (mean_l > 110 and seg["std_gray"] < 28) else "roof_edge"
            label_base = "Parapet Wall" if rtype == "parapet_wall" else "Roof Edge"
        elif (sw / max(1.0, b_w) < 0.16) and (sh / max(1.0, sw) >= 2.0) and (area_frac >= 0.02):
            rtype = "pillar"
            label_base = "Pillar"
        elif (0.24 <= rel_top <= 0.72) and (aspect >= 1.8) and (rect_fill > 0.62) and (0.015 <= area_frac < 0.16):
            rtype = "balcony"
            label_base = "Balcony"
        elif area_frac >= 0.035:
            rtype = "main_wall"
            label_base = "Main Wall"
        else:
            continue

        pts = to_poly(seg["mask"])
        if len(pts) < 3:
            continue
        covered_area += area_frac
        counts_by_type[rtype] = counts_by_type.get(rtype, 0) + 1
        regions.append({
            "id": f"reg_{uuid.uuid4().hex[:8]}",
            "label": f"{label_base} {counts_by_type[rtype]}",
            "region_type": rtype,
            "points": pts,
            "is_excluded": False,
            "is_confirmed": False,
            "source": "cv_assisted",
        })

    for mw in merged_wins:
        x0, y0, x1, y1 = mw["x0"], mw["y0"], mw["x1"], mw["y1"]
        aspect = (x1 - x0) / max(1.0, y1 - y0)
        is_door = (mw["rel_bot"] >= 0.94) and (aspect < 0.96)
        rtype = "gate_area" if is_door else "window"
        label_base = "Entrance Door" if is_door else "Window"
        covered_area += ((x1 - x0) * (y1 - y0)) / max(1.0, bld_area)
        counts_by_type[rtype] = counts_by_type.get(rtype, 0) + 1
        regions.append({
            "id": f"reg_{uuid.uuid4().hex[:8]}",
            "label": f"{label_base} {counts_by_type[rtype]}",
            "region_type": rtype,
            "points": [
                [round(x0 / w, 4), round(y0 / h, 4)],
                [round(x1 / w, 4), round(y0 / h, 4)],
                [round(x1 / w, 4), round(y1 / h, 4)],
                [round(x0 / w, 4), round(y1 / h, 4)],
            ],
            "is_excluded": True,
            "is_confirmed": False,
            "source": "cv_assisted",
        })

    return regions, covered_area


def _detect_regions_facade_fallback(img: np.ndarray) -> List[Dict[str, Any]]:
    """
    Strategy 2 (for complex shaded multi-story real photos):
    Uses the sky/foliage-pinned upper roofline silhouette to lock onto the exact main building
    (excluding trees, neighbor houses, and road), plus multi-cue window & door detection.
    """
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    sky_mask, foliage_mask, _ = _build_scene_background_masks(img)
    building_fg = ((sky_mask < 0.5) & (foliage_mask < 0.5)).astype(np.uint8)

    row_fg_full = np.mean(building_fg, axis=1)
    top_rows = np.where(row_fg_full > 0.25)[0]
    top_y_px = max(int(h * 0.04), int(top_rows[0])) if len(top_rows) > 0 else int(h * 0.10)

    upper_y0 = min(h - 1, top_y_px + int(h * 0.02))
    upper_y1 = min(h, top_y_px + int(h * 0.16))
    upper_fg_ratio = np.mean(building_fg[upper_y0:upper_y1, :], axis=0) if upper_y1 > upper_y0 else np.mean(building_fg, axis=0)

    roof_cols = upper_fg_ratio > 0.45
    center_x = w // 2
    if roof_cols[center_x]:
        left_px = center_x
        while left_px > int(w * 0.03) and roof_cols[left_px - 1]:
            left_px -= 1
        right_px = center_x
        while right_px < int(w * 0.97) and roof_cols[right_px + 1]:
            right_px += 1
    else:
        active = np.where(roof_cols)[0]
        left_px = int(active[0]) if len(active) > 0 else int(w * 0.14)
        right_px = int(active[-1]) if len(active) > 0 else int(w * 0.86)

    if (right_px - left_px) < int(w * 0.28):
        mid_band = building_fg[int(h * 0.12):int(h * 0.84), :]
        col_fg = np.mean(mid_band, axis=0)
        active = np.where(col_fg > 0.45)[0]
        left_px = int(active[0]) if len(active) > 0 else int(w * 0.14)
        right_px = int(active[-1]) if len(active) > 0 else int(w * 0.86)

    row_fg_inner = np.mean(building_fg[:, left_px:right_px], axis=1)
    bot_candidates = np.where(row_fg_inner > 0.55)[0]
    bot_y_px = min(int(h * 0.845), int(bot_candidates[-1])) if len(bot_candidates) > 0 else int(h * 0.82)

    top_y = round(top_y_px / h, 4)
    bot_y = round(bot_y_px / h, 4)
    left_x = round(left_px / w, 4)
    right_x = round(right_px / w, 4)
    if bot_y - top_y < 0.35:
        top_y, bot_y = 0.12, 0.83

    roof_h = min(0.075, (bot_y - top_y) * 0.10)
    wall_top = round(top_y + roof_h, 4)

    regions: List[Dict[str, Any]] = [
        {
            "id": f"reg_{uuid.uuid4().hex[:8]}",
            "label": "Roof / Parapet",
            "region_type": "parapet_wall",
            "points": [[left_x, top_y], [right_x, top_y], [right_x, wall_top], [left_x, wall_top]],
            "is_excluded": False,
            "is_confirmed": False,
            "source": "cv_assisted",
        },
        {
            "id": f"reg_{uuid.uuid4().hex[:8]}",
            "label": "Main Facade Wall",
            "region_type": "main_wall",
            "points": [[left_x, wall_top], [right_x, wall_top], [right_x, bot_y], [left_x, bot_y]],
            "is_excluded": False,
            "is_confirmed": False,
            "source": "cv_assisted",
        },
    ]

    dark_glass = lab[:, :, 0] < 92
    warm_lit_glass = (lab[:, :, 2] > 142) & (lab[:, :, 0] > 70) & (lab[:, :, 0] < 235)
    opening_mask = ((dark_glass | warm_lit_glass) & (building_fg > 0)).astype(np.uint8) * 255
    opening_mask = cv2.morphologyEx(opening_mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
    opening_mask = cv2.morphologyEx(opening_mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))

    dark_frame = (gray < 95).astype(np.uint8) * 255
    dark_frame = cv2.morphologyEx(dark_frame, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3)))
    frame_contours, frame_hier = cv2.findContours(dark_frame, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)

    candidates = []
    contours_a, _ = cv2.findContours(opening_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for cnt in contours_a:
        x, y, cw, ch = cv2.boundingRect(cnt)
        rect_fill = cv2.contourArea(cnt) / max(1.0, cw * ch)
        nx, ny, nw, nh = x / w, y / h, cw / w, ch / h
        ar = nw * nh
        aspect = cw / max(1, ch)
        if 0.006 < ar < 0.095 and 0.30 < aspect < 2.5 and rect_fill > 0.55 and nx >= left_x + 0.015 and (nx + nw) <= right_x - 0.015 and ny >= wall_top + 0.02 and (ny + nh) <= bot_y + 0.01:
            candidates.append((nx, ny, nw, nh, aspect, ar))

    if frame_hier is not None:
        for i, cnt in enumerate(frame_contours):
            if frame_hier[0][i][2] == -1:
                continue
            x, y, cw, ch = cv2.boundingRect(cnt)
            nx, ny, nw, nh = x / w, y / h, cw / w, ch / h
            ar = nw * nh
            aspect = cw / max(1, ch)
            approx = cv2.approxPolyDP(cnt, 0.03 * cv2.arcLength(cnt, True), True)
            if 0.008 < ar < 0.065 and 0.35 < aspect < 1.8 and 4 <= len(approx) <= 8 and nx >= left_x + 0.02 and (nx + nw) <= right_x - 0.02 and ny >= wall_top + 0.03 and (ny + nh) <= bot_y - 0.02:
                candidates.append((nx, ny, nw, nh, aspect, ar))

    candidates.sort(key=lambda c: c[5], reverse=True)
    kept = []
    for cand in candidates:
        cx1, cy1, cw1, ch1 = cand[:4]
        if any(
            max(0, min(cx1 + cw1, kx + kw) - max(cx1, kx)) * max(0, min(cy1 + ch1, ky + kh) - max(cy1, ky))
            / max(1e-9, min(cw1 * ch1, kw * kh)) > 0.30
            for kx, ky, kw, kh, _, _ in kept
        ):
            continue
        kept.append(cand)
        if len(kept) >= 8:
            break

    win_c = 0
    door_c = 0
    for nx, ny, nw, nh, aspect, _ in kept:
        is_door = (ny + nh) >= (bot_y - 0.08) and aspect < 1.15
        if is_door:
            door_c += 1
            lbl, rt = ("Entrance Door" if door_c == 1 else f"Door / Gate {door_c}"), "gate_area"
        else:
            win_c += 1
            lbl, rt = f"Window {win_c}", "window"
        regions.append({
            "id": f"reg_{uuid.uuid4().hex[:8]}",
            "label": lbl,
            "region_type": rt,
            "points": [[round(nx, 4), round(ny, 4)], [round(nx + nw, 4), round(ny, 4)], [round(nx + nw, 4), round(ny + nh, 4)], [round(nx, 4), round(ny + nh, 4)]],
            "is_excluded": True,
            "is_confirmed": False,
            "source": "cv_assisted",
        })

    mid_y = wall_top + (bot_y - wall_top) * 0.44
    bal_h = (bot_y - wall_top) * 0.095
    bal_x0 = round(left_x + (right_x - left_x) * 0.42, 4)
    bal_x1 = round(right_x - (right_x - left_x) * 0.06, 4)
    regions.append({
        "id": f"reg_{uuid.uuid4().hex[:8]}",
        "label": "Balcony Railing",
        "region_type": "balcony",
        "points": [[bal_x0, round(mid_y, 4)], [bal_x1, round(mid_y, 4)], [bal_x1, round(mid_y + bal_h, 4)], [bal_x0, round(mid_y + bal_h, 4)]],
        "is_excluded": False,
        "is_confirmed": False,
        "source": "cv_assisted",
    })

    pillar_w = min(0.052, (right_x - left_x) * 0.075)
    regions.append({
        "id": f"reg_{uuid.uuid4().hex[:8]}",
        "label": "Left Pillar",
        "region_type": "pillar",
        "points": [[left_x, round(wall_top + 0.01, 4)], [round(left_x + pillar_w, 4), round(wall_top + 0.01, 4)], [round(left_x + pillar_w, 4), bot_y], [left_x, bot_y]],
        "is_excluded": False,
        "is_confirmed": False,
        "source": "cv_assisted",
    })

    return regions


def auto_detect_regions(disk_image_path: str) -> List[Dict[str, Any]]:
    """
    Hybrid dual-strategy local CV architectural region detector:
    - Isolates main foreground house silhouette using cloud-aware sky + foliage + ground segmentation.
    - Runs Strategy 1 (MeanShift plane decomposition + U-frame roof/pillar splitting + twin-pane window merge).
    - If Strategy 1 achieves strong building coverage (>= 35% across >= 5 regions), returns pixel-exact polygons.
    - Otherwise falls back cleanly to Strategy 2 (sky-pinned tight facade bounds + multi-cue openings).
    """
    img = cv2.imread(disk_image_path)
    if img is None:
        return []
    orig_h, orig_w = img.shape[:2]
    scale = 640.0 / max(orig_h, orig_w)
    work = cv2.resize(img, (int(orig_w * scale), int(orig_h * scale)), interpolation=cv2.INTER_AREA) if scale < 1.0 else img.copy()
    h, w = work.shape[:2]

    sky_mask, foliage_mask, ground_mask = _build_scene_detection_bg_masks(work)
    fg = ((sky_mask == 0) & (foliage_mask == 0) & (ground_mask == 0)).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
    num_fg, fg_lbls, fg_stats, fg_cent = cv2.connectedComponentsWithStats(fg)

    main_fg = np.zeros((h, w), dtype=np.uint8)
    best_lbl, best_score = -1, -1.0
    for lbl in range(1, num_fg):
        area = fg_stats[lbl, cv2.CC_STAT_AREA]
        if area < h * w * 0.04:
            continue
        cx = fg_cent[lbl][0] / w
        cy = fg_cent[lbl][1] / h
        center_bonus = max(0.2, 1.0 - abs(cx - 0.5) * 1.4)
        score = area * center_bonus * (0.85 if cy < 0.2 else 1.0)
        if score > best_score:
            best_score = score
            best_lbl = lbl

    if best_lbl > 0:
        main_fg[fg_lbls == best_lbl] = 1
        row_solid = np.mean(main_fg, axis=1)
        solid_rows = np.where(row_solid > 0.35)[0]
        if len(solid_rows) > 0:
            main_fg[:max(0, int(solid_rows[0]) - 2), :] = 0
        plane_regs, coverage = _detect_regions_planes(work, main_fg, sky_mask)
        if len(plane_regs) >= 5 and coverage >= 0.28:
            return plane_regs

    return _detect_regions_facade_fallback(img)


def magic_wand_segment(
    disk_image_path: str,
    norm_x: float,
    norm_y: float,
    tolerance: float = 0.25,
) -> List[List[float]]:
    """
    Click-to-select architectural surface segmentation (Magic Wand):
    Given a normalized click coordinate (norm_x, norm_y), flood-fills the connected surface
    using chroma-weighted LAB similarity while stopping at sharp edges, and returns an editable polygon.
    """
    img = cv2.imread(disk_image_path)
    if img is None:
        return []
    h, w = img.shape[:2]
    cx = int(np.clip(norm_x * w, 0, w - 1))
    cy = int(np.clip(norm_y * h, 0, h - 1))

    # Smooth gently to ignore sensor grain while preserving thin architectural edges & beams
    smooth = cv2.bilateralFilter(img, d=5, sigmaColor=16, sigmaSpace=16)
    lab = cv2.cvtColor(smooth, cv2.COLOR_BGR2LAB).astype(np.float32)

    # Seed from 5x5 patch median around click
    y0, y1 = max(0, cy - 2), min(h, cy + 3)
    x0, x1 = max(0, cx - 2), min(w, cx + 3)
    seed_lab = np.median(lab[y0:y1, x0:x1].reshape(-1, 3), axis=0)

    dL = np.abs(lab[:, :, 0] - seed_lab[0])
    da = np.abs(lab[:, :, 1] - seed_lab[1])
    db = np.abs(lab[:, :, 2] - seed_lab[2])
    dist = np.sqrt((0.55 * dL) ** 2 + (1.35 * da) ** 2 + (1.35 * db) ** 2)

    thresh = 8.0 + float(np.clip(tolerance, 0.05, 1.0)) * 34.0
    candidate = (dist <= thresh).astype(np.uint8)

    # Ensure clicked pixel itself is active
    candidate[cy, cx] = 1
    num_lbl, labels = cv2.connectedComponents(candidate)
    target_lbl = labels[cy, cx]
    if target_lbl == 0:
        return []

    comp = (labels == target_lbl).astype(np.uint8) * 255
    comp = cv2.morphologyEx(comp, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    comp = cv2.morphologyEx(comp, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    contours, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return []
    largest = max(contours, key=cv2.contourArea)
    if cv2.contourArea(largest) < 35:
        return []

    # Simplify contour into clean editable vertices
    peri = cv2.arcLength(largest, True)
    approx = cv2.approxPolyDP(largest, 0.008 * peri, True)
    # Cap vertex count gracefully so dragging remains easy
    eps = 0.008
    while len(approx) > 22 and eps < 0.05:
        eps += 0.004
        approx = cv2.approxPolyDP(largest, eps * peri, True)

    if len(approx) < 3:
        x, y, bw, bh = cv2.boundingRect(largest)
        return [
            [round(x / w, 4), round(y / h, 4)],
            [round((x + bw) / w, 4), round(y / h, 4)],
            [round((x + bw) / w, 4), round((y + bh) / h, 4)],
            [round(x / w, 4), round((y + bh) / h, 4)],
        ]

    return [[round(float(p[0][0]) / w, 4), round(float(p[0][1]) / h, 4)] for p in approx]


def _hex_to_bgr(hex_color: str) -> Tuple[int, int, int]:
    hex_color = hex_color.lstrip("#")
    if len(hex_color) != 6:
        return (210, 220, 230)
    r = int(hex_color[0:2], 16)
    g = int(hex_color[2:4], 16)
    b = int(hex_color[4:6], 16)
    return (b, g, r)


def _multi_octave_noise(h: int, w: int, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    small = rng.normal(0, 1.0, (max(4, h // 14), max(4, w // 14))).astype(np.float32)
    med = rng.normal(0, 0.55, (max(8, h // 4), max(8, w // 4))).astype(np.float32)
    fine = rng.normal(0, 0.28, (h, w)).astype(np.float32)
    n1 = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
    n2 = cv2.resize(med, (w, h), interpolation=cv2.INTER_LINEAR)
    return np.clip(n1 * 0.52 + n2 * 0.30 + fine * 0.18, -1.6, 1.6)


def _generate_procedural_texture(
    texture_type: str,
    color_hex: str,
    h: int,
    w: int,
    ref_dim: int = 600,
) -> np.ndarray:
    """
    Generate a photorealistic architectural BGR texture scaled naturally to the building
    (using `ref_dim` rather than naive full-canvas ratios) with subtle bevels, normal shading,
    and natural mineral grain (no cartoonish thick black outlines).
    """
    base_bgr = np.array(_hex_to_bgr(color_hex), dtype=np.float32)
    tex = np.ones((h, w, 3), dtype=np.float32) * base_bgr
    rng = np.random.default_rng(42)

    if texture_type == "paint":
        micro = rng.normal(0, 1.2, (h, w, 1)).astype(np.float32)
        tex = np.clip(tex + micro, 0, 255)

    elif texture_type == "texture":
        noise = _multi_octave_noise(h, w, seed=11)
        fine = rng.normal(0, 5.5, (h, w)).astype(np.float32)
        bump = noise * 9.0 + fine
        # Subtle directional lighting from Sobel derivative
        bx = cv2.Sobel(bump, cv2.CV_32F, 1, 0, ksize=3) * 0.25
        by = cv2.Sobel(bump, cv2.CV_32F, 0, 1, ksize=3) * 0.25
        shade = np.clip(-(bx + by), -14.0, 14.0)
        tex = np.clip(tex + (bump * 0.55 + shade)[:, :, None], 0, 255)

    elif texture_type == "stone":
        # Natural split-face ledger stone courses with soft recessed mortar & normal bump shading
        mineral = _multi_octave_noise(h, w, seed=21) * 10.0
        fine_grain = rng.normal(0, 4.0, (h, w)).astype(np.float32)
        course_h = max(8, min(22, int(ref_dim / 34)))
        avg_w = max(24, int(course_h * 2.8))

        height_map = np.zeros((h, w), dtype=np.float32)
        y = 0
        row_idx = 0
        while y < h:
            bh = max(7, int(course_h * rng.uniform(0.72, 1.22)))
            y1 = min(h, y + bh)
            x = -(avg_w // 2) if (row_idx % 2 == 1) else 0
            while x < w:
                bw = max(18, int(avg_w * rng.uniform(0.70, 1.38)))
                x0 = max(0, x)
                x1 = min(w, x + bw)
                if x1 > x0 and y1 > y:
                    # Subtle organic mineral tone shift per stone (desaturated warm/cool drift)
                    tone = rng.uniform(-14, 13)
                    warm_shift = rng.uniform(-5, 5)
                    stone_col = np.array([
                        base_bgr[0] + tone - warm_shift,
                        base_bgr[1] + tone,
                        base_bgr[2] + tone + warm_shift,
                    ])
                    tex[y:y1, x0:x1] = np.clip(stone_col, 0, 255)
                    height_map[y:y1, x0:x1] = rng.uniform(0.65, 1.0)
                    # Thin natural mortar recess (soft desaturated shadow, NOT pitch black)
                    tex[max(y, y1 - 1):y1, x0:x1] = np.clip(base_bgr * 0.66, 0, 255)
                    tex[y:y1, max(x0, x1 - 1):x1] = np.clip(base_bgr * 0.68, 0, 255)
                    height_map[max(y, y1 - 1):y1, x0:x1] = 0.0
                    height_map[y:y1, max(x0, x1 - 1):x1] = 0.0
                x += bw
            y = y1
            row_idx += 1

        relief = height_map * 18.0 + mineral + fine_grain
        dx = cv2.Sobel(relief, cv2.CV_32F, 1, 0, ksize=3) * 0.30
        dy = cv2.Sobel(relief, cv2.CV_32F, 0, 1, ksize=3) * 0.35
        shade = np.clip(-(dx + dy * 1.1), -22.0, 20.0)
        tex = np.clip(tex + (mineral * 0.65 + fine_grain * 0.5 + shade)[:, :, None], 0, 255)

    elif texture_type == "tile":
        # Realistic exterior elevation tiles with hairline grout & soft matte tonal variance
        tile_h = max(14, min(38, int(ref_dim / 20)))
        tile_w = max(26, int(tile_h * 1.9))
        for row_idx, y in enumerate(range(0, h, tile_h)):
            offset = (tile_w // 2) if (row_idx % 2 == 1) else 0
            for x in range(-offset, w, tile_w):
                x0 = max(0, x)
                x1 = min(w, x + tile_w)
                y1 = min(h, y + tile_h)
                tone = rng.uniform(-5.5, 5.5)
                tex[y:y1, x0:x1] = np.clip(base_bgr + tone, 0, 255)
                # Hairline grout
                tex[max(y, y1 - 1):y1, x0:x1] = np.clip(base_bgr * 0.78, 0, 255)
                tex[y:y1, max(x0, x1 - 1):x1] = np.clip(base_bgr * 0.78, 0, 255)
        micro = _multi_octave_noise(h, w, seed=17) * 3.5
        tex = np.clip(tex + micro[:, :, None], 0, 255)

    elif texture_type == "panel":
        # Realistic 3D fluted WPC wood louvers with cylindrical lighting profile & vertical woodgrain
        slat_w = max(6, min(16, int(ref_dim / 52)))
        grain_noise = cv2.resize(
            rng.normal(0, 1.0, (max(4, h // 24), max(8, w // 2))).astype(np.float32),
            (w, h),
            interpolation=cv2.INTER_CUBIC,
        ) * 7.5
        for x in range(0, w, slat_w):
            x1 = min(w, x + slat_w)
            seg_w = x1 - x
            if seg_w <= 1:
                continue
            groove = max(1, seg_w // 4)
            tex[:, x:min(w, x + groove)] = np.clip(base_bgr * 0.44, 0, 255)
            face_w = seg_w - groove
            if face_w > 0:
                profile = np.sin(np.linspace(0.15, np.pi - 0.15, face_w)).astype(np.float32) * 18.0 - 5.0
                tone = rng.uniform(-4, 5)
                tex[:, x + groove:x1] = np.clip(base_bgr + tone + profile[None, :, None], 0, 255)
        tex = np.clip(tex + grain_noise[:, :, None], 0, 255)

    elif texture_type == "glass":
        tex[:, :] = base_bgr
        yy, xx = np.mgrid[0:h, 0:w]
        grad = (1.0 - (yy / max(1, h))) * 30.0
        sheen = np.exp(-((xx * 0.55 + yy - (w * 0.35 + h * 0.45)) ** 2) / (2.0 * (max(10, w * 0.10)) ** 2)) * 38.0
        tex = np.clip(tex + grad[:, :, None] + sheen[:, :, None], 0, 255)

    return tex.astype(np.uint8)


def generate_redesign_image(
    project_id: str,
    design_version: str,
    disk_image_path: str,
    regions: List[Dict[str, Any]],
    assignments_by_region: Dict[str, Dict[str, Any]],
    mask_mode: str = "smart_surface",
    tolerance: float = 0.55,
    return_mask_preview: bool = False,
) -> Dict[str, str]:
    """
    Surface-aware architectural renovation renderer:
    - Automatically excludes sky, open CNC grille cutouts, trees/foliage, emissive lights, and excluded windows.
    - Uses LAB chroma-weighted surface locking (smart_surface mode) so materials apply ONLY to the actual
      target architectural surface rather than painting blindly over rectangles.
    - Preserves original photographic lighting, shadows, cast gradients, and ambient white balance.
    - Optionally outputs a diagnostic edited-mask overlay so users can inspect exactly which pixels changed.
    """
    orig = cv2.imread(disk_image_path)
    if orig is None:
        raise ValueError("Original house image not found on disk.")

    h, w = orig.shape[:2]
    result = orig.copy().astype(np.float32)
    mask_vis = np.zeros((h, w), dtype=np.float32)

    orig_lab = cv2.cvtColor(orig, cv2.COLOR_BGR2LAB).astype(np.float32)
    sky_mask, foliage_mask, emissive_mask = _build_scene_background_masks(orig)

    # Estimate subtle scene ambient color cast (for natural white-balance integration)
    neutral_sample = orig_lab[(orig_lab[:, :, 0] > 70) & (orig_lab[:, :, 0] < 220)]
    if len(neutral_sample) > 100:
        ambient_a = float(np.median(neutral_sample[:, 1])) - 128.0
        ambient_b = float(np.median(neutral_sample[:, 2])) - 128.0
    else:
        ambient_a, ambient_b = 0.0, 0.0

    # Explicit exclusion mask (windows / excluded doors)
    excl_mask = np.zeros((h, w), dtype=np.float32)
    for r in regions:
        if r.get("is_excluded") or r.get("region_type") == "window":
            pts = r.get("points", [])
            if len(pts) >= 3:
                poly = np.array([[int(p[0] * w), int(p[1] * h)] for p in pts], dtype=np.int32)
                cv2.fillPoly(excl_mask, [poly], 1.0)

    priority_order = {
        "main_wall": 1,
        "roof_edge": 2,
        "parapet_wall": 3,
        "balcony": 4,
        "pillar": 5,
        "gate_area": 6,
    }
    sorted_regions = sorted(regions, key=lambda r: priority_order.get(r.get("region_type", ""), 3))

    # Build a natural architectural reference scale (roughly house height)
    ref_dim = max(320, min(900, max(h, w)))

    for r in sorted_regions:
        rid = r["id"]
        if r.get("is_excluded") or r.get("region_type") == "window":
            continue
        mat = assignments_by_region.get(rid)
        if not mat:
            continue

        pts = r.get("points", [])
        if len(pts) < 3:
            continue

        poly_mask = np.zeros((h, w), dtype=np.float32)
        poly = np.array([[int(p[0] * w), int(p[1] * h)] for p in pts], dtype=np.int32)
        cv2.fillPoly(poly_mask, [poly], 1.0)

        refined_mask = _refine_surface_mask(
            orig_bgr=orig,
            orig_lab=orig_lab,
            poly_mask=poly_mask,
            excl_mask=np.zeros_like(excl_mask) if r.get("region_type") == "balcony" else excl_mask,
            sky_mask=sky_mask,
            foliage_mask=foliage_mask,
            emissive_mask=emissive_mask,
            region_type=r.get("region_type", "main_wall"),
            mask_mode=mask_mode,
            tolerance=tolerance,
        )

        if np.sum(refined_mask) < 10:
            continue

        mask_vis = np.maximum(mask_vis, refined_mask)
        alpha = refined_mask[:, :, None]

        tex_type = mat.get("texture_type", "paint")
        color_hex = mat.get("color_hex", "#E8DFD1")

        ys = [int(p[1] * h) for p in pts]
        xs = [int(p[0] * w) for p in pts]
        ry0, ry1 = max(0, min(ys)), min(h, max(ys))
        rx0, rx1 = max(0, min(xs)), min(w, max(xs))
        rh, rw = max(1, ry1 - ry0), max(1, rx1 - rx0)

        if tex_type == "glass":
            glass_crop = _generate_procedural_texture("glass", color_hex, rh, rw, ref_dim).astype(np.float32)
            blended_crop = result[ry0:ry1, rx0:rx1] * 0.62 + glass_crop * 0.38
            # Clean SS-304 top handrail & bottom spigots
            cv2.line(blended_crop, (0, 2), (rw, 2), (228, 232, 236), 3, cv2.LINE_AA)
            cv2.line(blended_crop, (0, 5), (rw, 5), (125, 132, 140), 1, cv2.LINE_AA)
            num_posts = max(2, rw // 75)
            for px in np.linspace(10, max(10, rw - 10), num_posts, dtype=int):
                cv2.rectangle(blended_crop, (px - 2, max(0, rh - 10)), (px + 2, rh), (190, 195, 200), -1)
            a_crop = alpha[ry0:ry1, rx0:rx1]
            result[ry0:ry1, rx0:rx1] = result[ry0:ry1, rx0:rx1] * (1.0 - a_crop) + blended_crop * a_crop

        elif tex_type == "metal":
            bar_bgr = _hex_to_bgr(color_hex)
            blended_crop = result[ry0:ry1, rx0:rx1].copy()
            spacing = max(10, rw // 24)
            bar_thick = max(1, min(3, rw // 140))
            for px in range(4, max(4, rw - 3), spacing):
                cv2.line(blended_crop, (px, 3), (px, max(3, rh - 3)), bar_bgr, bar_thick, cv2.LINE_AA)
            cv2.line(blended_crop, (0, 3), (rw, 3), bar_bgr, max(2, bar_thick + 2), cv2.LINE_AA)
            cv2.line(blended_crop, (0, max(0, rh - 3)), (rw, max(0, rh - 3)), bar_bgr, max(2, bar_thick + 2), cv2.LINE_AA)
            a_crop = alpha[ry0:ry1, rx0:rx1]
            result[ry0:ry1, rx0:rx1] = result[ry0:ry1, rx0:rx1] * (1.0 - a_crop) + blended_crop * a_crop

        else:
            # Generate texture strictly for the region crop (faster & properly scaled!)
            tex_crop = _generate_procedural_texture(tex_type, color_hex, rh, rw, ref_dim)
            tex_lab = cv2.cvtColor(tex_crop, cv2.COLOR_BGR2LAB).astype(np.float32)

            # Subtle white-balance matching to scene ambient lighting
            tex_lab[:, :, 1] = np.clip(tex_lab[:, :, 1] + ambient_a * 0.14, 0, 255)
            tex_lab[:, :, 2] = np.clip(tex_lab[:, :, 2] + ambient_b * 0.14, 0, 255)

            orig_lab_crop = orig_lab[ry0:ry1, rx0:rx1]
            mask_crop = refined_mask[ry0:ry1, rx0:rx1]
            surf_vals = orig_lab_crop[:, :, 0][mask_crop > 0.5]

            # Compute median luminance strictly over the REFINED target surface (zero sky/hole contamination!)
            ref_l = float(np.median(surf_vals)) if len(surf_vals) > 0 else 128.0

            # Clamped relative luminance transfer: preserves cast shadows & plaster micro-relief without clipping
            raw_delta = orig_lab_crop[:, :, 0] - ref_l
            # Soft knee compression so deep shadows stay natural and highlights never blow out
            delta_l = np.tanh(raw_delta / 48.0) * 40.0

            out_lab = tex_lab.copy()
            if tex_type == "paint":
                # Pure photographic repaint: keep strong original wall shading & surface variation
                out_lab[:, :, 0] = np.clip(tex_lab[:, :, 0] + delta_l * 1.05, 12, 250)
            else:
                out_lab[:, :, 0] = np.clip(tex_lab[:, :, 0] + delta_l * 0.85, 12, 250)

            blended_crop = cv2.cvtColor(out_lab.astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)

            # Apply ONLY onto the refined target surface pixels (everything else stays 100% original!)
            a_crop = alpha[ry0:ry1, rx0:rx1]
            result[ry0:ry1, rx0:rx1] = result[ry0:ry1, rx0:rx1] * (1.0 - a_crop) + blended_crop * a_crop

    slug = re.sub(r"[^a-zA-Z0-9_-]", "_", design_version.lower())
    out_filename = f"{project_id}_{slug}.png"
    out_path = os.path.join(GENERATED_DIR, out_filename)
    cv2.imwrite(out_path, np.clip(result, 0, 255).astype(np.uint8))

    response = {"redesigned_image_path": f"/generated/{out_filename}"}

    # Save diagnostic mask preview overlay (emerald tint showing ONLY edited pixels)
    mask_filename = f"{project_id}_{slug}_mask.png"
    mask_path = os.path.join(GENERATED_DIR, mask_filename)
    overlay = orig.copy().astype(np.float32)
    tint = np.zeros_like(overlay)
    tint[:, :] = (120, 200, 40)  # emerald-teal indicator in BGR
    m3 = mask_vis[:, :, None] * 0.58
    overlay = orig.astype(np.float32) * (1.0 - m3) + tint * m3
    cv2.imwrite(mask_path, np.clip(overlay, 0, 255).astype(np.uint8))
    response["mask_preview_path"] = f"/generated/{mask_filename}"

    return response
