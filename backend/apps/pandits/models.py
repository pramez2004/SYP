from decimal import Decimal, ROUND_HALF_UP
import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Avg, Count, F, Q


TWO_PLACES = Decimal('0.01')


def _quantize_money(value: Decimal) -> Decimal:
    return Decimal(value).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class PanditProfile(models.Model):
    """
    Verified Pandit / religious priest directory profile linked 1-to-1 to a User
    with role='pandit'.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='pandit_profile',
    )
    display_name = models.CharField(max_length=160)
    display_name_ne = models.CharField(max_length=160, blank=True, default='')
    tradition = models.CharField(max_length=30, default='hinduism', db_index=True)

    city = models.CharField(max_length=100, db_index=True)
    address = models.CharField(max_length=255, blank=True, default='')
    service_areas = models.JSONField(default=list, blank=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)

    phone = models.CharField(max_length=20, blank=True, default='')
    years_experience = models.PositiveIntegerField(default=1)
    qualification = models.CharField(max_length=200, blank=True, default='')
    languages = models.JSONField(default=list, blank=True)
    bio_en = models.TextField(blank=True, default='')
    bio_ne = models.TextField(blank=True, default='')

    specialties = models.ManyToManyField(
        'festivals.LifeRitual',
        blank=True,
        related_name='specialist_pandits',
    )

    consultation_fee = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal('300.00'),
    )
    ceremony_base_fee = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal('2500.00'),
    )

    is_verified = models.BooleanField(default=False, db_index=True)
    is_available = models.BooleanField(default=True, db_index=True)

    average_rating = models.DecimalField(
        max_digits=3,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    total_reviews = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_verified', '-average_rating', '-years_experience', 'id']

    def __str__(self):
        return f"{self.display_name} ({self.tradition} · {self.city})"

    def recalculate_rating(self):
        """Aggregate customer reviews and persist exact average_rating and total_reviews."""
        agg = self.reviews.aggregate(avg=Avg('rating'), count=Count('id'))
        count = agg['count'] or 0
        avg = agg['avg']
        self.total_reviews = count
        if count == 0 or avg is None:
            self.average_rating = Decimal('0.00')
        else:
            self.average_rating = Decimal(str(avg)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
        self.save(update_fields=['average_rating', 'total_reviews', 'updated_at'])


class PanditBooking(models.Model):
    """An appointment and its quoted service fee. Historical payment claims are retained."""

    class BookingType(models.TextChoices):
        CONSULTATION = 'consultation', 'Consultation'
        CEREMONY = 'ceremony', 'Full Ceremony'

    class ServiceMode(models.TextChoices):
        HOME_VISIT = 'home_visit', 'Home Visit'
        ONLINE = 'online', 'Online Consultation'

    class TimeSlot(models.TextChoices):
        MORNING = 'morning', 'Morning'
        MIDDAY = 'midday', 'Midday'
        EVENING = 'evening', 'Evening'

    class PaymentMethod(models.TextChoices):
        COD = 'cod', 'Cash on Delivery / Ceremony'
        ESEWA = 'esewa', 'eSewa'
        KHALTI = 'khalti', 'Khalti'

    class Status(models.TextChoices):
        REQUESTED = 'requested', 'Requested'
        CONSULTED = 'consulted', 'Sait & Fee Proposed'
        CONFIRMED = 'confirmed', 'Confirmed'
        COMPLETED = 'completed', 'Completed'
        CANCELLED = 'cancelled', 'Cancelled'
        DECLINED = 'declined', 'Declined'

    booking_code = models.CharField(max_length=32, unique=True, blank=True)
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='pandit_bookings',
    )
    pandit = models.ForeignKey(
        PanditProfile,
        on_delete=models.PROTECT,
        related_name='bookings',
    )
    life_ritual = models.ForeignKey(
        'festivals.LifeRitual',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='pandit_bookings',
    )
    festival = models.ForeignKey(
        'festivals.Festival',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='pandit_bookings',
    )
    custom_ritual_name = models.CharField(max_length=200, blank=True, default='')

    booking_type = models.CharField(
        max_length=20,
        choices=BookingType.choices,
        default=BookingType.CEREMONY,
    )
    service_mode = models.CharField(
        max_length=20,
        choices=ServiceMode.choices,
        default=ServiceMode.HOME_VISIT,
    )
    preferred_date_ad = models.DateField()
    preferred_date_bs = models.CharField(max_length=40, blank=True, default='')
    time_slot = models.CharField(
        max_length=20,
        choices=TimeSlot.choices,
        default=TimeSlot.MORNING,
    )

    confirmed_date_ad = models.DateField(null=True, blank=True)
    confirmed_sait_note = models.CharField(max_length=255, blank=True, default='')

    city = models.CharField(max_length=100)
    address = models.CharField(max_length=255, blank=True, default='')
    customer_phone = models.CharField(max_length=20, blank=True, default='')
    notes = models.TextField(blank=True, default='')

    # Mediation & Commission Ledger
    quoted_fee = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    platform_commission_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('10.00'),
    )
    platform_commission_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    pandit_payout_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    advance_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    payment_method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
        default=PaymentMethod.COD,
    )
    is_paid = models.BooleanField(default=False)

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.REQUESTED,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    scheduled_start_at = models.DateTimeField(null=True, blank=True)
    scheduled_end_at = models.DateTimeField(null=True, blank=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    hold_expires_at = models.DateTimeField(null=True, blank=True)
    customer_confirmed_at = models.DateTimeField(null=True, blank=True)
    service_declared_at = models.DateTimeField(null=True, blank=True)
    review_required_at = models.DateTimeField(null=True, blank=True)
    request_key = models.UUIDField(null=True, blank=True, editable=False)
    request_fingerprint = models.CharField(max_length=64, blank=True, default='', editable=False)

    class Meta:
        ordering = ['-created_at', '-id']
        permissions = [('place_booking_review_hold', 'Can place a Pandit booking review hold')]
        indexes = [
            models.Index(fields=['pandit', 'status', 'scheduled_start_at'], name='pandit_booking_schedule_idx'),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['customer', 'request_key'], condition=Q(request_key__isnull=False),
                name='pandit_booking_customer_key_uniq',
            ),
            models.CheckConstraint(
                condition=(
                    Q(scheduled_start_at__isnull=True, scheduled_end_at__isnull=True)
                    | Q(
                        scheduled_start_at__isnull=False, scheduled_end_at__isnull=False,
                        scheduled_start_at__lt=F('scheduled_end_at'),
                        request_key__isnull=False, quoted_fee__isnull=False, quoted_fee__gt=0,
                        platform_commission_rate=10, advance_amount=0, is_paid=False, payment_method='cod',
                    ) & ~Q(request_fingerprint='')
                ),
                name='pandit_booking_canonical_values',
            ),
            models.CheckConstraint(
                condition=Q(scheduled_start_at__isnull=True) | (
                    (Q(accepted_at__isnull=True, hold_expires_at__isnull=True)
                     | Q(accepted_at__isnull=False, hold_expires_at__isnull=False,
                         accepted_at__lt=F('hold_expires_at'), hold_expires_at__lte=F('scheduled_start_at')))
                    & (Q(customer_confirmed_at__isnull=True)
                       | Q(accepted_at__isnull=False, customer_confirmed_at__gte=F('accepted_at'),
                           customer_confirmed_at__lt=F('hold_expires_at')))
                    & (Q(service_declared_at__isnull=True)
                       | Q(customer_confirmed_at__isnull=False, service_declared_at__gte=F('scheduled_end_at')))
                    & (Q(completed_at__isnull=True)
                       | Q(service_declared_at__isnull=False, completed_at__gte=F('service_declared_at')))
                ),
                name='pandit_booking_timestamp_order',
            ),
            models.CheckConstraint(
                condition=Q(scheduled_start_at__isnull=True) | (
                    Q(status__in=['requested', 'declined'], accepted_at__isnull=True,
                      customer_confirmed_at__isnull=True, service_declared_at__isnull=True, completed_at__isnull=True)
                    | Q(status='consulted', accepted_at__isnull=False, customer_confirmed_at__isnull=True,
                        service_declared_at__isnull=True, completed_at__isnull=True)
                    | Q(status='confirmed', customer_confirmed_at__isnull=False, completed_at__isnull=True)
                    | Q(status='completed', completed_at__isnull=False)
                    | Q(status='cancelled', service_declared_at__isnull=True, completed_at__isnull=True)
                ),
                name='pandit_booking_canonical_status',
            ),
        ]

    def __str__(self):
        code = self.booking_code or f'#{self.pk}'
        return f"{code} ({self.pandit.display_name} · {self.status})"

    def recalculate_ledger(self):
        """Set the price and calculate the commission and estimated Pandit entitlement."""
        if self.quoted_fee is None:
            if self.booking_type == self.BookingType.CONSULTATION:
                self.quoted_fee = self.pandit.consultation_fee
            else:
                self.quoted_fee = self.pandit.ceremony_base_fee
        self.quoted_fee = _quantize_money(self.quoted_fee)
        if self.platform_commission_rate is None:
            self.platform_commission_rate = Decimal('10.00')
        rate = Decimal(self.platform_commission_rate)
        commission = _quantize_money(self.quoted_fee * rate / Decimal('100'))
        self.platform_commission_amount = commission
        self.pandit_payout_amount = _quantize_money(self.quoted_fee - commission)
        if self.scheduled_start_at is None:
            self.advance_amount = _quantize_money(self.quoted_fee * Decimal('0.20'))

    def save(self, *args, **kwargs):
        if self._state.adding:
            self.recalculate_ledger()
        needs_code = not self.booking_code
        if needs_code:
            self.booking_code = f'TMP-{uuid.uuid4().hex[:12]}'
        super().save(*args, **kwargs)
        if needs_code:
            final_code = f'CB-PND-{self.pk:04d}'
            PanditBooking.objects.filter(pk=self.pk).update(booking_code=final_code)
            self.booking_code = final_code


class BookingMessage(models.Model):
    """In-app mediated consultation thread message between customer and Pandit."""

    booking = models.ForeignKey(
        PanditBooking,
        on_delete=models.CASCADE,
        related_name='messages',
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='pandit_booking_messages',
    )
    message = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f"Msg on {self.booking.booking_code} by {self.sender.username}"


class PanditReview(models.Model):
    """Verified customer rating & review allowed once a booking reaches 'completed'."""

    booking = models.OneToOneField(
        PanditBooking,
        on_delete=models.CASCADE,
        related_name='review',
    )
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='pandit_reviews',
    )
    pandit = models.ForeignKey(
        PanditProfile,
        on_delete=models.CASCADE,
        related_name='reviews',
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    comment = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f"{self.rating}/5 for {self.pandit.display_name} ({self.booking.booking_code})"

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        self.pandit.recalculate_rating()
