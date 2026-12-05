import json
import math
import re
from decimal import Decimal

from django.conf import settings
from django.db.models import Q

from apps.festivals.models import to_nepali_digits
from apps.marketplace.models import Product

from .groq_client import call_groq_chat

SCALING_FIXED_SACRED = 'fixed_sacred'
SCALING_DECOR_LIGHTING = 'decor_lighting'
SCALING_CONSUMABLE_FOOD = 'consumable_food'

SPACE_LABELS = {
    'puja_room': ('Puja Room', 'पूजा कोठा'),
    'full_home': ('Full Home', 'पूरा घर'),
    'courtyard': ('Courtyard / Event', 'आँगन / समारोह स्थल'),
}

DECOR_SPACE_QUANTITIES = {
    'puja_room': {'essential': 1, 'standard': 1, 'grand': 2},
    'full_home': {'essential': 2, 'standard': 3, 'grand': 4},
    'courtyard': {'essential': 4, 'standard': 5, 'grand': 6},
}

TIER_META = {
    'essential': {
        'recommended': False,
        'title_en': 'Essential Puja Pack',
        'title_ne': 'आधारभूत पूजा प्याकेज',
        'summary_en': 'Core reusable sacred items with baseline guest consumables and puja room lighting.',
        'summary_ne': 'मुख्य पूजा सामग्री, आधारभूत प्रसाद र आवश्यक बत्ती सजावट सहितको किफायती प्याकेज।',
    },
    'standard': {
        'recommended': True,
        'title_en': 'Standard Family Pack',
        'title_ne': 'सिफारिस गरिएको पारिवारिक प्याकेज',
        'summary_en': 'Balanced sacred essentials, guest-scaled sagun/prasad, and space-matched garlands & diyo.',
        'summary_ne': 'पाहुना संख्या अनुसारको प्रसाद/सगुन र घरको आकार अनुसारको दियो-माला सहितको सन्तुलित प्याकेज।',
    },
    'grand': {
        'recommended': False,
        'title_en': 'Grand Utsav Pack',
        'title_ne': 'भव्य उत्सव प्याकेज',
        'summary_en': 'Complete ritualware, generous hospitality-buffered prasad, and full festive decor & lighting.',
        'summary_ne': 'पूर्ण पूजा सामग्री, अतिरिक्त अतिथि सत्कारका परिकार र भव्य सजावट-बत्ती सहितको उत्सव प्याकेज।',
    },
}

_FIXED_SACRED_TERMS = (
    'kalash',
    'thali',
    'brass',
    'copper',
    'tamra',
    'bell',
    'ghanti',
    'ghanta',
    'singing bowl',
    'janai',
    'sacred thread',
    'ritual book',
    'panchanga',
    'shastra',
    'murti',
    'idol',
    'shankha',
    'conch',
    'panchapatra',
    'achamani',
    'sukunda',
    'karuwa',
    'rudraksha',
    'havan kund',
    'damaru',
    'कलश',
    'थाली',
    'पित्तल',
    'तामा',
    'घण्टी',
    'जनै',
    'शंख',
    'सुकुन्दा',
)

_DECOR_LIGHTING_TERMS = (
    'diyo',
    'diya',
    'candle',
    'batti',
    'wick',
    'garland',
    'marigold',
    'sayapatri',
    'makhamali',
    'flower',
    'phool',
    'toran',
    'prayer flag',
    'lungta',
    'flag',
    'incense',
    'agarbatti',
    'dhoop',
    'camphor',
    'kapoor',
    'rangoli',
    'lantern',
    'झिलिमिली',
    'दियो',
    'बत्ती',
    'मैनबत्ती',
    'माला',
    'सयपत्री',
    'मखमली',
    'फूल',
    'तोरण',
    'धूप',
    'अगरबत्ती',
    'कपुर',
)

_CONSUMABLE_FOOD_TERMS = (
    'dry fruit',
    'dry-fruit',
    'sagun',
    'almond',
    'cashew',
    'walnut',
    'raisin',
    'pista',
    'sweet',
    'mithai',
    'laddu',
    'sel roti',
    'barfi',
    'prasad',
    'rice',
    'akshata',
    'grain',
    'seed',
    'jamara',
    'barley',
    'sesame',
    'til',
    'tika',
    'abir',
    'abhir',
    'sindoor',
    'kesari',
    'chandan',
    'turmeric',
    'tea',
    'chiya',
    'offering',
    'ghee',
    'ghiu',
    'honey',
    'coconut',
    'nariwal',
    'supari',
    'betel',
    'panchamrit',
    'masala',
    'सगुन',
    'प्रसाद',
    'मिठाई',
    'चामल',
    'अक्षता',
    'जमरा',
    'टीका',
    'अबीर',
    'सिन्दूर',
    'चन्दन',
    'घिउ',
    'नरिवल',
    'चिया',
)

