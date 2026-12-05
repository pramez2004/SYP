"""
RAG retrieval, spelling-tolerant fuzzy search, local recommendations,
seller demand alerts, and Groq/offline response orchestration.
"""

from datetime import timedelta
from decimal import Decimal, InvalidOperation
import difflib
import json
import re
import unicodedata

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from apps.festivals.models import Festival, LifeRitual, PujaItem
from apps.festivals.serializers import FestivalListSerializer
from apps.marketplace.models import Category, Product, Shop
from apps.marketplace.serializers import ProductSerializer

from .groq_client import call_groq_chat
from .planner import build_guest_scaling_guidance, extract_guest_count_from_text

SPELLING_NORMALIZATION = {
    'diya': 'diyo',
    'diyas': 'diyo',
    'diyo': 'diyo',
    'diyoo': 'diyo',
    'lakshmi': 'laxmi',
    'laxmi': 'laxmi',
    'teeka': 'tika',
    'tika': 'tika',
    'pooja': 'puja',
    'puja': 'puja',
    'kalas': 'kalash',
    'kalash': 'kalash',
    'sindur': 'sindoor',
    'sindoor': 'sindoor',
    'abir': 'abir',
    'aveer': 'abir',
    'agarbati': 'agarbatti',
    'agarbatti': 'agarbatti',
    'incense': 'agarbatti',
    'dhoop': 'agarbatti',
    'dhup': 'agarbatti',
    'sayapatri': 'marigold',
    'makhamali': 'marigold',
    'phool': 'flower',
    'ful': 'flower',
    'batti': 'lamp',
    'chaku': 'molasses',
    'deepawali': 'tihar',
    'deepavali': 'tihar',
    'diwali': 'tihar',
    'dashai': 'dashain',
    'dasain': 'dashain',
    'chhat': 'chhath',
    'chhath': 'chhath',
    'sivaratri': 'shivaratri',
    'kalawa': 'kalava',
    'raksha': 'kalava',
    'rice': 'akshata',
    'achheta': 'akshata',
}

_STOP_WORDS = {
    'a', 'about', 'an', 'and', 'any', 'are', 'buy', 'can', 'celebrate',
    'celebrated', 'cha', 'could', 'do', 'does', 'doing', 'explain',
    'festival', 'festivals', 'for', 'from', 'get', 'give', 'guide', 'have',
    'hello', 'help', 'hey', 'hi', 'how', 'i', 'in', 'is', 'item', 'items',
    'kit', 'like', 'list', 'me', 'my', 'namaste', 'namaskar', 'need',
    'needed', 'needs', 'npr', 'of', 'on', 'or', 'parva', 'please', 'prepare',
    'puja', 'recommended', 'recommend', 'rs', 'rupees', 'samagri', 'should',
    'show', 'some', 'stuff', 'sup', 'tell', 'the', 'thik', 'things', 'to',
    'under', 'used', 'want', 'wassup', 'what', 'which', 'with', 'within',
    'would', 'you',
}

_GREETING_TOKENS = {
    'hi', 'hello', 'hey', 'namaste', 'namaskar', 'greetings',
    'morning', 'afternoon', 'evening', 'good', 'saathi', 'ai',
    'नमस्ते', 'नमस्कार', 'हेलो',
}

_GENERIC_FESTIVAL_WORDS = {
    'puja', 'parva', 'jayanti', 'jatra', 'day', 'new', 'year',
    'festival', 'sambat', 'purnima', 'lhosar', 'mahavir', 'guru',
    'shree', 'eid', 'sunday', 'friday', 'महा', 'पूजा', 'पर्व',
    'जयन्ती', 'दिवस', 'नयाँ', 'वर्ष',
} | _STOP_WORDS

_UPCOMING_INTENT_TOKENS = {
    'upcoming', 'next', 'soon', 'calendar', 'month', 'today', 'week',
    'festivals', 'आगामी', 'कहिले', 'चाड', 'चाडपर्व',
}

_CATALOG_QUERY_TOKENS = {
    'all', 'list', 'items', 'item', 'products', 'product', 'catalog',
    'catalogue', 'available', 'samagri', 'kit', 'kits', 'store', 'shop',
    'sell', 'selling', 'materials', 'material', 'buy', 'order', 'cheap',
    'cheaper', 'cheapest', 'budget', 'price', 'prices', 'cost',
    'सामग्री', 'सामान', 'सबै', 'सूची', 'उपलब्ध', 'किन्ने',
}

_CATALOG_QUERY_PHRASES = (
    'what do you have',
    'what do u have',
    'what items',
    'what products',
    'puja items',
    'pooja items',
    'show me',
    'tell me what you sell',
    'के के',
)

_CASUAL_SMALL_TALK_WORDS = _STOP_WORDS | _GREETING_TOKENS | {
    'today', 'doing', 'much', 'up', 'man', 'bro', 'friend', 'mate',
    'really', 'well', 'fine', 'ok', 'okay', 'thanks', 'thank', 'bye',
    'छ', 'कस्तो', 'सञ्चै', 'धन्यवाद',
}

FRIENDLY_GREETING_EN = (
    "Namaste! I'm Chaad Baad Saathi—how can I help you with Nepali festivals, "
    "rituals, or puja items today?"
)
FRIENDLY_GREETING_NE = (
    "नमस्ते! म चाडबाड साथी हुँ—नेपाली चाडपर्व, पूजा विधि वा "
    "पूजा सामग्रीबारे म कसरी सहयोग गर्न सक्छु?"
)
OFF_TOPIC_REFUSAL_EN = (
    "Namaste! I'm Chaad Baad Saathi, focused on Nepali festivals, traditional life rituals, "
    "puja samagri, and the Chaad Baad marketplace. I can't help with unrelated topics, but "
    "feel free to ask me about festivals, rituals, or puja items!"
)
OFF_TOPIC_REFUSAL_NE = (
    "नमस्ते! म चाडबाड साथी हुँ—नेपाली चाडपर्व, संस्कार तथा पूजा विधि, पूजा सामग्री र "
    "चाडबाड बजारबारे मात्र सहयोग गर्न सक्छु। अन्य विषयमा सहयोग गर्न सक्दिनँ, तर चाडपर्व, "
    "पूजा विधि वा आवश्यक सामग्रीबारे सोध्न सक्नुहुन्छ!"
)

