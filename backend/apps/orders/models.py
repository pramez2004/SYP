from datetime import timedelta
from uuid import uuid4

from django.db import models
from django.conf import settings
from django.utils import timezone


# Match any non-whitespace character, with the same explicit set on SQLite and PostgreSQL.
PROVIDER_IDENTIFIER_ASSIGNED = '[^\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]'
KHALTI_PIDX_CONSTRAINT = 'orders_khalti_pidx_assigned_uniq'
KHALTI_REFERENCE_CONSTRAINT = 'orders_khalti_ref_assigned_uniq'


class CartState(models.Model):
    customer = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    public_id = models.UUIDField(default=uuid4, unique=True, editable=False)
    generation = models.UUIDField(default=uuid4, editable=False)


class Checkout(models.Model):
    class Disposition(models.TextChoices):
        COMMITTED = 'committed', 'Committed'
        ABANDONED = 'abandoned', 'Abandoned'

    cart = models.ForeignKey(CartState, on_delete=models.PROTECT, related_name='checkouts')
    key = models.UUIDField(editable=False)
    source_generation = models.UUIDField(editable=False)
    source_revision = models.CharField(max_length=141, editable=False)
    disposition = models.CharField(max_length=10, choices=Disposition.choices, editable=False)
    fingerprint_version = models.PositiveSmallIntegerField(null=True, editable=False)
    fingerprint = models.CharField(max_length=64, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['cart', 'key'], name='orders_checkout_cart_key_uniq'),
            models.UniqueConstraint(
                fields=['cart', 'source_generation'], condition=models.Q(disposition='committed'),
                name='orders_checkout_consumed_generation_uniq',
            ),
            models.CheckConstraint(
                condition=(models.Q(disposition='committed', fingerprint_version__isnull=False)
                           & ~models.Q(fingerprint='')) | models.Q(
                    disposition='abandoned', fingerprint_version__isnull=True, fingerprint='',
                ),
                name='orders_checkout_fingerprint_shape',
            ),
        ]

    def __str__(self):
        return str(self.key)


class OrderManager(models.Manager):
    def get_queryset(self):
        # Only locked handoff verification needs the private attempt history.
        return super().get_queryset().defer('delivery_pin_failures')


class Order(models.Model):
    """
    A customer order for puja items.
    Supports Cash on Delivery (COD), eSewa ePay v2, and Khalti KPG-2.
    """

    objects = OrderManager()

    class Status(models.TextChoices):
        PLACED = 'placed', 'Placed'
        CONFIRMED = 'confirmed', 'Confirmed'
        PACKED = 'packed', 'Packed'
        OUT_FOR_DELIVERY = 'out_for_delivery', 'Out for Delivery'
        DELIVERED = 'delivered', 'Delivered'
        CANCELLED = 'cancelled', 'Cancelled'

    class PaymentMethod(models.TextChoices):
        COD = 'cod', 'Cash on Delivery'
        ESEWA = 'esewa', 'eSewa'
        KHALTI = 'khalti', 'Khalti'

    class PaymentStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        PAID = 'paid', 'Paid'
        FAILED = 'failed', 'Failed'
        REFUNDED = 'refunded', 'Refunded'

    class AddressLabel(models.TextChoices):
        HOME = 'home', 'Home'
        OFFICE = 'office', 'Office'

    class FulfillmentType(models.TextChoices):
        DELIVERY = 'delivery', 'Standard Delivery'
        PICKUP = 'pickup', 'Shop Pickup'

    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='orders',
    )
    shop = models.ForeignKey(
        'marketplace.Shop',
        on_delete=models.PROTECT,
        related_name='orders',
    )
    checkout = models.ForeignKey(
        Checkout, on_delete=models.PROTECT, related_name='orders', null=True, editable=False,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PLACED,
    )

    # Delivery info (snapshot at order time)
    recipient_name = models.CharField(max_length=120, blank=True, default='')
    delivery_province = models.CharField(
        max_length=80, blank=True, default='Koshi Province'
    )
    delivery_city = models.CharField(max_length=100)
    delivery_area = models.CharField(max_length=120, blank=True, default='')
    delivery_landmark = models.CharField(max_length=160, blank=True, default='')
    delivery_address = models.TextField()
    delivery_phone = models.CharField(max_length=15)
    address_label = models.CharField(
        max_length=10,
        choices=AddressLabel.choices,
        default=AddressLabel.HOME,
    )
    fulfillment_type = models.CharField(
        max_length=16,
        choices=FulfillmentType.choices,
        default=FulfillmentType.DELIVERY,
    )

    # Price summary
    subtotal = models.DecimalField(max_digits=10, decimal_places=2)
    delivery_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=10, decimal_places=2)

    # Payment
    payment_method = models.CharField(
        max_length=30,
        choices=PaymentMethod.choices,
        default=PaymentMethod.COD,
    )
    payment_status = models.CharField(
        max_length=20,
        choices=PaymentStatus.choices,
        default=PaymentStatus.PENDING,
    )
    is_paid = models.BooleanField(default=False)

    # Notes
    customer_note = models.TextField(blank=True)

    # Last-mile delivery dispatch & OTP handoff
    delivery_partner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='assigned_deliveries',
    )
    assigned_at = models.DateTimeField(null=True, blank=True)
    tracking_assignment = models.UUIDField(null=True, unique=True, editable=False)
    picked_up_at = models.DateTimeField(null=True, blank=True)
    estimated_delivery_at = models.DateTimeField(null=True, blank=True)
    delivery_otp = models.CharField(max_length=6, blank=True, default='')
    delivery_pin_failures = models.JSONField(
        default=list, db_default=models.Value([], output_field=models.JSONField()), editable=False,
    )

    # Timestamps
    placed_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-placed_at']
        constraints = [
            models.UniqueConstraint(fields=['checkout', 'shop'], name='orders_checkout_shop_uniq'),
        ]

    def __str__(self):
        return f"Order #{self.pk} — {self.customer.get_full_name()} ({self.status})"


