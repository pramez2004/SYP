from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


BS_MONTHS = {
    1: ('Baisakh', 'बैशाख'),
    2: ('Jestha', 'जेठ'),
    3: ('Ashadh', 'असार'),
    4: ('Shrawan', 'श्रावण'),
    5: ('Bhadra', 'भाद्र'),
    6: ('Ashwin', 'असोज'),
    7: ('Kartik', 'कार्तिक'),
    8: ('Mangsir', 'मंसिर'),
    9: ('Poush', 'पुष'),
    10: ('Magh', 'माघ'),
    11: ('Falgun', 'फाल्गुन'),
    12: ('Chaitra', 'चैत'),
}

TRADITION_LABELS = {
    'hinduism': ('Hinduism', 'हिन्दु'),
    'buddhism': ('Buddhism', 'बौद्ध'),
    'islam': ('Islam', 'इस्लाम'),
    'kirat': ('Kirat', 'किरात'),
    'christianity': ('Christianity', 'क्रिश्चियन'),
    'prakriti': ('Prakriti', 'प्रकृति'),
    'bon': ('Bon', 'बोन'),
    'jainism': ('Jainism', 'जैन'),
    'sikhism': ('Sikhism', 'सिख'),
    'bahai': ("Bahá'í Faith", 'बहाई'),
}

TRADITION_CHOICES = [(slug, en) for slug, (en, _ne) in TRADITION_LABELS.items()]

LIFE_RITUAL_CATEGORY_LABELS = {
    'sanskar': ('Life Cycle Sanskar', 'जीवन संस्कार'),
    'newar_buddhist': ('Newar & Buddhist Rites', 'नेवार तथा बौद्ध संस्कार'),
    'daily_sagun': ('Daily Puja & Sagun', 'दैनिक पूजा र सगुन'),
    'home_business': ('Home & Vehicle Puja', 'गृह र सवारी पूजा'),
    'deity': ('Deity Puja & Katha', 'देवपूजा र कथा'),
    'ancestor': ('Ancestor & Shraddha', 'पितृ र श्राद्ध'),
    'planetary': ('Planetary & Shanti', 'ग्रह र शान्ति पूजा'),
    'havan_yagya': ('Havan & Yagya', 'हवन र यज्ञ'),
}

LIFE_RITUAL_CATEGORY_CHOICES = [
    (slug, en) for slug, (en, _ne) in LIFE_RITUAL_CATEGORY_LABELS.items()
]

_NEPALI_DIGITS = str.maketrans('0123456789', '०१२३४५६७८९')


def to_nepali_digits(value):
    """Convert ASCII digits in a number or string to Devanagari numerals."""
    return str(value).translate(_NEPALI_DIGITS)