DEFAULT_LOW_STOCK_THRESHOLD = 10
UPCOMING_DEMAND_WINDOW_DAYS = 45


def is_greeting_message(message):
    """Return True for short casual greetings so we reply warmly without random products."""
    raw_words = re.findall(r'[a-z0-9\u0900-\u097f]+', (message or '').lower())
    if not raw_words or len(raw_words) > 4:
        return False
    has_greet_word = any(
        w in {'hi', 'hello', 'hey', 'namaste', 'namaskar', 'greetings', 'नमस्ते', 'नमस्कार', 'हेलो'}
        for w in raw_words
    )
    return has_greet_word and all(w in _GREETING_TOKENS for w in raw_words)


def _fold_latin_accents(text):
    """Strip combining accents on Latin characters (e.g. 'Ridván' -> 'Ridvan') while preserving Devanagari."""
    out = []
    for ch in (text or ''):
        if ord(ch) < 0x0250 and unicodedata.category(ch).startswith('L'):
            decomposed = unicodedata.normalize('NFKD', ch)
            out.append(''.join(c for c in decomposed if unicodedata.category(c) != 'Mn'))
        else:
            out.append(ch)
    return ''.join(out)


def normalize_tokens(text):
    """Lowercase, fold Latin diacritics, strip punctuation, and normalize spelling variants."""
    folded = _fold_latin_accents(text).lower()
    raw_words = re.findall(r'[a-z0-9\u0900-\u097f]+', folded)
    return [SPELLING_NORMALIZATION.get(w, w) for w in raw_words]


def normalize_text(text):
    return ' '.join(normalize_tokens(text))


def fuzzy_score(query_text, *candidate_texts):
    """
    Compute a combined exact/token/SequenceMatcher similarity score in [0.0, 1.0].
    """
    q_tokens = normalize_tokens(query_text)
    if not q_tokens:
        return 0.0
    q_joined = ' '.join(q_tokens)

    cand_joined = normalize_text(' '.join(c for c in candidate_texts if c))
    if not cand_joined:
        return 0.0
    cand_tokens = cand_joined.split()

    if q_joined in cand_joined:
        return 1.0

    # Token-level overlap + per-token fuzzy match handles multi-word catalog titles
    token_scores = []
    significant_q = [t for t in q_tokens if t not in _STOP_WORDS] or q_tokens
    for qt in significant_q:
        best_tok = 0.0
        for ct in cand_tokens:
            if qt == ct:
                best_tok = 1.0
                break
            if len(qt) >= 3 and len(ct) >= 3 and (qt in ct or ct in qt):
                best_tok = max(best_tok, 0.88)
            else:
                best_tok = max(best_tok, difflib.SequenceMatcher(None, qt, ct).ratio())
        token_scores.append(best_tok)

    avg_token = sum(token_scores) / len(token_scores) if token_scores else 0.0
    whole_ratio = difflib.SequenceMatcher(None, q_joined, cand_joined).ratio()
    return max(avg_token, whole_ratio)


def verified_public_products_qs(city=None, max_budget=None):
    qs = Product.objects.select_related('shop', 'category').filter(
        is_available=True,
        stock__gt=0,
        shop__is_active=True,
        shop__is_verified=True,
    )
    if city:
        qs = qs.filter(shop__city__iexact=city.strip())
    if max_budget is not None:
        qs = qs.filter(
            Q(discount_price__lte=max_budget)
            | Q(discount_price__isnull=True, price__lte=max_budget)
        )
    return qs


def find_best_matching_products(
    query_text,
    *,
    city=None,
    max_budget=None,
    limit=5,
    min_score=0.52,
):
    """Rank verified, active, in-stock products against query_text (prioritizing city)."""
    all_products = list(verified_public_products_qs(city=None, max_budget=max_budget))
    clean_city = (city or '').strip().lower()

    scored = []
    for prod in all_products:
        score = fuzzy_score(
            query_text,
            prod.name_en,
            prod.name_ne,
            prod.description_en,
            prod.category.name_en if prod.category else '',
        )
        if score < min_score:
            continue
        if clean_city and prod.shop.city.strip().lower() == clean_city:
            score += 0.15
        scored.append((score, -float(prod.effective_price), prod))

    scored.sort(key=lambda entry: (-entry[0], -entry[1], entry[2].id))
    return [entry[2] for entry in scored[:limit]]


def _rank_named_records(all_records, message):
    """
    Shared Tier-1 (exact phrase / identity token) + Tier-2 (fuzzy) matcher for
    both Festival and LifeRitual records without duplicating matching logic.
    """
    raw_tokens = normalize_tokens(message)
    sig_tokens = [tok for tok in raw_tokens if tok not in _STOP_WORDS]
    if not sig_tokens:
        return []

    msg_norm = normalize_text(message)
    sig_joined = ' '.join(sig_tokens)

    exact_matches = []
    for rec in all_records:
        slug_norm = normalize_text(rec.slug.replace('-', ' '))
        en_norm = normalize_text(rec.name_en)
        ne_norm = normalize_text(rec.name_ne)

        phrase_score = 0.0
        for phrase in (slug_norm, en_norm, ne_norm):
            if phrase and (
                re.search(rf'(?:^|\s){re.escape(phrase)}(?:\s|$)', msg_norm)
                or re.search(rf'(?:^|\s){re.escape(phrase)}(?:\s|$)', sig_joined)
            ):
                phrase_score = max(phrase_score, 3.0 + min(len(phrase), 40) * 0.01)

        if phrase_score > 0:
            exact_matches.append((phrase_score, rec))
            continue

        rec_all_tokens = set(
            normalize_tokens(f'{rec.name_en} {rec.name_ne} {slug_norm}')
        )
        primary_tokens = {
            t for t in rec_all_tokens if t not in _GENERIC_FESTIVAL_WORDS and len(t) >= 3
        }
        token_score = 0.0
        for qt in sig_tokens:
            if qt in primary_tokens:
                token_score += 2.5
            elif len(qt) >= 3 and qt in rec_all_tokens and qt not in _STOP_WORDS:
                token_score += 1.2

        if token_score > 0:
            exact_matches.append((token_score, rec))

    if exact_matches:
        exact_matches.sort(key=lambda x: (-x[0], x[1].id))
        return [entry[1] for entry in exact_matches[:3]]

    scored = []
    for rec in all_records:
        slug_words = rec.slug.replace('-', ' ')
        score = fuzzy_score(sig_joined, rec.name_en, rec.name_ne, slug_words)
        if score >= 0.72:
            scored.append((score, rec))
    scored.sort(key=lambda x: (-x[0], x[1].id))
    return [entry[1] for entry in scored[:3]]


