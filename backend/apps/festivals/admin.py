from django.contrib import admin
from .models import (
    Festival,
    LifeRitual,
    LifeRitualItem,
    LifeRitualStep,
    PujaItem,
    RitualStep,
    TrackedCelebration,
)


class RitualStepInline(admin.TabularInline):
    model = RitualStep
    extra = 1
    ordering = ['order']


class PujaItemInline(admin.TabularInline):
    model = PujaItem
    extra = 1


@admin.register(Festival)
class FestivalAdmin(admin.ModelAdmin):
    list_display = ('name_en', 'name_ne', 'tradition', 'date_start', 'date_end', 'is_national_holiday', 'is_featured')
    list_filter = ('tradition', 'is_national_holiday', 'is_featured', 'date_start')
    search_fields = ('name_en', 'name_ne')
    prepopulated_fields = {'slug': ('name_en',)}
    inlines = [RitualStepInline, PujaItemInline]


class LifeRitualStepInline(admin.TabularInline):
    model = LifeRitualStep
    extra = 1
    ordering = ['order']


class LifeRitualItemInline(admin.TabularInline):
    model = LifeRitualItem
    extra = 1


@admin.register(LifeRitual)
class LifeRitualAdmin(admin.ModelAdmin):
    list_display = ('name_en', 'name_ne', 'category', 'tradition', 'needs_pandit', 'is_featured')
    list_filter = ('category', 'tradition', 'needs_pandit', 'is_featured')
    search_fields = ('name_en', 'name_ne', 'timing_note_en', 'timing_note_ne')
    prepopulated_fields = {'slug': ('name_en',)}
    inlines = [LifeRitualStepInline, LifeRitualItemInline]


@admin.register(TrackedCelebration)
class TrackedCelebrationAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'title_en',
        'target_date_ad',
        'guest_count',
        'space_size',
        'tier',
        'is_package_ordered',
    )
    list_filter = ('space_size', 'tier', 'is_package_ordered', 'target_date_ad')
    search_fields = (
        'user__username',
        'user__email',
        'custom_title',
        'festival__name_en',
        'life_ritual__name_en',
        'city',
    )
    raw_id_fields = ('user', 'festival', 'life_ritual')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
