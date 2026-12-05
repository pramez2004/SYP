from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """
    Custom User model for Chaad Baad.
    Supports five roles: Customer, Seller, Delivery Partner, Pandit, and Admin.
    """

    class Role(models.TextChoices):
        CUSTOMER = 'customer', 'Customer'
        SELLER = 'seller', 'Seller'
        DELIVERY = 'delivery', 'Delivery Partner'
        PANDIT = 'pandit', 'Pandit / Priest'
        ADMIN = 'admin', 'Admin'

    email = models.EmailField(unique=True)
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.CUSTOMER,
    )
    phone_number = models.CharField(max_length=15, blank=True)
    avatar = models.ImageField(upload_to='avatars/', blank=True, null=True)
    preferred_language = models.CharField(
        max_length=5,
        choices=[('en', 'English'), ('ne', 'Nepali')],
        default='ne',
    )
    city = models.CharField(max_length=100, blank=True)  # e.g., Damak, Birtamod, Itahari
    address = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        # `createsuperuser` must produce a real admin, not a default customer.
        if self.is_superuser:
            self.role = self.Role.ADMIN
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.get_full_name()} ({self.role})"

    @property
    def is_seller(self):
        return self.role == self.Role.SELLER

    @property
    def is_customer(self):
        return self.role == self.Role.CUSTOMER

    @property
    def is_delivery_partner(self):
        return self.role == self.Role.DELIVERY

    @property
    def is_pandit(self):
        return self.role == self.Role.PANDIT


class DeliveryPartnerProfile(models.Model):
    """Operational profile and live coordinates for a Chaad Baad delivery partner."""

    class VehicleType(models.TextChoices):
        MOTORBIKE = 'motorbike', 'Motorbike'
        SCOOTER = 'scooter', 'Scooter'
        BICYCLE = 'bicycle', 'Bicycle'
        VAN = 'van', 'Van'

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='delivery_profile',
    )
    city = models.CharField(max_length=100, db_index=True)
    phone = models.CharField(max_length=15)
    vehicle_type = models.CharField(
        max_length=20,
        choices=VehicleType.choices,
        default=VehicleType.MOTORBIKE,
    )
    vehicle_number = models.CharField(max_length=40, blank=True, default='')
    is_available = models.BooleanField(default=True)
    current_lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    current_lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    last_location_updated_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['city', 'user_id']

    def __str__(self):
        name = self.user.get_full_name() or self.user.username
        return f"{name} ({self.city} · {self.vehicle_type})"


class PasswordResetOTP(models.Model):
    """Stores hashed 6-digit email OTPs with 10-minute expiry and attempt tracking."""

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='reset_otps',
    )
    code_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    is_used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', 'is_used', '-created_at']),
        ]

    def __str__(self):
        return f"PasswordResetOTP(user_id={self.user_id}, is_used={self.is_used})"