def _match_festivals_for_chat(message, festival_slug='', *, allow_upcoming_fallback=True):
    """
    Match festivals across ALL DB rows (past and upcoming):
    1) Explicit festival_slug parameter.
    2) Exact phrase / identity-token match + high-confidence fuzzy match via _rank_named_records.
    3) Upcoming festivals only when requested and allow_upcoming_fallback is True.
    """
    qs = Festival.objects.prefetch_related(
        'ritual_steps',
        'puja_items__product',
        'puja_items__product__shop',
    )
    if festival_slug:
        exact = list(qs.filter(slug=festival_slug.strip()))
        if exact:
            return exact

    matched = _rank_named_records(list(qs.all()), message)
    if matched:
        return matched

    if allow_upcoming_fallback:
        raw_tokens = normalize_tokens(message)
        if any(tok in _UPCOMING_INTENT_TOKENS for tok in raw_tokens):
            today = timezone.localdate()
            return list(qs.filter(date_start__gte=today)[:3])

    return []


def _match_life_rituals_for_chat(message, ritual_slug=''):
    """Match occasion-based Traditional Nepali Life Rituals for RAG chat."""
    qs = LifeRitual.objects.prefetch_related(
        'steps',
        'items__product',
        'items__product__shop',
    )
    if ritual_slug:
        exact = list(qs.filter(slug=ritual_slug.strip()))
        if exact:
            return exact
    return _rank_named_records(list(qs.all()), message)


def _collect_linked_products(item_iterable, candidates_by_id, budget=None):
    for item in item_iterable:
        prod = item.product
        if (
            prod
            and prod.is_available
            and prod.stock > 0
            and prod.shop.is_active
            and prod.shop.is_verified
        ):
            if budget is not None and prod.effective_price > budget:
                continue
            candidates_by_id[prod.id] = prod


_BUDGET_PREFIX_RE = re.compile(
    r'(?:under|below|within|less\s+than|up\s*to|upto|max(?:imum)?(?:\s+of)?|budget(?:\s+of)?)'
    r'\s*(?:rs\.?|npr|रू\.?|रु\.?)?\s*(\d+(?:\.\d+)?)',
    re.IGNORECASE,
)
_BUDGET_SUFFIX_RE = re.compile(
    r'(?:rs\.?|npr|रू\.?|रु\.?)\s*(\d+(?:\.\d+)?)\s*(?:or\s+less|under|below|max|भित्र|मुनि|भन्दा\s+कम)',
    re.IGNORECASE,
)


def _extract_budget_from_message(message):
    """Extract an inline NPR budget ceiling from natural text (e.g. 'under Rs. 500')."""
    text = (message or '').strip()
    if not text:
        return None
    match = _BUDGET_PREFIX_RE.search(text) or _BUDGET_SUFFIX_RE.search(text)
    if not match:
        return None
    try:
        value = Decimal(match.group(1))
        return value if value > 0 else None
    except (InvalidOperation, ValueError):
        return None


def _is_catalog_or_shopping_query(message, *, budget=None, history_text=''):
    """Return True when the user asks for catalog/products/budget or follows up on items."""
    if budget is not None:
        return True
    raw_lower = (message or '').lower()
    if any(phrase in raw_lower for phrase in _CATALOG_QUERY_PHRASES):
        return True
    tokens = set(re.findall(r'[a-z0-9\u0900-\u097f]+', raw_lower))
    if tokens & _CATALOG_QUERY_TOKENS:
        return True
    if history_text:
        hist_lower = history_text.lower()
        hist_tokens = set(re.findall(r'[a-z0-9\u0900-\u097f]+', hist_lower))
        # Short numeric/budget follow-ups like "Just 2?", "Under 500?", "Cheaper options?"
        has_followup_cue = bool(re.search(r'\d+', raw_lower)) or bool(
            tokens & {'under', 'below', 'less', 'cheaper', 'only', 'just', 'another', 'more', 'other', 'else', 'ones'}
        )
        if has_followup_cue and (
            (hist_tokens & _CATALOG_QUERY_TOKENS)
            or any(phrase in hist_lower for phrase in _CATALOG_QUERY_PHRASES)
        ):
            return True
    return False


def _is_casual_small_talk(message):
    """Return True when message is pure conversational small talk with no shopping/ritual nouns."""
    if is_greeting_message(message):
        return True
    raw_words = re.findall(r'[a-z0-9\u0900-\u097f]+', _fold_latin_accents(message).lower())
    if not raw_words or len(raw_words) > 8:
        return False
    norm_words = [SPELLING_NORMALIZATION.get(w, w) for w in raw_words]
    return all(w in _CASUAL_SMALL_TALK_WORDS for w in norm_words)