_FIXED_CATEGORY_SLUGS = {'brassware', 'festival-kits', 'life-ritual-kits'}
_DECOR_CATEGORY_SLUGS = {'diyo-batti', 'incense-agarbatti', 'flowers-garlands'}
_CONSUMABLE_CATEGORY_SLUGS = {'prasad-sweets', 'seeds-grains'}

_NEPALI_TO_ASCII = str.maketrans('०१२३४५६७८९', '0123456789')
_GUEST_COUNT_PATTERNS = [
    re.compile(
        r'\b(\d{1,3})\s*(?:people|persons|guests|attendees|members|family\s+members|pax|जना|पाहुना|मान्छे|सदस्य)\b',
        re.IGNORECASE,
    ),
    re.compile(
        r'(?:for|of|around|about|approx\.?|approximately)\s*(\d{1,3})\s*(?:people|persons|guests|attendees|members|pax|जना|पाहुना)?\b',
        re.IGNORECASE,
    ),
]


def _contains_any_term(haystack, terms):
    for term in terms:
        if term in haystack:
            return True
    return False


def classify_product_scaling(product):
    """
    Classify a marketplace Product into one of 3 deterministic scaling behaviors:
      - 'fixed_sacred': quantity stays 1 regardless of guest count or space size.
      - 'decor_lighting': scales with space_size ('puja_room' -> 'full_home' -> 'courtyard') and tier.
      - 'consumable_food': scales proportionally with guest_count and tier.
    """
    cat_slug = ''
    cat_name = ''
    if getattr(product, 'category_id', None) and product.category:
        cat_slug = (product.category.slug or '').strip().lower()
        cat_name = f'{product.category.name_en} {product.category.name_ne}'.lower()

    haystack = ' '.join(
        part
        for part in (
            getattr(product, 'name_en', ''),
            getattr(product, 'name_ne', ''),
            getattr(product, 'short_description', ''),
            getattr(product, 'description_en', ''),
            cat_name,
        )
        if part
    ).lower()

    if _contains_any_term(haystack, _FIXED_SACRED_TERMS):
        return SCALING_FIXED_SACRED
    if _contains_any_term(haystack, _DECOR_LIGHTING_TERMS):
        return SCALING_DECOR_LIGHTING
    if _contains_any_term(haystack, _CONSUMABLE_FOOD_TERMS):
        return SCALING_CONSUMABLE_FOOD

    if cat_slug in _FIXED_CATEGORY_SLUGS or 'kit' in haystack:
        return SCALING_FIXED_SACRED
    if cat_slug in _DECOR_CATEGORY_SLUGS:
        return SCALING_DECOR_LIGHTING
    if cat_slug in _CONSUMABLE_CATEGORY_SLUGS:
        return SCALING_CONSUMABLE_FOOD

    return SCALING_CONSUMABLE_FOOD


def compute_item_quantity(scaling_type, *, guest_count=8, space_size='full_home', tier='standard'):
    """
    Compute deterministic quantity and bilingual explanation for a given scaling_type,
    guest_count, space_size, and package tier.
    Guarantees:
      - fixed_sacred == 1 for all inputs
      - consumable_food strictly increases from 5 -> 30 guests, with essential <= standard <= grand
      - decor_lighting strictly increases puja_room -> full_home -> courtyard, independent of guest_count
    """
    guests = max(1, int(guest_count or 1))
    space = space_size if space_size in DECOR_SPACE_QUANTITIES else 'full_home'
    pkg_tier = tier if tier in TIER_META else 'standard'

    if scaling_type == SCALING_FIXED_SACRED:
        return (
            1,
            '1 reusable sacred essential',
            '१ पुनःप्रयोग गर्न मिल्ने मुख्य पूजा सामग्री',
        )

    if scaling_type == SCALING_DECOR_LIGHTING:
        qty = DECOR_SPACE_QUANTITIES[space][pkg_tier]
        space_en, space_ne = SPACE_LABELS[space]
        unit_label = 'pack' if qty == 1 else 'packs'
        return (
            qty,
            f'{qty} {unit_label} scaled for {space_en} decor & lighting',
            f'{space_ne} सजावट र बत्तीका लागि {to_nepali_digits(qty)} प्याक',
        )

    # SCALING_CONSUMABLE_FOOD
    if pkg_tier == 'essential':
        qty = max(1, math.ceil(guests / 10))
    elif pkg_tier == 'grand':
        qty = max(1, math.ceil(guests / 5))
    else:
        qty = max(1, math.ceil(guests / 7))

    unit_label = 'pack' if qty == 1 else 'packs'
    return (
        qty,
        f'{qty} {unit_label} scaled for ~{guests} guests',
        f'करिब {to_nepali_digits(guests)} पाहुनाका लागि {to_nepali_digits(qty)} प्याक',
    )