class Festival(models.Model):
    """
    A Nepali festival / चाडपर्व.
    Stores bilingual info, AD and structured BS dates, and significance.
    """

    name_en = models.CharField(max_length=200)
    name_ne = models.CharField(max_length=200)  # Nepali name, e.g. 'दशैँ'
    slug = models.SlugField(unique=True)
    tradition = models.CharField(
        max_length=20,
        choices=TRADITION_CHOICES,
        default='hinduism',
        db_index=True,
    )

    description_en = models.TextField(blank=True)
    description_ne = models.TextField(blank=True)

    significance_en = models.TextField(blank=True)
    significance_ne = models.TextField(blank=True)

    # Gregorian (AD) date fields
    date_start = models.DateField()
    date_end = models.DateField(blank=True, null=True)  # Multi-day festivals

    # Structured Bikram Sambat (BS) date fields (entered from official calendar)
    bs_year = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(2000), MaxValueValidator(2100)]
    )
    bs_month = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(12)]
    )
    bs_day = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(32)]
    )
    bs_end_year = models.PositiveSmallIntegerField(
        blank=True,
        null=True,
        validators=[MinValueValidator(2000), MaxValueValidator(2100)],
    )
    bs_end_month = models.PositiveSmallIntegerField(
        blank=True,
        null=True,
        validators=[MinValueValidator(1), MaxValueValidator(12)],
    )
    bs_end_day = models.PositiveSmallIntegerField(
        blank=True,
        null=True,
        validators=[MinValueValidator(1), MaxValueValidator(32)],
    )

    image = models.ImageField(upload_to='festivals/', blank=True, null=True)
    banner = models.ImageField(upload_to='festivals/banners/', blank=True, null=True)

    is_national_holiday = models.BooleanField(default=False)
    is_featured = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['date_start']

    def clean(self):
        super().clean()
        if self.date_end and self.date_start and self.date_end < self.date_start:
            raise ValidationError({'date_end': 'End date must be on or after start date.'})

        bs_end_parts = [self.bs_end_year, self.bs_end_month, self.bs_end_day]
        if any(p is not None for p in bs_end_parts) and not all(p is not None for p in bs_end_parts):
            raise ValidationError(
                'bs_end_year, bs_end_month, and bs_end_day must all be provided together.'
            )

    def format_ad_date(self):
        if self.date_end:
            return f'{self.date_start.isoformat()} – {self.date_end.isoformat()}'
        return self.date_start.isoformat()

    def format_bs_date(self):
        month_en, month_ne = BS_MONTHS[self.bs_month]
        start_en = f'{self.bs_year} {month_en} {self.bs_day}'
        start_ne = f'{to_nepali_digits(self.bs_year)} {month_ne} {to_nepali_digits(self.bs_day)}'

        if self.bs_end_year and self.bs_end_month and self.bs_end_day:
            end_month_en, end_month_ne = BS_MONTHS[self.bs_end_month]
            end_en = f'{self.bs_end_year} {end_month_en} {self.bs_end_day}'
            end_ne = (
                f'{to_nepali_digits(self.bs_end_year)} {end_month_ne} '
                f'{to_nepali_digits(self.bs_end_day)}'
            )
            return {'en': f'{start_en} – {end_en}', 'ne': f'{start_ne} – {end_ne}'}

        return {'en': start_en, 'ne': start_ne}

    def __str__(self):
        return f'{self.name_en} / {self.name_ne}'


class RitualStep(models.Model):
    """
    A step in the puja / ritual process for a festival.
    """

    festival = models.ForeignKey(
        Festival, on_delete=models.CASCADE, related_name='ritual_steps'
    )
    order = models.PositiveIntegerField()
    title_en = models.CharField(max_length=200)
    title_ne = models.CharField(max_length=200)
    description_en = models.TextField(blank=True)
    description_ne = models.TextField(blank=True)
    image = models.ImageField(upload_to='rituals/', blank=True, null=True)

    class Meta:
        ordering = ['festival', 'order']
        unique_together = ['festival', 'order']

    def __str__(self):
        return f'{self.festival.name_en} — Step {self.order}: {self.title_en}'


class PujaItem(models.Model):
    """
    An item needed for a festival's puja checklist.
    Optionally links to a marketplace product.
    """

    festival = models.ForeignKey(
        Festival, on_delete=models.CASCADE, related_name='puja_items'
    )
    name_en = models.CharField(max_length=200)
    name_ne = models.CharField(max_length=200)
    quantity = models.CharField(max_length=50)  # e.g., "1 bundle", "5 pieces"
    is_essential = models.BooleanField(default=True)
    product = models.ForeignKey(
        'marketplace.Product',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='puja_items',
    )

    class Meta:
        ordering = ['-is_essential', 'name_en']

    def clean(self):
        super().clean()
        if not self.quantity or not self.quantity.strip():
            raise ValidationError({'quantity': 'Quantity cannot be empty.'})

    def __str__(self):
        return f'{self.name_en} for {self.festival.name_en}'


class LifeRitual(models.Model):
    """
    An occasion-based Nepali life ritual / puja without a fixed annual calendar date
    (e.g., Nwaran, Pasni, Bratabandha, Bel Bibaha, Janku, Griha Pravesh).
    """

    slug = models.SlugField(unique=True)
    name_en = models.CharField(max_length=200)
    name_ne = models.CharField(max_length=200)
    category = models.CharField(
        max_length=24,
        choices=LIFE_RITUAL_CATEGORY_CHOICES,
        db_index=True,
    )
    tradition = models.CharField(
        max_length=20,
        choices=TRADITION_CHOICES,
        default='hinduism',
    )

    timing_note_en = models.CharField(max_length=200, blank=True)
    timing_note_ne = models.CharField(max_length=200, blank=True)

    description_en = models.TextField(blank=True)
    description_ne = models.TextField(blank=True)
    significance_en = models.TextField(blank=True)
    significance_ne = models.TextField(blank=True)

    needs_pandit = models.BooleanField(default=True)
    is_featured = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_featured', 'name_en']

    def __str__(self):
        return f'{self.name_en} / {self.name_ne}'


