import base64
import binascii
from rest_framework import serializers

MAX_SCAN_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB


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

    def validate_message(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Message cannot be empty.')
        return cleaned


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