def _resolve_product_image_url(product, request=None):
    if getattr(product, 'image', None):
        url = product.image.url
        return request.build_absolute_uri(url) if request is not None else url
    return getattr(product, 'image_url', '') or ''


def _serialize_package_item(product, scaling_type, *, guest_count, space_size, tier, request=None):
    qty, reason_en, reason_ne = compute_item_quantity(
        scaling_type,
        guest_count=guest_count,
        space_size=space_size,
        tier=tier,
    )
    unit_price = Decimal(str(product.effective_price))
    line_total = (unit_price * qty).quantize(Decimal('0.01'))
    return {
        'product_id': product.id,
        'name': product.name_en,
        'name_ne': product.name_ne or product.name_en,
        'image_url': _resolve_product_image_url(product, request=request),
        'shop_name': product.shop.name if product.shop_id else '',
        'shop_city': product.shop.city if product.shop_id else '',
        'unit': product.unit or 'per pack',
        'unit_price': float(unit_price),
        'quantity': qty,
        'line_total': float(line_total),
        'scaling_type': scaling_type,
        'reason_en': reason_en,
        'reason_ne': reason_ne,
    }


def _collect_candidate_products(*, festival=None, life_ritual=None, city=''):
    """
    Collect verified, active, in-stock products relevant to the event (linked checklist
    items first, then city-prioritized verified catalog) with deterministic ordering.
    """
    ordered_products = []
    seen_ids = set()
    essential_ids = set()
    clean_city = (city or '').strip().lower()

    def _is_valid_prod(prod):
        return bool(
            prod
            and prod.is_available
            and prod.stock > 0
            and prod.shop_id
            and prod.shop.is_active
            and prod.shop.is_verified
        )

    def _add(prod, *, is_essential=False):
        if not _is_valid_prod(prod):
            return
        if is_essential:
            essential_ids.add(prod.id)
        if prod.id not in seen_ids:
            seen_ids.add(prod.id)
            ordered_products.append(prod)

    if festival is not None:
        linked = list(
            festival.puja_items.select_related('product', 'product__shop', 'product__category')
            .order_by('-is_essential', 'id')
        )
        # Prefer requested city first even among linked items
        linked.sort(
            key=lambda item: (
                0
                if item.product_id
                and item.product.shop_id
                and clean_city
                and item.product.shop.city.strip().lower() == clean_city
                else 1,
                0 if item.is_essential else 1,
                item.id,
            )
        )
        for item in linked:
            _add(item.product, is_essential=item.is_essential)

    if life_ritual is not None:
        linked = list(
            life_ritual.items.select_related('product', 'product__shop', 'product__category')
            .order_by('-is_essential', 'id')
        )
        linked.sort(
            key=lambda item: (
                0
                if item.product_id
                and item.product.shop_id
                and clean_city
                and item.product.shop.city.strip().lower() == clean_city
                else 1,
                0 if item.is_essential else 1,
                item.id,
            )
        )
        for item in linked:
            _add(item.product, is_essential=item.is_essential)

    # Pull verified public catalog (prioritizing city shops, falling back across all verified shops)
    catalog_qs = list(
        Product.objects.select_related('shop', 'category')
        .filter(
            is_available=True,
            stock__gt=0,
            shop__is_active=True,
            shop__is_verified=True,
        )
        .order_by('id')
    )
    if clean_city:
        catalog_qs.sort(
            key=lambda p: (
                0 if p.shop.city.strip().lower() == clean_city else 1,
                float(p.effective_price),
                p.id,
            )
        )
    else:
        catalog_qs.sort(key=lambda p: (float(p.effective_price), p.id))

    for prod in catalog_qs:
        _add(prod, is_essential=False)

    classified = [(prod, classify_product_scaling(prod)) for prod in ordered_products]
    return classified, essential_ids