def _retrieve_chat_products(
    message,
    festivals,
    *,
    life_rituals=None,
    history_text='',
    catalog_mode=False,
    city='',
    budget=None,
    limit=35,
):
    """
    Collect verified active in-stock products for RAG grounding:
    1) Linked products from matched festivals and life rituals.
    2) Fuzzy matches on current query (and recent history context for short follow-ups).
    3) Full verified catalog fallback (up to limit=35, prioritizing requested city)
       when catalog_mode is True OR fewer than 8 products matched directly.
    """
    candidates_by_id = {}
    relevance_rank = {}
    clean_city = (city or '').strip().lower()
    life_rituals = life_rituals or []

    def _add_candidate(prod, rank):
        if prod.id not in candidates_by_id:
            candidates_by_id[prod.id] = prod
            relevance_rank[prod.id] = rank
        else:
            relevance_rank[prod.id] = min(relevance_rank[prod.id], rank)

    linked_temp = {}
    for fest in festivals:
        _collect_linked_products(fest.puja_items.all(), linked_temp, budget=budget)
    for ritual in life_rituals:
        _collect_linked_products(ritual.items.all(), linked_temp, budget=budget)
    for prod in linked_temp.values():
        _add_candidate(prod, 0)

    fuzzy_query = f'{message} {history_text}'.strip() if len(normalize_tokens(message)) <= 4 else message
    fuzzy_matches = find_best_matching_products(
        fuzzy_query,
        city=city,
        max_budget=budget,
        limit=12,
        min_score=0.58,
    )
    for prod in fuzzy_matches:
        _add_candidate(prod, 1)

    has_domain_match = bool(catalog_mode or festivals or life_rituals or candidates_by_id)
    if has_domain_match and (catalog_mode or len(candidates_by_id) < 8):
        catalog_qs = verified_public_products_qs(city=None, max_budget=budget)
        for prod in catalog_qs:
            is_same_city = bool(clean_city and prod.shop.city.strip().lower() == clean_city)
            _add_candidate(prod, 2 if is_same_city else 3)

    products = list(candidates_by_id.values())
    products.sort(
        key=lambda p: (
            0 if clean_city and p.shop.city.strip().lower() == clean_city else 1,
            relevance_rank.get(p.id, 3),
            float(p.effective_price),
            p.id,
        )
    )
    return products[:limit]


def _serialize_products(products, request):
    return ProductSerializer(products, many=True, context={'request': request}).data


def _build_local_chat_reply(
    festivals,
    products,
    language,
    budget,
    city,
    *,
    life_rituals=None,
    guest_scaling_guidance=None,
    is_greeting=False,
    is_off_topic=False,
):
    if is_greeting:
        return FRIENDLY_GREETING_NE if language == 'ne' else FRIENDLY_GREETING_EN
    if is_off_topic:
        return OFF_TOPIC_REFUSAL_NE if language == 'ne' else OFF_TOPIC_REFUSAL_EN

    life_rituals = life_rituals or []

    if language == 'ne':
        parts = []
        if festivals:
            lead = festivals[0]
            date_ne = lead.format_bs_date().get('ne', lead.date_start.isoformat())
            parts.append(
                f"{lead.name_ne} ({date_ne}) का लागि मुख्य पूजा विधि र सामग्री यहाँ छन्।"
            )
            step_titles = [s.title_ne for s in lead.ritual_steps.all()[:3] if s.title_ne]
            if step_titles:
                parts.append('मुख्य विधि: ' + ', '.join(step_titles) + '।')
        elif life_rituals:
            lead = life_rituals[0]
            timing_ne = lead.timing_note_ne or lead.timing_note_en
            suffix = f' ({timing_ne})' if timing_ne else ''
            parts.append(f'{lead.name_ne}{suffix} का लागि मुख्य विधि र आवश्यक सामग्री यहाँ छन्।')
            step_titles = [s.title_ne for s in lead.steps.all()[:3] if s.title_ne]
            if step_titles:
                parts.append('मुख्य विधि: ' + ', '.join(step_titles) + '।')
        if products:
            summary_items = [
                f"{p.name_ne or p.name_en} (रू. {p.effective_price}, {p.shop.name})"
                for p in products[:4]
            ]
            parts.append('सुझाव गरिएका प्रमाणित सामग्री: ' + '; '.join(summary_items) + '।')
        else:
            parts.append('तपाईंको शहर र बजेट अनुसार हाल कुनै उपलब्ध सामग्री भेटिएन।')
        if guest_scaling_guidance and guest_scaling_guidance.get('rules_ne'):
            parts.append(guest_scaling_guidance['rules_ne'])
        return ' '.join(parts)

    parts = []
    if festivals:
        lead = festivals[0]
        date_en = lead.format_bs_date().get('en', lead.date_start.isoformat())
        parts.append(f"Here is a grounded guide for {lead.name_en} ({date_en}).")
        step_titles = [s.title_en for s in lead.ritual_steps.all()[:3] if s.title_en]
        if step_titles:
            parts.append('Key rituals: ' + ', '.join(step_titles) + '.')
    elif life_rituals:
        lead = life_rituals[0]
        timing_en = lead.timing_note_en or lead.timing_note_ne
        suffix = f' ({timing_en})' if timing_en else ''
        parts.append(f"Here is a grounded guide for {lead.name_en}{suffix}.")
        step_titles = [s.title_en for s in lead.steps.all()[:3] if s.title_en]
        if step_titles:
            parts.append('Key steps: ' + ', '.join(step_titles) + '.')
    if products:
        summary_items = [
            f"{p.name_en} (Rs. {p.effective_price} at {p.shop.name}, {p.shop.city})"
            for p in products[:4]
        ]
        parts.append('Recommended verified items: ' + '; '.join(summary_items) + '.')
    else:
        constraint = []
        if city:
            constraint.append(f'in {city}')
        if budget is not None:
            constraint.append(f'under Rs. {budget}')
        suffix = f" {' '.join(constraint)}" if constraint else ''
        parts.append(f'No matching verified in-stock products were found{suffix}.')
    if guest_scaling_guidance and guest_scaling_guidance.get('rules_en'):
        parts.append(guest_scaling_guidance['rules_en'])
    return ' '.join(parts)


_MD_TABLE_SEP_RE = re.compile(r'^\s*\|?\s*:?-{2,}:?(?:\s*\|\s*:?-{2,}:?)+\s*\|?\s*$')
_MD_HEADING_RE = re.compile(r'^\s{0,3}#{1,6}\s+')
_INLINE_DB_ID_RE = re.compile(r'\s*[\(\[]\s*(?:id|product_id)\s*[:#]?\s*\d+\s*[\)\]]', re.IGNORECASE)
_PURE_ID_CELL_RE = re.compile(r'^(?:id\s*[:#]?\s*)?\d+$', re.IGNORECASE)


