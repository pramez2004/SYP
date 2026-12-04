from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """
    Custom User model for Chaad Baad.
    Supports three roles: Customer, Seller, and Admin.
    """

    class Role(models.TextChoices):
        CUSTOMER = 'customer', 'Customer'
        SELLER = 'seller', 'Seller'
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