def _select_nested_tier_products(classified_products, essential_ids):
    """
    Build nested product lists so:
      essential_list ⊆ standard_list ⊆ grand_list
    Every package tries to include representatives of fixed_sacred, decor_lighting,
    and consumable_food when available in the catalog.
    """
    by_type = {
        SCALING_FIXED_SACRED: [],
        SCALING_DECOR_LIGHTING: [],
        SCALING_CONSUMABLE_FOOD: [],
    }
    for prod, stype in classified_products:
        by_type[stype].append((prod, stype))

    def _pick_up_to(selected, selected_ids, limits_per_type, max_total):
        # First ensure linked essential items fit inside the pool
        for prod, stype in classified_products:
            if len(selected) >= max_total:
                break
            if prod.id in essential_ids and prod.id not in selected_ids:
                selected.append((prod, stype))
                selected_ids.add(prod.id)

        # Then round-robin across scaling types for balanced representation
        max_rounds = max(limits_per_type.values(), default=0)
        counts = {k: sum(1 for _, st in selected if st == k) for k in by_type}
        for _ in range(max_rounds):
            for stype in (SCALING_FIXED_SACRED, SCALING_DECOR_LIGHTING, SCALING_CONSUMABLE_FOOD):
                if len(selected) >= max_total:
                    break
                if counts[stype] >= limits_per_type[stype]:
                    continue
                for prod, st in by_type[stype]:
                    if prod.id not in selected_ids:
                        selected.append((prod, st))
                        selected_ids.add(prod.id)
                        counts[stype] += 1
                        break

    essential_sel = []
    essential_seen = set()
    _pick_up_to(
        essential_sel,
        essential_seen,
        {SCALING_FIXED_SACRED: 1, SCALING_DECOR_LIGHTING: 2, SCALING_CONSUMABLE_FOOD: 2},
        max_total=5,
    )

    standard_sel = list(essential_sel)
    standard_seen = set(essential_seen)
    _pick_up_to(
        standard_sel,
        standard_seen,
        {SCALING_FIXED_SACRED: 2, SCALING_DECOR_LIGHTING: 3, SCALING_CONSUMABLE_FOOD: 3},
        max_total=8,
    )

    grand_sel = list(standard_sel)
    grand_seen = set(standard_seen)
    _pick_up_to(
        grand_sel,
        grand_seen,
        {SCALING_FIXED_SACRED: 3, SCALING_DECOR_LIGHTING: 4, SCALING_CONSUMABLE_FOOD: 5},
        max_total=12,
    )

    return {
        'essential': essential_sel,
        'standard': standard_sel,
        'grand': grand_sel,
    }


def _build_local_package_advice(*, event_name_en, event_name_ne, guest_count, space_size, budget_npr, packages):
    space_en, space_ne = SPACE_LABELS.get(space_size, SPACE_LABELS['full_home'])
    std_pkg = next((p for p in packages if p['tier'] == 'standard'), packages[0] if packages else None)
    std_total = std_pkg['total_amount'] if std_pkg else 0

    budget_note_en = ''
    budget_note_ne = ''
    if budget_npr is not None:
        if std_pkg and std_pkg.get('within_budget'):
            budget_note_en = f' The recommended Standard Pack (Rs. {std_total:,.0f}) fits comfortably within your Rs. {float(budget_npr):,.0f} budget.'
            budget_note_ne = f' सिफारिस गरिएको प्याकेज (रू. {to_nepali_digits(int(round(std_total)))}) तपाईंको रू. {to_nepali_digits(int(round(float(budget_npr))))} बजेटभित्रै पर्दछ।'
        else:
            budget_note_en = f' To stay within Rs. {float(budget_npr):,.0f}, compare the Essential Pack or adjust decor quantities.'
            budget_note_ne = f' रू. {to_nepali_digits(int(round(float(budget_npr))))} बजेटभित्र राख्न आधारभूत प्याकेज रोज्न सक्नुहुन्छ।'

    advice_en = (
        f'For {event_name_en} with {guest_count} guests in a {space_en} setting, keep reusable sacred items '
        f'(such as Kalash and Puja Thali) at quantity 1 while scaling consumables for {guest_count} guests '
        f'and lighting/garlands for your {space_en}.{budget_note_en}'
    )
    advice_ne = (
        f'{event_name_ne} मा {to_nepali_digits(guest_count)} जना पाहुना र {space_ne} तयारीका लागि कलश वा थाली जस्ता '
        f'मुख्य सामग्री १ थान राखी प्रसाद/सगुन पाहुना संख्या अनुसार र दियो-माला स्थान अनुसार मिलाउनु उपयुक्त हुन्छ।{budget_note_ne}'
    )
    return {'en': advice_en, 'ne': advice_ne, 'source': 'local_fallback'}