def _clean_mobile_reply(text):
    """Strip stray Markdown formatting/tables and internal DB IDs for clean mobile plain-text display."""
    raw = (text or '').strip()
    if not raw:
        return ''

    # Strip bold/underline markers and inline (ID: N) leaks first
    cleaned = raw.replace('**', '').replace('__', '')
    cleaned = _INLINE_DB_ID_RE.sub('', cleaned)

    lines = cleaned.splitlines()
    out_lines = []
    table_idx = 0
    total = len(lines)

    for idx, line in enumerate(lines):
        stripped = line.strip()
        if not stripped:
            table_idx = 0
            out_lines.append('')
            continue

        # Drop Markdown pipe-table separator rows (e.g., |---|---| or ---|---)
        if _MD_TABLE_SEP_RE.match(stripped):
            continue

        # Strip Markdown headings (e.g., ### Section -> Section)
        stripped = _MD_HEADING_RE.sub('', stripped)

        if '|' in stripped:
            # Skip table header row immediately preceding a |---|---| separator row
            next_non_empty = ''
            for lookahead in range(idx + 1, total):
                cand = lines[lookahead].strip()
                if cand:
                    next_non_empty = cand
                    break
            if next_non_empty and _MD_TABLE_SEP_RE.match(next_non_empty):
                continue

            cells = [c.strip() for c in stripped.strip('|').split('|')]
            cells = [c for c in cells if c]
            if len(cells) >= 2 and _PURE_ID_CELL_RE.match(cells[0]):
                cells = cells[1:]
            if len(cells) >= 2:
                table_idx += 1
                if len(cells) >= 3 and re.search(r'(?:rs\.?|npr|रू|रु|\d)', cells[1], re.IGNORECASE):
                    formatted = f"{table_idx}. {cells[0]} — {cells[1]} ({', '.join(cells[2:])})"
                else:
                    formatted = f"{table_idx}. {' — '.join(cells)}"
                out_lines.append(formatted)
                continue

        table_idx = 0
        out_lines.append(stripped)

    result = '\n'.join(out_lines)
    result = re.sub(r'\n{3,}', '\n\n', result).strip()
    return result


def _sanitize_chat_history(history):
    """Sanitize up to the last 20 prior user/assistant turns for Groq chat completions."""
    if not isinstance(history, list):
        return []
    cleaned = []
    for entry in history[-20:]:
        if not isinstance(entry, dict):
            continue
        role = entry.get('role')
        content = str(entry.get('content') or '').strip()[:1000]
        if role in ('user', 'assistant') and content:
            cleaned.append({'role': role, 'content': content})
    return cleaned