class OrderTrackingEvent(models.Model):
    """Chronological tracking timeline entry for an order's fulfillment lifecycle."""

    class EventType(models.TextChoices):
        PLACED = 'placed', 'Placed'
        CONFIRMED = 'confirmed', 'Confirmed'
        PACKED = 'packed', 'Packed'
        RIDER_ASSIGNED = 'rider_assigned', 'Rider Assigned'
        OUT_FOR_DELIVERY = 'out_for_delivery', 'Out for Delivery'
        LOCATION_UPDATE = 'location_update', 'Location Update'
        DELIVERED = 'delivered', 'Delivered'
        CANCELLED = 'cancelled', 'Cancelled'

    class Checkpoint(models.TextChoices):
        PICKED_UP = 'picked_up', 'Picked up'
        ON_THE_WAY = 'on_the_way', 'On the way'
        ALMOST_THERE = 'almost_there', 'Almost there'
        ARRIVED = 'arrived', 'Arrived'

    order = models.ForeignKey(
        Order,
        on_delete=models.PROTECT,
        related_name='tracking_events',
    )
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default='')
    checkpoint_code = models.CharField(max_length=16, choices=Checkpoint.choices, blank=True, default='')
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='order_tracking_events',
    )
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    @property
    def public_title(self):
        return 'Delivery update' if self.event_type == self.EventType.LOCATION_UPDATE else self.title

    @property
    def public_description(self):
        if self.event_type == self.EventType.LOCATION_UPDATE:
            return dict(self.Checkpoint.choices).get(self.checkpoint_code, 'Delivery status updated.')
        return self.description

    def __str__(self):
        return f"Order #{self.order_id} · {self.event_type} ({self.public_title})"


class OrderRiderLocation(models.Model):
    """The latest sample for one delivery assignment."""

    class Source(models.TextChoices):
        DEVICE = 'device', 'Device'
        DEMO = 'demo', 'Demo'

    order = models.OneToOneField(Order, on_delete=models.CASCADE, primary_key=True)
    assignment = models.UUIDField()
    customer_revision = models.PositiveBigIntegerField()
    rider_revision = models.PositiveBigIntegerField()
    latitude = models.DecimalField(max_digits=9, decimal_places=6)
    longitude = models.DecimalField(max_digits=9, decimal_places=6)
    sampled_at = models.DateTimeField()
    received_at = models.DateTimeField()
    source = models.CharField(max_length=6, choices=Source.choices)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(latitude__range=(-90, 90), longitude__range=(-180, 180)),
                name='orders_rider_fix_coordinate_bounds',
            ),
            models.CheckConstraint(
                condition=models.Q(source__in=['device', 'demo']),
                name='orders_rider_fix_source',
            ),
        ]