class LifeRitualStep(models.Model):
    """Ordered ritual step for a LifeRitual."""

    ritual = models.ForeignKey(
        LifeRitual, on_delete=models.CASCADE, related_name='steps'
    )
    order = models.PositiveIntegerField()
    title_en = models.CharField(max_length=200)
    title_ne = models.CharField(max_length=200)
    description_en = models.TextField(blank=True)
    description_ne = models.TextField(blank=True)

    class Meta:
        ordering = ['ritual', 'order']
        unique_together = ('ritual', 'order')

    def __str__(self):
        return f'{self.ritual.name_en} — Step {self.order}: {self.title_en}'


class LifeRitualItem(models.Model):
    """Samagri checklist item for a LifeRitual, optionally linked to a marketplace Product."""

    ritual = models.ForeignKey(
        LifeRitual, on_delete=models.CASCADE, related_name='items'
    )
    name_en = models.CharField(max_length=200)
    name_ne = models.CharField(max_length=200)
    quantity = models.CharField(max_length=50)
    is_essential = models.BooleanField(default=True)
    product = models.ForeignKey(
        'marketplace.Product',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='life_ritual_items',
    )

    class Meta:
        ordering = ['-is_essential', 'name_en']

    def clean(self):
        super().clean()
        if not self.quantity or not self.quantity.strip():
            raise ValidationError({'quantity': 'Quantity cannot be empty.'})

    def __str__(self):
        return f'{self.name_en} for {self.ritual.name_en}'