def answer_festival_chat(
    *,
    message,
    city='',
    festival_slug='',
    budget=None,
    language='en',
    user_name='',
    history=None,
    request=None,
):
    """Retrieve matching DB festivals/life rituals/products and generate a grounded response."""
    prior_messages = _sanitize_chat_history(history)
    recent_history_text = ' '.join(
        m['content'] for m in prior_messages[-4:]
    ).strip()

    greeting = not festival_slug and is_greeting_message(message)
    life_rituals = [] if greeting else _match_life_rituals_for_chat(
        message, ritual_slug=festival_slug
    )
    festivals = [] if greeting else _match_festivals_for_chat(
        message,
        festival_slug=festival_slug,
        allow_upcoming_fallback=not bool(life_rituals),
    )

    if not greeting and not festivals and not life_rituals and recent_history_text:
        life_rituals = _match_life_rituals_for_chat(recent_history_text)
        festivals = _match_festivals_for_chat(
            recent_history_text,
            allow_upcoming_fallback=False,
        )

    effective_budget = budget if budget is not None else _extract_budget_from_message(message)

    catalog_mode = _is_catalog_or_shopping_query(
        message, budget=effective_budget, history_text=recent_history_text
    )
    casual_chat = (
        not festival_slug
        and not catalog_mode
        and not festivals
        and not life_rituals
        and _is_casual_small_talk(message)
    )

    products = (
        []
        if casual_chat
        else _retrieve_chat_products(
            message,
            festivals,
            life_rituals=life_rituals,
            history_text=recent_history_text,
            catalog_mode=catalog_mode,
            city=city,
            budget=effective_budget,
            limit=35,
        )
    )
    products_by_id = {p.id: p for p in products}

    detected_guest_count = None if greeting else extract_guest_count_from_text(message)
    if (
        detected_guest_count is None
        and not greeting
        and not casual_chat
        and recent_history_text
        and (festivals or life_rituals or catalog_mode)
    ):
        detected_guest_count = extract_guest_count_from_text(recent_history_text)

    guest_scaling_guidance = (
        build_guest_scaling_guidance(detected_guest_count, products=products)
        if detected_guest_count is not None and not casual_chat
        else None
    )

    festivals_context = [
        {
            'slug': f.slug,
            'name_en': f.name_en,
            'name_ne': f.name_ne,
            'tradition': f.tradition,
            'date_ad': f.format_ad_date(),
            'date_bs': f.format_bs_date(),
            'rituals': [
                {'order': r.order, 'title_en': r.title_en, 'title_ne': r.title_ne}
                for r in f.ritual_steps.all()[:5]
            ],
            'checklist_items': [
                {
                    'name_en': i.name_en,
                    'name_ne': i.name_ne,
                    'quantity': i.quantity,
                    'is_essential': i.is_essential,
                    'linked_product_id': i.product_id,
                }
                for i in f.puja_items.all()[:8]
            ],
        }
        for f in festivals
    ]
    life_rituals_context = [
        {
            'slug': r.slug,
            'name_en': r.name_en,
            'name_ne': r.name_ne,
            'category': r.category,
            'tradition': r.tradition,
            'timing_note_en': r.timing_note_en,
            'timing_note_ne': r.timing_note_ne,
            'needs_pandit': r.needs_pandit,
            'steps': [
                {'order': s.order, 'title_en': s.title_en, 'title_ne': s.title_ne}
                for s in r.steps.all()[:5]
            ],
            'checklist_items': [
                {
                    'name_en': i.name_en,
                    'name_ne': i.name_ne,
                    'quantity': i.quantity,
                    'is_essential': i.is_essential,
                    'linked_product_id': i.product_id,
                }
                for i in r.items.all()[:8]
            ],
        }
        for r in life_rituals
    ]
    products_context = [
        {
            'id': p.id,
            'name_en': p.name_en,
            'name_ne': p.name_ne,
            'price': str(p.effective_price),
            'unit': p.unit,
            'shop_name': p.shop.name,
            'city': p.shop.city,
            'category': p.category.name_en if p.category else None,
        }
        for p in products
    ]

    clean_user_name = (user_name or '').strip()
    clean_city = (city or '').strip()
    if clean_user_name and clean_city:
        user_context_line = f'You are chatting with {clean_user_name} from {clean_city}. '
    elif clean_user_name:
        user_context_line = f'You are chatting with {clean_user_name}. '
    elif clean_city:
        user_context_line = f"The user's city is {clean_city}. "
    else:
        user_context_line = ''

    lang_instruction = (
        'Reply in natural Nepali (Devanagari script), unless the user clearly wrote in English or Romanized Nepali. '
        'When listing items in Nepali, use a clean numbered list in Nepali with Nepali product names and रू. '
        '(e.g., "1. ताजा सयपत्री माला — रू. 150 (बिर्तामोड संस्कार सामग्री, बिर्तामोड)").'
        if language == 'ne'
        else 'Match the user\'s language and style naturally: reply in clear English, Devanagari Nepali, or Romanized Nepali (e.g. "K cha?") when the user uses it.'
    )

    system_prompt = (
        'You are Chaad Baad Saathi, a warm, personal, conversational companion for Nepali festivals, '
        'traditional life rituals (sanskar, Nwaran, Pasni, Bratabandha, Bel Bibaha, Janku, Daily Puja), '
        'and local puja samagri shopping. '
        f'{user_context_line}'
        'Use the user\'s name naturally when greeting or chatting (without overusing it on every sentence). '
        'Respond naturally and conversationally to casual small talk or greetings (like "How are you?", '
        '"Hey wassup", "Hello", or "K cha?") like a real friendly assistant—do not repeat any rigid canned script, '
        'and return "product_ids": [] whenever no shopping, festival, or ritual items were asked for. '
        f'{lang_instruction} '
        'ALLOWED SCOPE vs. OFF-TOPIC REFUSAL: '
        '- ALLOWED: Casual greetings, small talk, and thanks; anything related to Nepali festivals (all 10 '
        'traditions), traditional Nepali rituals/sanskars (Nwaran, Pasni, Bratabandha, Bel Bibaha, Janku, '
        'Daily Puja, Sagun, etc.), BS/AD dates, festival foods and customs, puja samagri, substitutes, '
        'budgets, local shops (Damak, Birtamod, Itahari), and how to use the Chaad Baad app (cart, COD '
        'checkout, orders, seller verification). '
        '- OFF-TOPIC (MUST POLITELY DECLINE): Coding/tech (e.g., GitHub, Python, React), general math or '
        'school homework, movies, sports, politics, medical/legal advice, or anything unrelated to Nepali '
        'festivals, culture, rituals, or Chaad Baad. '
        '- HOW TO REFUSE: Reply warmly and concisely in the user\'s language (English, Devanagari Nepali, or '
        'Romanized Nepali) without being robotic—state that you are Chaad Baad Saathi focused on Nepali '
        'festivals, rituals, and puja shopping, decline the off-topic request without answering it, invite a '
        'festival, ritual, or puja question, and ALWAYS return "product_ids": [] (never attach products). '
        'STRICT MOBILE FORMATTING RULES FOR "reply": NEVER use Markdown pipe tables ("| ... |", "---|---"), '
        '**bold** asterisks, __underlines__, ### headings, or internal database IDs (like "ID 5", "19 | ...") '
        'inside "reply"—database IDs belong ONLY in the JSON "product_ids" array, never in "reply". '
        'Always write clean, natural, mobile-friendly plain text. When listing items, prices, or steps, '
        'use a clean numbered list ("1. ...", "2. ...", "3. ...") with one item per line, e.g.: '
        '"1. Fresh Marigold Garland — Rs. 150 (Birtamod Sanskar Samagri, Birtamod)". '
        'Whenever festivals, rituals, costs, or puja items are discussed, stay strictly grounded ONLY in the '
        'retrieved database JSON below (retrieved_festivals, retrieved_life_rituals, retrieved_products). Never '
        'invent prices, discounts, products, or shop names not present in retrieved_products. '
        'If guest_scaling_guidance is present in the JSON payload, follow its exact guest-scaling rules '
        '(keep reusable sacred items at 1, scale food/prasad by guest count, scale decor/lighting by space). '
        'Respond ONLY with JSON matching {"reply": "<string>", "product_ids": [<int>, ...]}.'
    )
    user_payload = json.dumps(
        {
            'question': message,
            'user_name': clean_user_name or None,
            'preferred_city': clean_city or None,
            'max_budget_npr': str(effective_budget) if effective_budget is not None else None,
            'guest_scaling_guidance': guest_scaling_guidance,
            'retrieved_festivals': festivals_context,
            'retrieved_life_rituals': life_rituals_context,
            'retrieved_products': products_context,
        },
        ensure_ascii=False,
    )

    groq_messages = [
        {'role': 'system', 'content': system_prompt},
        *prior_messages,
        {'role': 'user', 'content': user_payload},
    ]

    groq_result = call_groq_chat(
        groq_messages,
        model=settings.GROQ_TEXT_MODEL,
        expect_json=True,
        allow_text_fallback=True,
    )

    if groq_result and isinstance(groq_result.get('reply'), str) and groq_result['reply'].strip():
        raw_ids = groq_result.get('product_ids')
        valid_products = []
        seen = set()
        if isinstance(raw_ids, list):
            for pid in raw_ids:
                if isinstance(pid, int) and pid in products_by_id and pid not in seen:
                    seen.add(pid)
                    valid_products.append(products_by_id[pid])
        if raw_ids is None and not valid_products and products:
            valid_products = products[:3]
        return {
            'reply': _clean_mobile_reply(groq_result['reply']) or groq_result['reply'].strip(),
            'suggested_products': _serialize_products(valid_products, request),
            'source': 'groq',
        }

    is_off_topic = (
        not greeting
        and not festivals
        and not life_rituals
        and not catalog_mode
        and not products
    )
    fallback_reply = _build_local_chat_reply(
        festivals,
        products,
        language,
        effective_budget,
        city,
        life_rituals=life_rituals,
        guest_scaling_guidance=guest_scaling_guidance,
        is_greeting=greeting,
        is_off_topic=is_off_topic,
    )
    return {
        'reply': fallback_reply,
        'suggested_products': (
            [] if (greeting or is_off_topic) else _serialize_products(products[:4], request)
        ),
        'source': 'local_fallback',
    }


