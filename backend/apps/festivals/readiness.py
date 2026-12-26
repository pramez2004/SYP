"""Project preparation evidence and compare saved celebration requirements."""

from collections import Counter
from zoneinfo import ZoneInfo

from django.utils import timezone

from apps.pandits.booking_lifecycle import lifecycle_state, requires_review
from apps.pandits.models import PanditBooking


KATHMANDU = ZoneInfo('Asia/Kathmandu')
MAX_PACKAGE_LINES = 100
MAX_PACKAGE_QUANTITY = 100_000
MAX_PRODUCT_ID = 2**63 - 1
BOOKING_CREDIT = {'confirmed', 'awaiting_acknowledgement', 'completed'}


def positive_integer(value, limit):
    if isinstance(value, str) and len(value) <= 19 and value.isascii() and value.isdecimal():
        value = int(value)
    if type(value) is not int or not 1 <= value <= limit:
        raise ValueError
    return value


def package_quantities(items, *, strict=False):
    """Compare normalized quantities while accepting stored legacy display metadata."""
    quantities = Counter()
    if not isinstance(items, list):
        if strict:
            raise ValueError
        return quantities
    if strict and len(items) > MAX_PACKAGE_LINES:
        raise ValueError
    for entry in items:
        try:
            product_id = positive_integer(entry.get('product_id'), MAX_PRODUCT_ID)
            quantity = positive_integer(entry.get('quantity', 1), MAX_PACKAGE_QUANTITY)
            combined = quantities[product_id] + quantity
            if combined > MAX_PACKAGE_QUANTITY:
                raise ValueError
        except (AttributeError, ValueError):
            if strict:
                raise ValueError from None
            continue
        quantities[product_id] = combined
    return quantities


def occurrence(festival_id, life_ritual_id, title, day):
    custom_identity = ' '.join((title or '').split()).casefold() if not festival_id and not life_ritual_id else ''
    return festival_id, life_ritual_id, custom_identity, day


def booking_matches(booking, user_id, occasion):
    festival_id, life_ritual_id, _, day = occasion
    return bool(
        booking.customer_id == user_id
        and booking.booking_type == PanditBooking.BookingType.CEREMONY
        and booking.scheduled_start_at
        and booking.scheduled_end_at
        and booking.scheduled_start_at < booking.scheduled_end_at
        and booking.scheduled_start_at.astimezone(KATHMANDU).date() == day
        and (not booking.festival_id or booking.festival_id == festival_id)
        and (not booking.life_ritual_id or booking.life_ritual_id == life_ritual_id)
    )


def booking_state(plan, now):
    booking = plan.ceremony_booking
    if booking is None:
        return None
    occasion = occurrence(plan.festival_id, plan.life_ritual_id, plan.custom_title, plan.target_date_ad)
    if not booking_matches(booking, plan.user_id, occasion):
        return 'unavailable'
    if requires_review(booking):
        return 'review_required'
    state = lifecycle_state(booking, now)
    if state in BOOKING_CREDIT and not booking.customer_confirmed_at:
        return 'review_required'
    return state


def project_readiness(plan, now=None):
    now = now if now is not None else timezone.now()
    days = (plan.target_date_ad - now.astimezone(KATHMANDU).date()).days if plan.target_date_ad else 0
    saved = bool(plan.pk and not plan._state.adding)
    ceremony = booking_state(plan, now) if saved else None
    if saved:
        supplies = plan.supplies_state or ('review_required' if plan.is_package_ordered else 'pending')
    else:
        supplies = 'not_required' if plan.supplies_state == 'not_required' else 'pending'
    lead_review = None
    if plan.ceremony_lead_review_required:
        lead_review = 'scope_changed'
    elif plan.ceremony_lead_review_required is None and plan.pandit_booking_id:
        lead_review = 'legacy_booking_unverified'
    elif ceremony in {'review_required', 'unavailable'}:
        lead_review = 'booking_needs_review'
    supply_review = None
    if supplies == 'review_required':
        supply_review = 'scope_changed' if plan.supplies_state else 'legacy_purchase_unverified'
    valid_plan = bool(saved and plan.target_date_ad and (
        plan.festival_id or plan.life_ritual_id or (plan.custom_title or '').strip()
    ))

    def step(key, title_en, title_ne, description_en, description_ne, due, source=None,
             *, applicable=True, review=None):
        if not saved:
            source = review = None
        completed = applicable and source is not None
        urgency = 'overdue' if days < 0 else 'due_now' if days <= due else 'upcoming'
        if not applicable:
            description_en = 'Not required for this plan.'
            description_ne = 'यो योजनाका लागि आवश्यक छैन।'
        return {
            'key': key, 'title_en': title_en, 'title_ne': title_ne,
            'description_en': description_en, 'description_ne': description_ne,
            'due_days_before': due, 'status': 'completed' if completed else urgency if applicable else 'upcoming',
            'urgency': urgency if applicable else None,
            'completed': completed, 'applicable': applicable,
            'review_required': applicable and review is not None,
            'review_reason': review if applicable else None, 'source': source,
        }

    manual = saved and plan.priest_arranged and not plan.ceremony_lead_not_required
    linked = ceremony in BOOKING_CREDIT and not plan.ceremony_lead_not_required
    if manual:
        lead_en, lead_ne = 'Arranged independently.', 'आफैं व्यवस्था गरिएको छ।'
    elif linked:
        lead_en, lead_ne = 'Ceremony booking confirmed.', 'समारोहको बुकिङ पुष्टि भएको छ।'
    else:
        lead_en, lead_ne = 'Review your ceremony lead arrangement.', 'समारोह सञ्चालनको व्यवस्था जाँच्नुहोस्।'
    milestones = [
        step('plan_scale', 'Save preparation plan', 'तयारी योजना सुरक्षित गर्नुहोस्',
             'Save the details for this celebration.', 'यो उत्सवका विवरण सुरक्षित गर्नुहोस्।', 14,
             'saved_plan' if valid_plan else None),
        step('book_pandit', 'Arrange a ceremony lead', 'समारोह सञ्चालनको व्यवस्था गर्नुहोस्',
             lead_en, lead_ne, 7, 'manual' if manual else 'booking' if linked else None,
             applicable=not plan.ceremony_lead_not_required,
             review=lead_review),
        step('order_package', 'Prepare required supplies', 'आवश्यक सामग्री तयार गर्नुहोस्',
             'Confirm when your supplies are ready.', 'सामग्री तयार भएपछि पुष्टि गर्नुहोस्।', 3,
             'manual' if supplies == 'ready' else None, applicable=supplies != 'not_required',
             review=supply_review),
        step('final_fresh_check', 'Confirm final preparation', 'अन्तिम तयारी पुष्टि गर्नुहोस्',
             'Check that final preparations are complete.', 'अन्तिम तयारी पूरा भए नभएको जाँच्नुहोस्।', 1,
             'manual' if plan.final_check_done else None, review='scope_changed' if plan.final_review_required else None),
    ]
    completed = sum(step['completed'] for step in milestones)
    applicable = sum(step['applicable'] for step in milestones)
    return {
        'milestones': milestones,
        'days_remaining': days,
        'completed_steps': completed,
        'applicable_steps': applicable,
        'readiness_percent': (100 * completed + applicable // 2) // applicable,
        'supplies_state': supplies,
        'ceremony_booking_state': ceremony,
        'ceremony_booking_id': plan.ceremony_booking_id if ceremony not in (None, 'unavailable') else None,
    }
