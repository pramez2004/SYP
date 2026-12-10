from django.utils import timezone

from .models import LocationAccessRevision


def advance_location_access(user_id, *, using):
    """Invalidate all issued contexts for a role or activation change under the User lock."""
    revisions = LocationAccessRevision.objects.using(using)
    revision, created = revisions.get_or_create(
        user_id=user_id, defaults={'changed_at': timezone.now()},
    )
    if not created:
        revision.generation += 1
        revision.changed_at = max(timezone.now(), revision.changed_at)
        revision.save(update_fields=['generation', 'changed_at'], using=using)