def generate_seller_listing(*, name_en, notes=''):
    """Generate bilingual catalog metadata and suggest an existing Category."""
    categories = list(Category.objects.all().order_by('order', 'id'))
    cat_by_id = {c.id: c for c in categories}

    def _best_fallback_category():
        if not categories:
            return None
        query = f'{name_en} {notes}'.strip()
        ranked = sorted(
            categories,
            key=lambda c: (-fuzzy_score(query, c.name_en, c.name_ne, c.slug), c.order, c.id),
        )
        return ranked[0]

    categories_context = [
        {'id': c.id, 'name_en': c.name_en, 'name_ne': c.name_ne, 'slug': c.slug}
        for c in categories
    ]

    system_prompt = (
        'You help local Nepali puja shopkeepers write clean bilingual marketplace product listings. '
        'Choose suggested_category_id strictly from the provided categories list. '
        'Return ONLY JSON matching: '
        '{"name_ne": "...", "description_en": "...", "description_ne": "...", "suggested_category_id": <int>}.'
    )
    user_payload = json.dumps(
        {
            'name_en': name_en,
            'seller_notes': notes,
            'categories': categories_context,
        },
        ensure_ascii=False,
    )

    groq_result = call_groq_chat(
        [
            {'role': 'system', 'content': system_prompt},
            {'role': 'user', 'content': user_payload},
        ],
        model=settings.GROQ_TEXT_MODEL,
        expect_json=True,
    )

    fallback_cat = _best_fallback_category()

    if (
        groq_result
        and isinstance(groq_result.get('name_ne'), str)
        and isinstance(groq_result.get('description_en'), str)
        and isinstance(groq_result.get('description_ne'), str)
        and groq_result['name_ne'].strip()
    ):
        suggested_id = groq_result.get('suggested_category_id')
        chosen_cat = cat_by_id.get(suggested_id) if isinstance(suggested_id, int) else None
        if chosen_cat is None:
            chosen_cat = fallback_cat
        return {
            'name_ne': groq_result['name_ne'].strip(),
            'description_en': groq_result['description_en'].strip(),
            'description_ne': groq_result['description_ne'].strip(),
            'suggested_category_id': chosen_cat.id if chosen_cat else None,
            'suggested_category_name': chosen_cat.name_en if chosen_cat else None,
            'source': 'groq',
        }

    notes_clean = notes.strip()
    desc_en = (
        f'{name_en} prepared for Nepali festival and daily puja rituals. {notes_clean}'.strip()
        if notes_clean
        else f'Authentic {name_en} suitable for Nepali festivals and daily household puja rituals.'
    )
    desc_ne = f'नेपाली चाडपर्व तथा दैनिक पूजापाठका लागि उपयुक्त {name_en}।'
    return {
        'name_ne': name_en,
        'description_en': desc_en,
        'description_ne': desc_ne,
        'suggested_category_id': fallback_cat.id if fallback_cat else None,
        'suggested_category_name': fallback_cat.name_en if fallback_cat else None,
        'source': 'local_fallback',
    }


def get_product_recommendations(product, *, limit=5, request=None):
    """
    Recommend complementary verified in-stock products ("Frequently Bought Together"),
    prioritizing products from the same shop (single-shop COD checkout) and co-occurring
    in festival checklists.
    """
    festival_ids = list(
        PujaItem.objects.filter(product=product).values_list('festival_id', flat=True)
    )
    cooccurring_ids = set(
        PujaItem.objects.filter(festival_id__in=festival_ids, product__isnull=False)
        .exclude(product_id=product.id)
        .values_list('product_id', flat=True)
    )

    candidates = list(
        verified_public_products_qs().exclude(id=product.id)
    )
    scored = []
    for cand in candidates:
        score = 0
        if cand.shop_id == product.shop_id:
            score += 100
        if cand.id in cooccurring_ids:
            score += 40
        if cand.category_id and cand.category_id != product.category_id:
            score += 15
        elif cand.category_id == product.category_id:
            score += 8
        if cand.shop.city.strip().lower() == product.shop.city.strip().lower():
            score += 5
        scored.append((score, -float(cand.effective_price), cand))

    scored.sort(key=lambda item: (-item[0], -item[1], item[2].id))
    top_products = [entry[2] for entry in scored[:limit]]
    return _serialize_products(top_products, request)


