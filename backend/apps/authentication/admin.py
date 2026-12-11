from django.contrib import admin
from django.contrib.admin.utils import unquote
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.forms import AdminPasswordChangeForm
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from apps.marketplace.catalog_deletion import OrderedCatalogDeletionAdmin

from .models import DeliveryPartnerProfile, User
from .session_tokens import lock_accounts

# A signed refresh token in the framework tables is an internal credential.
for token_model in (BlacklistedToken, OutstandingToken):
    if admin.site.is_registered(token_model):
        admin.site.unregister(token_model)


class AccountPasswordChangeForm(AdminPasswordChangeForm):
    def save(self, commit=True):
        user = super().save(commit=False)
        if commit:
            user.save(update_fields=['password', 'updated_at'])
        return user


@admin.register(User)
class UserAdmin(OrderedCatalogDeletionAdmin, BaseUserAdmin):
    """Custom admin for the User model."""

    list_display = ('username', 'email', 'role', 'phone_number', 'city', 'is_active')
    list_filter = ('role', 'is_active', 'city', 'preferred_language')
    search_fields = ('username', 'email', 'first_name', 'last_name', 'phone_number')
    change_password_form = AccountPasswordChangeForm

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

    def _locked_actor(self, request, object_id):
        ids = [request.user.pk]
        if object_id is not None:
            try:
                ids.append(self.model._meta.pk.to_python(unquote(object_id)))
            except (ValidationError, ValueError):
                # Let the admin view handle an invalid ID after revalidating the actor.
                pass
        actor = lock_accounts(ids).get(request.user.pk)
        if actor is None or not actor.is_active or not actor.is_staff:
            raise PermissionDenied
        request.user = actor

    def changeform_view(self, request, object_id=None, form_url='', extra_context=None):
        if request.method != 'POST':
            return super().changeform_view(request, object_id, form_url, extra_context)
        with transaction.atomic():
            self._locked_actor(request, object_id)
            return super().changeform_view(request, object_id, form_url, extra_context)

    def user_change_password(self, request, id, form_url=''):
        if request.method != 'POST':
            return super().user_change_password(request, id, form_url)
        with transaction.atomic():
            self._locked_actor(request, id)
            return super().user_change_password(request, id, form_url)

    def save_model(self, request, obj, form, change):
        if not change:
            return super().save_model(request, obj, form, change)
        concrete_fields = {field.name for field in obj._meta.concrete_fields}
        changed = concrete_fields.intersection(form.changed_data)
        if 'is_superuser' in changed and obj.is_superuser:
            changed.add('role')
        if changed:
            obj.save(update_fields=changed | {'updated_at'})


@admin.register(DeliveryPartnerProfile)
class DeliveryPartnerProfileAdmin(admin.ModelAdmin):
    """Admin interface for delivery partner fleet profiles."""

    list_display = (
        'user', 'city', 'phone', 'vehicle_type',
        'vehicle_number', 'is_available',
    )
    list_filter = ('city', 'vehicle_type', 'is_available')
    search_fields = ('user__username', 'user__first_name', 'phone', 'vehicle_number')
    readonly_fields = ('created_at', 'updated_at')
    exclude = ('current_lat', 'current_lng', 'last_location_updated_at')

    def lookup_allowed(self, lookup, value, request=None):
        if lookup.partition('__')[0] in self.exclude:
            return False
        return super().lookup_allowed(lookup, value, request)
