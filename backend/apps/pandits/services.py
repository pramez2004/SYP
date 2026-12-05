import math
from typing import Iterable, Optional

from apps.festivals.models import LifeRitual

from .models import PanditProfile


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in kilometers rounded to 1 decimal place."""
    radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(radius_km * c, 1)


def _city_match_tier(pandit: PanditProfile, city_lower: Optional[str]) -> int:
    if not city_lower:
        return 0
    if (pandit.city or '').strip().lower() == city_lower:
        return 0
    served = [str(area).strip().lower() for area in (pandit.service_areas or [])]
    if city_lower in served:
        return 1
    return 2


def _build_match_reason(
    pandit: PanditProfile,
    ritual: Optional[LifeRitual],
    ritual_matched: bool,
    city_lower: Optional[str],
    distance_km: Optional[float],
) -> str:
    parts = []
    if ritual is not None and ritual_matched:
        parts.append(f'Specialist in {ritual.name_en}')
    elif pandit.qualification:
        parts.append(pandit.qualification)
    else:
        parts.append(pandit.tradition.capitalize())

    location = pandit.city or ''
    if city_lower and _city_match_tier(pandit, city_lower) == 1:
        location = f'Serves {city_lower.title()}'

    if distance_km is not None:
        loc_part = f'{location} ({distance_km:.1f} km)' if location else f'{distance_km:.1f} km away'
    else:
        loc_part = location

    if loc_part:
        parts.append(loc_part)

    if len(parts) < 2 and pandit.years_experience:
        parts.append(f'{pandit.years_experience} yrs exp')

    return ' · '.join(parts)


def rank_pandits(
    pandits: Iterable[PanditProfile],
    city: Optional[str] = None,
    tradition: Optional[str] = None,
    ritual: Optional[LifeRitual] = None,
    lat: Optional[float] = None,
    lng: Optional[float] = None,
):
    """
    Score and sort PanditProfile instances by:
      1. Matching specialty ritual (if requested)
      2. City match tier (home city -> service_areas -> other)
      3. Nearest Haversine distance (when lat/lng provided)
      4. Matching tradition (if requested)
      5. Currently available, highest average_rating, years_experience
    Attaches transient `_distance_km` and `_match_reason` attributes on each item.
    """
    city_lower = city.strip().lower() if city and city.strip() else None
    tradition_lower = tradition.strip().lower() if tradition and tradition.strip() else None
    ritual_id = ritual.id if ritual is not None else None

    scored = []
    for pandit in pandits:
        distance_km = None
        if (
            lat is not None
            and lng is not None
            and pandit.latitude is not None
            and pandit.longitude is not None
        ):
            distance_km = haversine_km(
                lat,
                lng,
                float(pandit.latitude),
                float(pandit.longitude),
            )

        ritual_matched = False
        if ritual_id is not None:
            specialty_ids = {sp.id for sp in pandit.specialties.all()}
            ritual_matched = ritual_id in specialty_ids

        city_tier = _city_match_tier(pandit, city_lower)
        tradition_mismatch = (
            0
            if (not tradition_lower or (pandit.tradition or '').strip().lower() == tradition_lower)
            else 1
        )
        ritual_mismatch = 0 if (ritual_id is None or ritual_matched) else 1
        unavailable_flag = 0 if pandit.is_available else 1

        pandit._distance_km = distance_km
        pandit._match_reason = _build_match_reason(
            pandit=pandit,
            ritual=ritual,
            ritual_matched=ritual_matched,
            city_lower=city_lower,
            distance_km=distance_km,
        )

        sort_key = (
            ritual_mismatch,
            city_tier,
            distance_km if distance_km is not None else float('inf'),
            tradition_mismatch,
            unavailable_flag,
            -float(pandit.average_rating or 0),
            -int(pandit.years_experience or 0),
            pandit.id,
        )
        scored.append((sort_key, pandit))

    scored.sort(key=lambda pair: pair[0])
    return [pair[1] for pair in scored]
