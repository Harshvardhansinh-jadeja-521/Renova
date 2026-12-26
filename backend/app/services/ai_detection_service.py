import os
import io
import json
import uuid
import hashlib
import base64
import re
import asyncio
from typing import List, Dict, Any, Optional
import httpx
from PIL import Image

VALID_TYPES = {
    "main_wall",
    "window",
    "balcony",
    "pillar",
    "parapet_wall",
    "gate_area",
    "roof_edge",
}

# Ordered fastest & most reliable first (benchmarked ~2.2s with keep-alive + 768px JPEG)
DEFAULT_VISION_MODELS = [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-helium",
]

CACHE_FILE = os.path.join(os.getenv("MASKS_DIR", "masks"), ".detect_cache.json")
_DETECTION_CACHE: Dict[str, List[Dict[str, Any]]] = {}
_CACHE_LOADED = False
_HTTP_CLIENT: Optional[httpx.AsyncClient] = None


def _get_client() -> httpx.AsyncClient:
    global _HTTP_CLIENT
    if _HTTP_CLIENT is None or _HTTP_CLIENT.is_closed:
        _HTTP_CLIENT = httpx.AsyncClient(
            limits=httpx.Limits(max_keepalive_connections=8, max_connections=16, keepalive_expiry=120.0),
            timeout=httpx.Timeout(18.0, connect=5.0),
        )
    return _HTTP_CLIENT