class PaymentTransaction(models.Model):
    """Tracks a digital payment attempt covering 1 or more orders from a checkout."""

    INITIATION_REVIEW_AFTER = timedelta(seconds=60)

    class Gateway(models.TextChoices):
        ESEWA = 'esewa', 'eSewa'
        KHALTI = 'khalti', 'Khalti'

    class Status(models.TextChoices):
        INITIATED = 'initiated', 'Initiated'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'
        CANCELED = 'canceled', 'Canceled'

    class InitiationState(models.TextChoices):
        NOT_STARTED = 'not_started', 'Not started'
        DISPATCHING = 'dispatching', 'Dispatching'
        UNCERTAIN = 'uncertain', 'Uncertain'
        READY = 'ready', 'Ready'

    class InitiationOutcome(models.TextChoices):
        AMBIGUOUS = 'ambiguous', 'Unconfirmed provider acknowledgement'
        BINDING_CONFLICT = 'binding_conflict', 'Provider or checkout identity conflict'
        PERSISTENCE_FAILURE = 'persistence_failure', 'Acknowledgement could not be persisted'

    transaction_uuid = models.CharField(max_length=64, unique=True, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='payment_transactions',
    )
    orders = models.ManyToManyField(Order, related_name='payment_transactions')
    checkout = models.OneToOneField(
        Checkout, on_delete=models.PROTECT, related_name='wallet_attempt', null=True, editable=False,
    )
    gateway = models.CharField(max_length=20, choices=Gateway.choices)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.INITIATED,
    )
    gateway_ref_id = models.CharField(max_length=120, blank=True, default='')
    pidx = models.CharField(max_length=120, blank=True, default='', db_index=True)
    raw_response = models.JSONField(default=dict, blank=True)
    initiation_state = models.CharField(max_length=11, choices=InitiationState.choices, null=True, editable=False)
    initiation_claim = models.UUIDField(null=True, editable=False)
    initiation_claimed_at = models.DateTimeField(null=True, editable=False)
    initiation_outcome_at = models.DateTimeField(null=True, editable=False)
    initiation_outcome = models.CharField(max_length=24, choices=InitiationOutcome.choices, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.CheckConstraint(
                condition=(models.Q(initiation_state__isnull=True, initiation_claim__isnull=True,
                                    initiation_claimed_at__isnull=True, initiation_outcome_at__isnull=True,
                                    initiation_outcome='') & (models.Q(checkout__isnull=True) | models.Q(gateway='esewa')))
                | (models.Q(initiation_state__isnull=False, gateway='khalti', checkout__isnull=False) & (
                    models.Q(initiation_state='not_started', initiation_claim__isnull=True,
                             initiation_claimed_at__isnull=True, initiation_outcome_at__isnull=True,
                             initiation_outcome='', pidx='')
                    | models.Q(initiation_state='dispatching', initiation_claim__isnull=False,
                               initiation_claimed_at__isnull=False, initiation_outcome_at__isnull=True,
                               initiation_outcome='', pidx='')
                    | models.Q(initiation_state='uncertain', initiation_claim__isnull=False,
                               initiation_claimed_at__isnull=False, initiation_outcome_at__isnull=False, pidx='',
                               initiation_outcome__in=('ambiguous', 'binding_conflict', 'persistence_failure'))
                    | (models.Q(initiation_state='ready', initiation_claim__isnull=False,
                                initiation_claimed_at__isnull=False, initiation_outcome_at__isnull=False,
                                initiation_outcome='') & ~models.Q(pidx=''))
                )),
                name='orders_khalti_initiation_shape',
            ),
            models.UniqueConstraint(
                fields=['pidx'],
                condition=models.Q(gateway='khalti', pidx__regex=PROVIDER_IDENTIFIER_ASSIGNED),
                name=KHALTI_PIDX_CONSTRAINT,
            ),
            models.UniqueConstraint(
                fields=['gateway_ref_id'],
                condition=models.Q(gateway='khalti', gateway_ref_id__regex=PROVIDER_IDENTIFIER_ASSIGNED),
                name=KHALTI_REFERENCE_CONSTRAINT,
            ),
        ]

    def __str__(self):
        return f"{self.gateway}:{self.transaction_uuid} ({self.status})"

    @property
    def current_initiation_state(self):
        if (self.initiation_state == self.InitiationState.DISPATCHING
                and timezone.now() >= self.initiation_claimed_at + self.INITIATION_REVIEW_AFTER):
            return self.InitiationState.UNCERTAIN
        return self.initiation_state


