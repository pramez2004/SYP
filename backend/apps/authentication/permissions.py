from rest_framework.permissions import BasePermission


class IsSeller(BasePermission):
    """Allow access only to users with the 'seller' role."""

    message = 'Only sellers can perform this action.'

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.role == 'seller'
        )


class IsCustomer(BasePermission):
    """Allow access only to users with the 'customer' role."""

    message = 'Only customers can perform this action.'

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.role == 'customer'
        )


class IsAdminUser(BasePermission):
    """Allow access only to users with the 'admin' role."""

    message = 'Only admins can perform this action.'

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.role == 'admin'
        )


class IsDeliveryPartner(BasePermission):
    """Allow access only to users with the 'delivery' role."""

    message = 'Only delivery partners can perform this action.'

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.role == 'delivery'
        )


class IsPandit(BasePermission):
    """Allow access only to users with the 'pandit' role."""

    message = 'Only Pandits / religious priests can perform this action.'

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.role == 'pandit'
        )


class IsVerifiedShopSeller(BasePermission):
    """Allow access only to sellers with an active, verified shop."""

    message = 'Only sellers with an active, verified shop can perform this action.'

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated and request.user.role == 'seller'):
            return False
        from apps.marketplace.models import Shop
        return Shop.objects.filter(owner=request.user, is_verified=True, is_active=True).exists()


class IsShopOwner(BasePermission):
    """
    Object-level permission: allow only if the requesting user
    owns the shop that the object belongs to.
    Works on objects with a direct `owner` attribute (Shop) or `shop.owner` (Product).
    """

    message = 'You can only manage your own shop resources.'

    def has_object_permission(self, request, view, obj):
        if hasattr(obj, 'owner'):
            return obj.owner == request.user
        if hasattr(obj, 'shop'):
            return obj.shop.owner == request.user
        return False


# Role -> what that role can do in the authentication module.
# Returned by GET /api/auth/permissions/ so a client can show/hide features.
ROLE_PERMISSIONS = {
    'customer': ['profile.view', 'profile.update', 'password.change'],
    'seller': ['profile.view', 'profile.update', 'password.change'],
    'delivery': [
        'profile.view', 'profile.update', 'password.change',
        'deliveries.view', 'deliveries.update',
    ],
    'pandit': [
        'profile.view', 'profile.update', 'password.change',
        'pandit.profile.manage', 'pandit.bookings.manage',
    ],
    'admin': [
        'profile.view', 'profile.update', 'password.change',
        'users.list', 'users.view', 'users.change_role', 'users.deactivate',
    ],
}