def _generate_package_advice(
    *,
    event_name_en,
    event_name_ne,
    guest_count,
    space_size,
    budget_npr,
    packages,
    language,
):
    fallback = _build_local_package_advice(
        event_name_en=event_name_en,
        event_name_ne=event_name_ne,
        guest_count=guest_count,
        space_size=space_size,
        budget_npr=budget_npr,
        packages=packages,
    )

    if not getattr(settings, 'GROQ_API_KEY', '').strip():
        return fallback

    compact_tiers = [
        {
            'tier': p['tier'],
            'total_amount': p['total_amount'],
            'within_budget': p['within_budget'],
            'item_count': p['item_count'],
        }
        for p in packages
    ]
    prompt = (
        'You are Chaad Baad Saathi, an authentic Nepali festival and ritual preparation advisor. '
        'Write concise, culturally authentic bilingual guidance (1-2 sentences each in "en" and "ne") '
        'explaining how to prepare quantities for this celebration and guest/space setup. '
        'Return ONLY JSON matching {"en": "<string>", "ne": "<string>"}.'
    )
    payload = json.dumps(
        {
            'event_en': event_name_en,
            'event_ne': event_name_ne,
            'guest_count': guest_count,
            'space_size': space_size,
            'budget_npr': str(budget_npr) if budget_npr is not None else None,
            'preferred_language': language,
            'packages_summary': compact_tiers,
        },
        ensure_ascii=False,
    )
    groq_result = call_groq_chat(
        [
            {'role': 'system', 'content': prompt},
            {'role': 'user', 'content': payload},
        ],
        model=settings.GROQ_TEXT_MODEL,
        expect_json=True,
        allow_text_fallback=False,
        timeout=12,
    )
    if (
        isinstance(groq_result, dict)
        and isinstance(groq_result.get('en'), str)
        and groq_result['en'].strip()
    ):
        return {
            'en': groq_result['en'].strip(),
            'ne': (groq_result.get('ne') or fallback['ne']).strip(),
            'source': 'groq',
        }
    return fallback