def _load_disk_cache():
    global _CACHE_LOADED, _DETECTION_CACHE
    if _CACHE_LOADED:
        return
    _CACHE_LOADED = True
    try:
        if os.path.exists(CACHE_FILE):
            with open(CACHE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    _DETECTION_CACHE.update(data)
    except Exception:
        pass


def _save_disk_cache():
    try:
        os.makedirs(os.path.dirname(CACHE_FILE) or ".", exist_ok=True)
        # Keep cache compact (latest 100 unique images)
        if len(_DETECTION_CACHE) > 100:
            for k in list(_DETECTION_CACHE.keys())[:-100]:
                _DETECTION_CACHE.pop(k, None)
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(_DETECTION_CACHE, f)
    except Exception:
        pass


def is_ai_detection_configured() -> bool:
    return bool(os.getenv("GEMINI_API_KEY", "").strip())


def _extract_json_array(text: str) -> Optional[List[Dict[str, Any]]]:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
        if isinstance(data, list):
            return data
        if isinstance(data, dict) and isinstance(data.get("regions"), list):
            return data["regions"]
    except Exception:
        match = re.search(r"\[.*\]", text, re.DOTALL)
        if match:
            try:
                data = json.loads(match.group(0))
                if isinstance(data, list):
                    return data
            except Exception:
                return None
    return None


def _normalize_coord(val: float) -> float:
    v = float(val)
    if v > 1.5:
        v = v / 1000.0
    return round(max(0.0, min(1.0, v)), 4)


def _parse_regions(parsed: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    regions: List[Dict[str, Any]] = []
    for item in parsed:
        if not isinstance(item, dict):
            continue
        rtype = str(item.get("region_type", "")).strip()
        if rtype not in VALID_TYPES:
            continue

        clean_pts: List[List[float]] = []
        pts = item.get("points")
        box = item.get("box_2d")

        if isinstance(pts, list) and len(pts) >= 3:
            for p in pts:
                if isinstance(p, (list, tuple)) and len(p) >= 2:
                    try:
                        clean_pts.append([_normalize_coord(p[0]), _normalize_coord(p[1])])
                    except Exception:
                        continue
        elif isinstance(box, (list, tuple)) and len(box) == 4:
            try:
                ymin, xmin, ymax, xmax = [_normalize_coord(v) for v in box]
                if xmax > xmin and ymax > ymin:
                    clean_pts = [[xmin, ymin], [xmax, ymin], [xmax, ymax], [xmin, ymax]]
            except Exception:
                pass

        if len(clean_pts) < 3:
            continue

        xs = [p[0] for p in clean_pts]
        ys = [p[1] for p in clean_pts]
        if (max(xs) - min(xs)) < 0.015 or (max(ys) - min(ys)) < 0.015:
            continue

        regions.append({
            "id": f"reg_{uuid.uuid4().hex[:8]}",
            "label": str(item.get("label") or rtype.replace("_", " ").title())[:48],
            "region_type": rtype,
            "points": clean_pts,
            "is_excluded": bool(item.get("is_excluded", rtype in ("window", "gate_area"))),
            "is_confirmed": False,
            "source": "ai_assisted",
        })
    return regions


def _prepare_fast_jpeg(disk_image_path: str, max_dim: int = 768) -> tuple[str, str]:
    with open(disk_image_path, "rb") as f:
        raw = f.read()
    digest = hashlib.sha256(raw).hexdigest()

    im = Image.open(io.BytesIO(raw)).convert("RGB")
    im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=78, optimize=True)
    return digest, base64.b64encode(buf.getvalue()).decode("utf-8")


def _clone_with_fresh_ids(regions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [{**r, "id": f"reg_{uuid.uuid4().hex[:8]}", "points": [list(p) for p in r["points"]]} for r in regions]


async def _call_single_model(
    client: httpx.AsyncClient,
    api_key: str,
    model: str,
    payload: Dict[str, Any],
    req_timeout: float,
) -> Optional[List[Dict[str, Any]]]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    try:
        resp = await client.post(url, params={"key": api_key}, json=payload, timeout=req_timeout)
        if resp.status_code != 200:
            return None
        data = resp.json()
        raw_text = ""
        for cand in data.get("candidates", []):
            for part in cand.get("content", {}).get("parts", []):
                if "text" in part:
                    raw_text += part["text"]
        parsed = _extract_json_array(raw_text)
        if not parsed:
            return None
        regions = _parse_regions(parsed)
        return regions if len(regions) >= 2 else None
    except Exception:
        return None


async def detect_regions_with_gemini(disk_image_path: str) -> Optional[List[Dict[str, Any]]]:
    """
    Ultra-fast Gemini Vision detection (~2.2s cold, <0.01s cached):
    - Reuses persistent HTTP keep-alive connection pool.
    - Sends compact 768px JPEG (~48 KB) with concise token-lean prompt.
    - Persists cache to disk by image SHA-256 so repeat requests stay instant across restarts.
    - Uses hedged request racing if primary takes > 4.0s.
    """
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or not os.path.exists(disk_image_path):
        return None

    _load_disk_cache()
    digest, img_b64 = _prepare_fast_jpeg(disk_image_path)
    if digest in _DETECTION_CACHE:
        return _clone_with_fresh_ids(_DETECTION_CACHE[digest])

    custom_model = os.getenv("GEMINI_VISION_MODEL", "").strip()
    models = ([custom_model] if custom_model else []) + [
        m for m in DEFAULT_VISION_MODELS if m != custom_model
    ]

    prompt = (
        "Detect ONLY main foreground house components (exclude sky, trees, plants, grass, road, neighbors, watermarks). "
        'Return JSON array ONLY: [{"label":"...","region_type":"main_wall|window|balcony|pillar|parapet_wall|gate_area|roof_edge",'
        '"is_excluded":true/false,"points":[[x,y],...]}] normalized 0..1. Include every window and door.'
    )

    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": "image/jpeg", "data": img_b64}},
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }

    client = _get_client()

    # Try primary immediately; if slow (> 4.0s), hedge with secondary model in parallel!
    primary = asyncio.create_task(_call_single_model(client, api_key, models[0], payload, 12.0))
    done, _ = await asyncio.wait({primary}, timeout=4.0)
    if done:
        res = primary.result()
        if res:
            _DETECTION_CACHE[digest] = res
            _save_disk_cache()
            return _clone_with_fresh_ids(res)
        # Primary failed fast (e.g. 503): try remaining models quickly
        for model in models[1:]:
            t_out = 20.0 if model == "gemini-helium" else 10.0
            res = await _call_single_model(client, api_key, model, payload, t_out)
            if res:
                _DETECTION_CACHE[digest] = res
                _save_disk_cache()
                return _clone_with_fresh_ids(res)
        return None

    # Primary still running past 4.0s -> launch backup in parallel and take first success!
    backup = asyncio.create_task(_call_single_model(client, api_key, models[1], payload, 10.0))
    pending = {primary, backup}
    while pending:
        done, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            res = task.result()
            if res:
                for p in pending:
                    p.cancel()
                _DETECTION_CACHE[digest] = res
                _save_disk_cache()
                return _clone_with_fresh_ids(res)

    return None
