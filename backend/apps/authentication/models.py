from uuid import uuid4

from django.contrib.auth.hashers import is_password_usable
from django.contrib.auth.models import AbstractUser
from django.db import models, router, transaction
from django.db.models.functions import Lower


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
    auth_revision = models.PositiveBigIntegerField(default=1, db_default=1, editable=False)

    class Meta(AbstractUser.Meta):
        constraints = [
            models.UniqueConstraint(Lower('username'), name='auth_username_ci_unique'),
            models.UniqueConstraint(Lower('email'), name='auth_email_ci_unique'),
        ]

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = self.Role.ADMIN
        if self._state.adding:
            self.email = self.email.strip().lower()
            return super().save(*args, **kwargs)

        # The stock changepassword command saves a previously loaded User.
        if not args and self._password is not None and kwargs.get('update_fields') is None:
            kwargs['update_fields'] = ['password', 'updated_at']
        fields = kwargs.get('update_fields', args[3] if len(args) > 3 else None)
        watched = {'email', 'password', 'role', 'is_active', 'is_staff', 'is_superuser'}
        if fields is not None and watched.isdisjoint(fields):
            return super().save(*args, **kwargs)

        from .session_tokens import revoke_refresh_tokens
        from .tracking_access import advance_location_access

        using = kwargs.get('using', args[2] if len(args) > 2 else None)
        using = using or router.db_for_write(type(self), instance=self)
        with transaction.atomic(using=using):
            previous = type(self).objects.using(using).select_for_update(no_key=True).filter(
                pk=self.pk,
            ).values('auth_revision', *watched).first()
            written = watched - self.get_deferred_fields() if fields is None else watched.intersection(fields)
            if 'email' in written:
                self.email = self.email.strip().lower()
            changes = {
                field for field in written
                if previous and previous[field] != getattr(self, field)
            }
            # AbstractBaseUser's automatic hasher upgrade clears _password before saving.
            if ('password' in changes and self._password is None
                    and is_password_usable(self.password) and hasattr(self, '_password_at_check')):
                changes.remove('password')
                if previous and getattr(self, '_password_at_check', previous['password']) != previous['password']:
                    return
            if previous:
                self.auth_revision = previous['auth_revision'] + bool(changes)
            if changes and fields is not None:
                if len(args) > 3:
                    args = (*args[:3], {*fields, 'auth_revision'}, *args[4:])
                else:
                    kwargs['update_fields'] = {*fields, 'auth_revision'}
            result = super().save(*args, **kwargs)
            if changes & {'role', 'is_active'}:
                advance_location_access(self.pk, using=using)
            if changes:
                PasswordResetChallenge.objects.using(using).filter(user_id=self.pk, active=True).update(
                    active=False, dispatch_state=PasswordResetChallenge.DispatchState.CANCELLED,
                )
                revoke_refresh_tokens(self.pk, using=using)
            return result

    def check_password(self, raw_password):
        self._password_at_check = self.password
        try:
            return super().check_password(raw_password)
        finally:
            del self._password_at_check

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
    """Operational profile with legacy coordinate columns retained for historical data."""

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


class LocationAccessRevision(models.Model):
    """Generation of account eligibility used by assignment-scoped rider tracking."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, primary_key=True)
    generation = models.PositiveBigIntegerField(default=1, editable=False)
    changed_at = models.DateTimeField(editable=False)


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


class AuthRateBucket(models.Model):
    """A keyed fixed-window counter for an authentication source or login identity."""

    scope = models.CharField(max_length=24)
    key = models.CharField(max_length=64)
    window_start = models.DateTimeField()
    touched_at = models.DateTimeField(db_index=True)
    count = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['scope', 'key'], name='auth_rate_scope_key_unique'),
        ]


class RecoveryIdentity(models.Model):
    """Keyed per-identifier state exists for real and decoy recovery requests."""

    key = models.CharField(max_length=64, unique=True)
    touched_at = models.DateTimeField(db_index=True)
    issue_window_start = models.DateTimeField(null=True)
    issue_count = models.PositiveSmallIntegerField(default=0)
    failure_times = models.JSONField(default=list)


class PasswordResetChallenge(models.Model):
    class DispatchState(models.TextChoices):
        DECOY = 'decoy', 'Decoy'
        PENDING = 'pending', 'Pending'
        SENDING = 'sending', 'Sending'
        RETRY_WAIT = 'retry_wait', 'Retry wait'
        SENT = 'sent', 'Sent'
        FAILED = 'failed', 'Failed'
        UNCERTAIN = 'uncertain', 'Uncertain'
        CANCELLED = 'cancelled', 'Cancelled'
        EXPIRED = 'expired', 'Expired'

    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    identity = models.ForeignKey(RecoveryIdentity, on_delete=models.CASCADE, related_name='challenges')
    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    purpose = models.CharField(max_length=24, default='password_reset', editable=False)
    revision = models.PositiveBigIntegerField(null=True)
    issued_at = models.DateTimeField()
    expires_at = models.DateTimeField(db_index=True)
    next_issue_at = models.DateTimeField()
    active = models.BooleanField(default=True)
    failures = models.PositiveSmallIntegerField(default=0)
    consumed_at = models.DateTimeField(null=True)
    verifier = models.CharField(max_length=64, blank=True, editable=False)
    dispatch_state = models.CharField(max_length=12, choices=DispatchState.choices)
    claim = models.UUIDField(null=True, editable=False)
    delivery_attempts = models.PositiveSmallIntegerField(default=0)
    retry_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['identity', 'purpose'], condition=models.Q(active=True), name='auth_reset_current_identity',
            ),
            models.CheckConstraint(
                condition=models.Q(failures__lte=5, delivery_attempts__lte=2), name='auth_reset_attempts_bounded',
            ),
        ]
        indexes = [
            models.Index(fields=['dispatch_state', 'issued_at'], name='auth_reset_dispatch_idx'),
        ]
