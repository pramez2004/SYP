from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from apps.marketplace.catalog_deletion import OrderedCatalogDeletionAdmin

from .models import DeliveryPartnerProfile, User


@admin.register(User)
class UserAdmin(OrderedCatalogDeletionAdmin, BaseUserAdmin):
    """Custom admin for the User model."""

    list_display = ('username', 'email', 'role', 'phone_number', 'city', 'is_active')
    list_filter = ('role', 'is_active', 'city', 'preferred_language')
    search_fields = ('username', 'email', 'first_name', 'last_name', 'phone_number')

    fieldsets = BaseUserAdmin.fieldsets + (
        ('Chaad Baad Info', {
            'fields': ('role', 'phone_number', 'avatar', 'preferred_language', 'city', 'address'),
        }),
    )

    add_fieldsets = BaseUserAdmin.add_fieldsets + (
        ('Chaad Baad Info', {
            'fields': ('role', 'phone_number', 'city'),
        }),
    )


@admin.register(DeliveryPartnerProfile)
class DeliveryPartnerProfileAdmin(admin.ModelAdmin):
    """Admin interface for delivery partner fleet profiles."""

    list_display = (
        'user', 'city', 'phone', 'vehicle_type',
        'vehicle_number', 'is_available', 'last_location_updated_at',
    )
    list_filter = ('city', 'vehicle_type', 'is_available')
    search_fields = ('user__username', 'user__first_name', 'phone', 'vehicle_number')
    readonly_fields = ('created_at', 'updated_at')