def generate_celebration_packages(
    *,
    festival=None,
    life_ritual=None,
    guest_count=8,
    space_size='full_home',
    city='',
    budget_npr=None,
    language='en',
    request=None,
):
    """
    Generate 3 culturally intelligent, tiered smart celebration packages
    ('essential', 'standard', 'grand') plus bilingual AI advice.
    """
    guests = max(1, int(guest_count or 8))
    space = space_size if space_size in DECOR_SPACE_QUANTITIES else 'full_home'
    budget_dec = Decimal(str(budget_npr)) if budget_npr is not None else None

    classified, essential_ids = _collect_candidate_products(
        festival=festival,
        life_ritual=life_ritual,
        city=city or '',
    )
    tier_selections = _select_nested_tier_products(classified, essential_ids)

    packages = []
    for tier_key in ('essential', 'standard', 'grand'):
        meta = TIER_META[tier_key]
        selected = tier_selections[tier_key]
        items = [
            _serialize_package_item(
                prod,
                stype,
                guest_count=guests,
                space_size=space,
                tier=tier_key,
                request=request,
            )
            for prod, stype in selected
        ]
        total_dec = sum((Decimal(str(it['line_total'])) for it in items), Decimal('0.00'))
        total_amount = float(total_dec.quantize(Decimal('0.01')))
        within_budget = bool(total_dec <= budget_dec) if budget_dec is not None else None

        packages.append({
            'tier': tier_key,
            'recommended': meta['recommended'],
            'title_en': meta['title_en'],
            'title_ne': meta['title_ne'],
            'summary_en': meta['summary_en'],
            'summary_ne': meta['summary_ne'],
            'total_amount': total_amount,
            'within_budget': within_budget,
            'item_count': len(items),
            'total_units': sum(it['quantity'] for it in items),
            'items': items,
        })

    if festival is not None:
        event_meta = {
            'type': 'festival',
            'id': festival.id,
            'slug': festival.slug,
            'name_en': festival.name_en,
            'name_ne': festival.name_ne,
            'date_ad': festival.format_ad_date(),
            'date_bs': festival.format_bs_date(),
        }
    elif life_ritual is not None:
        event_meta = {
            'type': 'life_ritual',
            'id': life_ritual.id,
            'slug': life_ritual.slug,
            'name_en': life_ritual.name_en,
            'name_ne': life_ritual.name_ne,
            'needs_pandit': life_ritual.needs_pandit,
        }
    else:
        event_meta = {
            'type': 'custom',
            'id': None,
            'slug': None,
            'name_en': 'Family Puja & Celebration',
            'name_ne': 'पारिवारिक पूजा तथा उत्सव',
        }

    advice = _generate_package_advice(
        event_name_en=event_meta['name_en'],
        event_name_ne=event_meta['name_ne'],
        guest_count=guests,
        space_size=space,
        budget_npr=budget_dec,
        packages=packages,
        language=language or 'en',
    )

    return {
        'event': event_meta,
        'inputs': {
            'guest_count': guests,
            'space_size': space,
            'city': (city or '').strip(),
            'budget_npr': float(budget_dec) if budget_dec is not None else None,
            'language': language or 'en',
        },
        'packages': packages,
        'ai_advice': advice,
    }


def extract_guest_count_from_text(message):
    """Extract guest count from English or Nepali natural-language chat queries."""
    normalized = (message or '').translate(_NEPALI_TO_ASCII).strip()
    if not normalized:
        return None
    for pattern in _GUEST_COUNT_PATTERNS:
        match = pattern.search(normalized)
        if match:
            try:
                count = int(match.group(1))
                if 1 <= count <= 500:
                    return count
            except (TypeError, ValueError):
                continue
    return None


def build_guest_scaling_guidance(guest_count, *, products=None, space_size='full_home'):
    """
    Compute compact guest-scaling guidance for Saathi AI RAG chat prompts and
    local fallback replies when a user specifies how many guests are attending.
    """
    guests = max(1, int(guest_count or 1))
    consumable_qty, _, _ = compute_item_quantity(
        SCALING_CONSUMABLE_FOOD,
        guest_count=guests,
        space_size=space_size,
        tier='standard',
    )
    decor_qty, _, _ = compute_item_quantity(
        SCALING_DECOR_LIGHTING,
        guest_count=guests,
        space_size=space_size,
        tier='standard',
    )

    per_product = []
    for prod in (products or [])[:6]:
        stype = classify_product_scaling(prod)
        qty, reason_en, reason_ne = compute_item_quantity(
            stype,
            guest_count=guests,
            space_size=space_size,
            tier='standard',
        )
        per_product.append({
            'product_id': prod.id,
            'name_en': prod.name_en,
            'name_ne': prod.name_ne or prod.name_en,
            'scaling_type': stype,
            'recommended_quantity': qty,
            'reason_en': reason_en,
            'reason_ne': reason_ne,
        })

    return {
        'guest_count': guests,
        'space_size': space_size,
        'rules_en': (
            f'For {guests} guests: keep reusable sacred items (Kalash, Puja Thali, Brass Bell) at qty 1; '
            f'scale consumable food/prasad/tika to ~{consumable_qty} packs; scale space decor & lighting '
            f'for the venue (~{decor_qty} packs for Full Home).'
        ),
        'rules_ne': (
            f'{to_nepali_digits(guests)} जना पाहुनाका लागि: कलश र थाली जस्ता सामग्री १ थान राख्नुहोस्, '
            f'प्रसाद/टीका/सगुन करिब {to_nepali_digits(consumable_qty)} प्याक र दियो-माला स्थान अनुसार '
            f'करिब {to_nepali_digits(decor_qty)} प्याक लिनुहोस्।'
        ),
        'product_quantities': per_product,
    }
