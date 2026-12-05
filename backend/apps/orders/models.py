from django.db import models
from django.conf import settings


class Order(models.Model):
    """
    A customer order for puja items.
    Supports Cash on Delivery (COD), eSewa ePay v2, and Khalti KPG-2.
    """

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
        on_delete=models.CASCADE,
        related_name='orders',
    )
    shop = models.ForeignKey(
        'marketplace.Shop',
        on_delete=models.CASCADE,
        related_name='orders',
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
        on_delete=models.SET_NULL,
        related_name='assigned_deliveries',
    )
    assigned_at = models.DateTimeField(null=True, blank=True)
    picked_up_at = models.DateTimeField(null=True, blank=True)
    estimated_delivery_at = models.DateTimeField(null=True, blank=True)
    delivery_otp = models.CharField(max_length=6, blank=True, default='')

    # Timestamps
    placed_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-placed_at']

    def save(self, *args, **kwargs):
        update_fields = kwargs.get('update_fields')
        if self.payment_status == self.PaymentStatus.PAID:
            if not self.is_paid:
                self.is_paid = True
            if update_fields is not None and 'is_paid' not in update_fields:
                kwargs['update_fields'] = [*update_fields, 'is_paid']
        elif self.is_paid and self.payment_status == self.PaymentStatus.PENDING:
            self.payment_status = self.PaymentStatus.PAID
            if update_fields is not None and 'payment_status' not in update_fields:
                kwargs['update_fields'] = [*update_fields, 'payment_status']
        super().save(*args, **kwargs)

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

    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name='tracking_events',
    )
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default='')
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='order_tracking_events',
    )
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f"Order #{self.order_id} · {self.event_type} ({self.title})"


class PaymentTransaction(models.Model):
    """Tracks a digital payment attempt covering 1 or more orders from a checkout."""

    class Gateway(models.TextChoices):
        ESEWA = 'esewa', 'eSewa'
        KHALTI = 'khalti', 'Khalti'

    class Status(models.TextChoices):
        INITIATED = 'initiated', 'Initiated'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'
        CANCELED = 'canceled', 'Canceled'

    transaction_uuid = models.CharField(max_length=64, unique=True, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='payment_transactions',
    )
    orders = models.ManyToManyField(Order, related_name='payment_transactions')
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
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.gateway}:{self.transaction_uuid} ({self.status})"


class OrderItem(models.Model):
    """Individual line item in an order."""

    order = models.ForeignKey(
        Order, on_delete=models.CASCADE, related_name='items'
    )
    product = models.ForeignKey(
        'marketplace.Product',
        on_delete=models.SET_NULL,
        null=True,
        related_name='order_items',
    )

    # Snapshot of product at order time
    product_name = models.CharField(max_length=200)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveIntegerField(default=1)
    line_total = models.DecimalField(max_digits=10, decimal_places=2)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f"{self.quantity}x {self.product_name}"


class CartItem(models.Model):
    """
    Shopping cart item. Cart exists per user, not persisted as a separate model.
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