def fuzzy_search(*, query, city='', request=None):
    """Spelling-tolerant bilingual search across verified in-stock products and festivals."""
    clean_query = (query or '').strip()
    clean_city = (city or '').strip()
    if not clean_query:
        return {'query': '', 'city': clean_city, 'products': [], 'festivals': []}

    product_qs = verified_public_products_qs(city=clean_city or None)
    scored_products = []
    for prod in product_qs:
        score = fuzzy_score(
            clean_query,
            prod.name_en,
            prod.name_ne,
            prod.description_en,
            prod.category.name_en if prod.category else '',
        )
        if score >= 0.55:
            scored_products.append((score, prod))
    scored_products.sort(key=lambda item: (-item[0], item[1].id))
    matched_products = [entry[1] for entry in scored_products[:10]]

    scored_festivals = []
    for fest in Festival.objects.all():
        score = fuzzy_score(
            clean_query,
            fest.name_en,
            fest.name_ne,
            fest.slug,
            fest.tradition,
        )
        if score >= 0.58:
            scored_festivals.append((score, fest))
    scored_festivals.sort(key=lambda item: (-item[0], item[1].date_start))
    matched_festivals = [entry[1] for entry in scored_festivals[:5]]

    return {
        'query': clean_query,
        'city': clean_city,
        'products': _serialize_products(matched_products, request),
        'festivals': FestivalListSerializer(
            matched_festivals, many=True, context={'request': request}
        ).data,
    }


def get_seller_demand_alerts(seller_user):
    """
    Identify upcoming festivals in the next 45 days (Asia/Kathmandu) and match
    their PujaItems against the seller's own shop inventory for restock / opportunity alerts.
    """
    today = timezone.localdate()
    horizon = today + timedelta(days=UPCOMING_DEMAND_WINDOW_DAYS)

    seller_products = list(
        Product.objects.select_related('shop', 'category').filter(shop__owner=seller_user)
    )
    seller_product_ids = {p.id for p in seller_products}
    seller_shops_exist = Shop.objects.filter(owner=seller_user).exists()

    low_stock_global = [
        {
            'id': p.id,
            'name_en': p.name_en,
            'name_ne': p.name_ne,
            'stock': p.stock,
            'is_available': p.is_available,
            'shop_name': p.shop.name,
        }
        for p in seller_products
        if p.stock <= DEFAULT_LOW_STOCK_THRESHOLD or not p.is_available
    ]

    upcoming_festivals = list(
        Festival.objects.filter(date_start__gte=today, date_start__lte=horizon)
        .prefetch_related('puja_items')
        .order_by('date_start')
    )

    alerts = []
    for fest in upcoming_festivals:
        high_demand_items = []
        matched_low_stock = {}

        for item in fest.puja_items.all():
            seller_matches = []
            if item.product_id in seller_product_ids:
                exact_prod = next((p for p in seller_products if p.id == item.product_id), None)
                if exact_prod:
                    seller_matches.append(exact_prod)
            else:
                for prod in seller_products:
                    if fuzzy_score(item.name_en, prod.name_en, prod.name_ne) >= 0.72:
                        seller_matches.append(prod)

            high_demand_items.append(
                {
                    'name_en': item.name_en,
                    'name_ne': item.name_ne,
                    'quantity': item.quantity,
                    'is_essential': item.is_essential,
                    'seller_has_match': len(seller_matches) > 0,
                }
            )
            for prod in seller_matches:
                if prod.stock <= DEFAULT_LOW_STOCK_THRESHOLD or not prod.is_available:
                    matched_low_stock[prod.id] = {
                        'id': prod.id,
                        'name_en': prod.name_en,
                        'name_ne': prod.name_ne,
                        'stock': prod.stock,
                        'is_available': prod.is_available,
                        'shop_name': prod.shop.name,
                    }

        festival_low_stock = list(matched_low_stock.values()) or low_stock_global[:5]
        alerts.append(
            {
                'festival_id': fest.id,
                'festival_slug': fest.slug,
                'festival_name_en': fest.name_en,
                'festival_name_ne': fest.name_ne,
                'date_start': fest.date_start.isoformat(),
                'days_until': (fest.date_start - today).days,
                'high_demand_items': high_demand_items[:8],
                'low_stock_products': festival_low_stock,
            }
        )

    return {
        'window_days': UPCOMING_DEMAND_WINDOW_DAYS,
        'has_shop': seller_shops_exist,
        'low_stock_products': low_stock_global,
        'alerts': alerts,
    }


def scan_handwritten_list(*, image_base64, mime_type='image/jpeg', city='', request=None):
    """Extract puja items via Groq multimodal vision and match them to local verified products."""
    system_prompt = (
        'You transcribe handwritten or printed Nepali and English puja shopping lists from photos. '
        'Extract each line item and its quantity (use "1 pack" if unspecified). '
        'Return ONLY JSON matching: {"items": [{"raw_text": "...", "quantity": "..."}]}.'
    )
    user_content = [
        {
            'type': 'text',
            'text': 'Transcribe every puja checklist item and quantity visible in this image as JSON.',
        },
        {
            'type': 'image_url',
            'image_url': {'url': f'data:{mime_type};base64,{image_base64}'},
        },
    ]

    groq_result = call_groq_chat(
        [
            {'role': 'system', 'content': system_prompt},
            {'role': 'user', 'content': user_content},
        ],
        model=settings.GROQ_VISION_MODEL,
        expect_json=True,
        timeout=20,
    )

    if groq_result is None or not isinstance(groq_result.get('items'), list):
        return {
            'extracted_items': [],
            'unmatched_count': 0,
            'source': 'local_fallback',
            'notice': (
                'Vision scanning is temporarily unavailable (check GROQ_API_KEY configuration). '
                'You can still search items directly in the Marketplace.'
            ),
        }

    extracted_items = []
    unmatched_count = 0
    for row in groq_result['items']:
        if not isinstance(row, dict):
            continue
        raw_text = str(row.get('raw_text') or '').strip()
        quantity = str(row.get('quantity') or '').strip() or '1'
        if not raw_text:
            continue
        matches = find_best_matching_products(
            raw_text,
            city=city,
            limit=1,
            min_score=0.55,
        )
        matched_serialized = (
            ProductSerializer(matches[0], context={'request': request}).data
            if matches
            else None
        )
        if matched_serialized is None:
            unmatched_count += 1
        extracted_items.append(
            {
                'raw_text': raw_text,
                'quantity': quantity,
                'matched_product': matched_serialized,
            }
        )

    return {
        'extracted_items': extracted_items,
        'unmatched_count': unmatched_count,
        'source': 'groq',
    }