class PaymentReconciliationReceipt(models.Model):
    """Verified funds held for review separately from the order's allocated payment."""

    class Reason(models.TextChoices):
        CANCELED_CHECKOUT = 'canceled_checkout', 'Canceled checkout'
        AMOUNT_MISMATCH = 'amount_mismatch', 'Amount mismatch'
        AMOUNT_MISMATCH_AFTER_SETTLEMENT = 'amount_mismatch_after_settlement', 'Amount mismatch after settlement'

    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending review'

    payment = models.OneToOneField(
        PaymentTransaction, on_delete=models.PROTECT, related_name='reconciliation_receipt',
    )
    gateway = models.CharField(max_length=20, choices=PaymentTransaction.Gateway.choices)
    provider_payment_id = models.CharField(max_length=120)
    provider_reference = models.CharField(max_length=120)
    currency = models.CharField(max_length=3, default='NPR')
    expected_amount = models.DecimalField(max_digits=10, decimal_places=2)
    received_amount = models.DecimalField(max_digits=20, decimal_places=2)
    verified_at = models.DateTimeField()
    reason = models.CharField(max_length=40, choices=Reason.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    order_snapshot = models.JSONField()
    verification_evidence = models.JSONField()

    class Meta:
        ordering = ['-verified_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(expected_amount__gt=0, received_amount__gt=0, currency='NPR'),
                name='orders_receipt_amounts_and_currency',
            ),
        ]

    def __str__(self):
        return f'Reconciliation receipt for {self.payment.transaction_uuid}'


class OrderItem(models.Model):
    """Individual line item in an order."""

    class ReservationState(models.TextChoices):
        RESERVED = 'reserved', 'Reserved'
        RELEASED = 'released', 'Released'
        CONSUMED = 'consumed', 'Consumed'

    order = models.ForeignKey(
        Order, on_delete=models.PROTECT, related_name='items'
    )
    product = models.ForeignKey(
        'marketplace.Product',
        on_delete=models.PROTECT,
        null=True,
        related_name='order_items',
    )

    # Snapshot of product at order time
    product_name = models.CharField(max_length=200)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveIntegerField(default=1)
    line_total = models.DecimalField(max_digits=10, decimal_places=2)
    reservation_state = models.CharField(
        max_length=8, choices=ReservationState.choices, null=True, editable=False,
    )

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(reservation_state__isnull=True) | models.Q(
                    reservation_state__in=('reserved', 'released', 'consumed'),
                    product__isnull=False,
                    quantity__gt=0,
                ),
                name='orders_valid_stock_reservation',
            ),
        ]

    def __str__(self):
        return f"{self.quantity}x {self.product_name}"


class CartItem(models.Model):
    """
    Shopping cart item guarded by the user's CartState when written.
    Each CartItem links a user to a product with a quantity.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='cart_items',
    )
    product = models.ForeignKey(
        'marketplace.Product',
        on_delete=models.CASCADE,
        related_name='cart_items',
    )
    quantity = models.PositiveIntegerField(default=1)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ['user', 'product']
        ordering = ['-added_at']

    def __str__(self):
        return f"{self.user.username}: {self.quantity}x {self.product.name_en}"

    @property
    def line_total(self):
        return self.product.effective_price * self.quantity