class TrackedCelebration(models.Model):
    """
    A user's tracked festival, life ritual, or custom family celebration with
    Nepal-time countdown, celebration scale settings, and saved smart package.
    """

    class SpaceSize(models.TextChoices):
        PUJA_ROOM = 'puja_room', 'Puja Room'
        FULL_HOME = 'full_home', 'Full Home'
        COURTYARD = 'courtyard', 'Courtyard / Event'

    class PackageTier(models.TextChoices):
        ESSENTIAL = 'essential', 'Essential'
        STANDARD = 'standard', 'Standard'
        GRAND = 'grand', 'Grand'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='tracked_celebrations',
    )
    festival = models.ForeignKey(
        Festival,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tracked_by',
    )
    life_ritual = models.ForeignKey(
        LifeRitual,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tracked_by',
    )
    custom_title = models.CharField(max_length=180, blank=True, default='')

    target_date_ad = models.DateField()
    target_date_bs = models.CharField(max_length=50, blank=True, default='')

    guest_count = models.PositiveIntegerField(default=8)
    space_size = models.CharField(
        max_length=20,
        choices=SpaceSize.choices,
        default=SpaceSize.FULL_HOME,
    )
    tier = models.CharField(
        max_length=20,
        choices=PackageTier.choices,
        default=PackageTier.STANDARD,
    )
    city = models.CharField(max_length=80, blank=True, default='')
    budget_npr = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )
    planned_items = models.JSONField(default=list, blank=True)
    is_package_ordered = models.BooleanField(default=False)
    pandit_booking_id = models.PositiveIntegerField(null=True, blank=True)
    priest_arranged = models.BooleanField(default=False)
    final_check_done = models.BooleanField(default=False)
    notes = models.TextField(blank=True, default='')

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['target_date_ad', 'id']

    def save(self, *args, **kwargs):
        if self.festival_id:
            if self.target_date_ad is None:
                self.target_date_ad = self.festival.date_start
            if not self.target_date_bs:
                bs_info = self.festival.format_bs_date()
                self.target_date_bs = bs_info.get('en', '') if isinstance(bs_info, dict) else ''
        super().save(*args, **kwargs)

    @property
    def title_en(self):
        if self.custom_title and self.custom_title.strip():
            return self.custom_title.strip()
        if self.festival_id:
            return self.festival.name_en
        if self.life_ritual_id:
            return self.life_ritual.name_en
        return 'My Celebration'

    @property
    def title_ne(self):
        if self.custom_title and self.custom_title.strip():
            if self.festival_id:
                return self.festival.name_ne or self.custom_title.strip()
            if self.life_ritual_id:
                return self.life_ritual.name_ne or self.custom_title.strip()
            return self.custom_title.strip()
        if self.festival_id:
            return self.festival.name_ne or self.festival.name_en
        if self.life_ritual_id:
            return self.life_ritual.name_ne or self.life_ritual.name_en
        return 'मेरो उत्सव'

    @property
    def days_remaining(self):
        """Days until target_date_ad using Nepal time (Asia/Kathmandu)."""
        if not self.target_date_ad:
            return 0
        return (self.target_date_ad - timezone.localdate()).days

    def get_milestones_and_readiness(self):
        """
        Compute preparation milestones and overall readiness score (0-100)
        from days_remaining (Asia/Kathmandu), saved smart package, pandit
        booking or manual priest arrangement, order status, and final fresh check.
        """
        days = self.days_remaining
        has_package = bool(self.planned_items)
        has_pandit_booking = bool(self.pandit_booking_id)
        has_priest = has_pandit_booking or bool(self.priest_arranged)
        needs_pandit = bool(self.life_ritual and self.life_ritual.needs_pandit)
        package_ordered = bool(self.is_package_ordered)
        final_fresh_done = bool(self.final_check_done) or (package_ordered and days <= 1)

        def _status(completed, due_days_before):
            if completed:
                return 'completed'
            if days < due_days_before and days < 0:
                return 'overdue'
            if days <= due_days_before:
                return 'due_now'
            return 'upcoming'

        if has_pandit_booking:
            priest_desc_en = f'Linked consultation booking #{self.pandit_booking_id}'
            priest_desc_ne = f'बुकिङ #{to_nepali_digits(self.pandit_booking_id)} जोडिएको छ'
        elif self.priest_arranged:
            priest_desc_en = 'Family priest / ritual lead confirmed.'
            priest_desc_ne = 'पारिवारिक पुरोहित वा पण्डित निश्चित गरियो।'
        else:
            priest_desc_en = 'Reserve auspicious muhurat slot or confirm your family priest.'
            priest_desc_ne = 'शुभ साइतका लागि पण्डित बुक वा परिवारको पुरोहित निश्चित गर्नुहोस्।'

        milestones = [
            {
                'key': 'plan_scale',
                'title_en': 'Plan guest count & smart puja package',
                'title_ne': 'पाहुना संख्या र स्मार्ट पूजा प्याकेज तय गर्नुहोस्',
                'description_en': (
                    f'{self.guest_count} guests · {self.get_space_size_display()} · '
                    f'{self.get_tier_display()} tier'
                ),
                'description_ne': f'{to_nepali_digits(self.guest_count)} जना पाहुनाका लागि तयारी',
                'due_days_before': 14,
                'completed': has_package or package_ordered,
                'status': _status(has_package or package_ordered, 14),
            },
            {
                'key': 'book_pandit',
                'title_en': (
                    'Book verified Pandit'
                    if needs_pandit
                    else 'Confirm family priest / ritual lead'
                ),
                'title_ne': 'प्रमाणित पण्डित वा पुरोहित निश्चित गर्नुहोस्',
                'description_en': priest_desc_en,
                'description_ne': priest_desc_ne,
                'due_days_before': 7,
                'completed': has_priest,
                'status': _status(has_priest, 7),
            },
            {
                'key': 'order_package',
                'title_en': 'Order Smart Puja Package samagri',
                'title_ne': 'स्मार्ट पूजा सामग्री प्याकेज अर्डर गर्नुहोस्',
                'description_en': 'Order dry samagri, brassware & diyo ahead of festival rush.',
                'description_ne': 'चाडपर्वको भीडअघि नै मुख्य पूजा सामग्री मगाउनुहोस्।',
                'due_days_before': 3,
                'completed': package_ordered,
                'status': _status(package_ordered, 3),
            },
            {
                'key': 'final_fresh_check',
                'title_en': 'Final check for fresh flowers, fruits & prasad',
                'title_ne': 'ताजा फूल, फलफूल र प्रसादको अन्तिम तयारी',
                'description_en': 'Arrange marigold garlands, milk, fruits, and final kalash setup.',
                'description_ne': 'सयपत्री माला, फलफूल, दूध र कलशको अन्तिम तयारी गर्नुहोस्।',
                'due_days_before': 1,
                'completed': final_fresh_done,
                'status': _status(final_fresh_done, 1),
            },
        ]

        completed_count = sum(1 for item in milestones if item['completed'])
        readiness = min(100, completed_count * 25)

        return milestones, readiness

    def __str__(self):
        return f'{self.user} — {self.title_en} ({self.target_date_ad})'
