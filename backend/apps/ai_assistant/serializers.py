import base64
import binascii
from rest_framework import serializers

MAX_SCAN_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_CHAT_HISTORY_ITEMS = 20
MAX_CHAT_HISTORY_CONTENT_CHARS = 1000


class AIChatHistoryItemSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=[('user', 'user'), ('assistant', 'assistant')])
    content = serializers.CharField(allow_blank=False, trim_whitespace=True)

    def validate_content(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError('History content cannot be empty.')
        return cleaned[:MAX_CHAT_HISTORY_CONTENT_CHARS]


class AIChatInputSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=1000)
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')
    festival_slug = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    budget = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        required=False,
        allow_null=True,
        min_value=1,
        default=None,
    )
    language = serializers.ChoiceField(
        choices=[('en', 'English'), ('ne', 'Nepali')],
        required=False,
        default='en',
    )
    history = serializers.ListField(
        child=AIChatHistoryItemSerializer(),
        max_length=MAX_CHAT_HISTORY_ITEMS,
        required=False,
        default=list,
    )

    def validate_message(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Message cannot be empty.')
        return cleaned


AIChatRequestSerializer = AIChatInputSerializer


class AISellerHelperInputSerializer(serializers.Serializer):
    name_en = serializers.CharField(max_length=200)
    notes = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')

    def validate_name_en(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('English product name is required.')
        return cleaned


class AIScanListInputSerializer(serializers.Serializer):
    image_base64 = serializers.CharField()
    mime_type = serializers.ChoiceField(
        choices=[('image/jpeg', 'JPEG'), ('image/png', 'PNG')],
        required=False,
        default='image/jpeg',
    )
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')

    def validate_image_base64(self, value):
        raw = (value or '').strip()
        if raw.startswith('data:') and ';base64,' in raw:
            raw = raw.split(';base64,', 1)[1].strip()
        if not raw:
            raise serializers.ValidationError('Image base64 payload cannot be empty.')

        # Quick upper-bound check before decoding huge payloads
        if len(raw) > (MAX_SCAN_IMAGE_BYTES * 2):
            raise serializers.ValidationError('Image size must not exceed 5 MB.')

        try:
            decoded = base64.b64decode(raw, validate=True)
        except (binascii.Error, ValueError):
            raise serializers.ValidationError('Invalid base64 image data.')

        if not decoded:
            raise serializers.ValidationError('Image payload cannot be empty.')
        if len(decoded) > MAX_SCAN_IMAGE_BYTES:
            raise serializers.ValidationError('Image size must not exceed 5 MB.')

        return raw


class AICelebrationPackagesInputSerializer(serializers.Serializer):
    festival_id = serializers.IntegerField(required=False, allow_null=True, min_value=1, default=None)
    festival_slug = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    life_ritual_id = serializers.IntegerField(required=False, allow_null=True, min_value=1, default=None)
    life_ritual_slug = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    guest_count = serializers.IntegerField(required=False, min_value=1, max_value=500, default=8)
    space_size = serializers.ChoiceField(
        choices=[
            ('puja_room', 'Puja Room'),
            ('full_home', 'Full Home'),
            ('courtyard', 'Courtyard / Event'),
        ],
        required=False,
        default='full_home',
    )
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')
    budget_npr = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        required=False,
        allow_null=True,
        min_value=1,
        default=None,
    )
    language = serializers.ChoiceField(
        choices=[('en', 'English'), ('ne', 'Nepali')],
        required=False,
        default='en',
    )
