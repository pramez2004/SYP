import base64
import binascii
import io
from PIL import Image, ImageOps, UnidentifiedImageError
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


_ALLOWED_SCAN_FORMATS = {
    'JPEG': 'image/jpeg',
    'PNG': 'image/png',
    'WEBP': 'image/webp',
}


def _validate_and_strip_image_metadata(raw_bytes):
    """
    Validate real image bytes via Pillow (JPEG/PNG/WEBP only) and re-encode into
    a fresh in-memory buffer with all EXIF/GPS/embedded metadata stripped.
    """
    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            fmt = (probe.format or '').upper()
            probe.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise serializers.ValidationError('Uploaded file is not a valid image.') from exc

    if fmt not in _ALLOWED_SCAN_FORMATS:
        raise serializers.ValidationError(
            'Unsupported image format. Only JPEG, PNG, and WEBP are allowed.'
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            transposed = ImageOps.exif_transpose(img)
            if fmt == 'JPEG' and transposed.mode not in ('RGB', 'L'):
                clean_src = transposed.convert('RGB')
            elif fmt in ('PNG', 'WEBP') and transposed.mode not in ('RGB', 'RGBA', 'L', 'LA'):
                clean_src = transposed.convert('RGBA')
            else:
                clean_src = transposed

            # Rebuild clean image pixel-only (no EXIF, GPS, or ancillary info chunks)
            clean_img = Image.new(clean_src.mode, clean_src.size)
            clean_img.putdata(list(clean_src.getdata()))

            out_buffer = io.BytesIO()
            save_kwargs = {'format': fmt}
            if fmt == 'JPEG':
                save_kwargs['quality'] = 90
            clean_img.save(out_buffer, **save_kwargs)
            sanitized_bytes = out_buffer.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise serializers.ValidationError('Unable to process uploaded image.') from exc

    if len(sanitized_bytes) > MAX_SCAN_IMAGE_BYTES:
        raise serializers.ValidationError('Image size must not exceed 5 MB.')

    return base64.b64encode(sanitized_bytes).decode('ascii'), _ALLOWED_SCAN_FORMATS[fmt]


class AIScanListInputSerializer(serializers.Serializer):
    image_base64 = serializers.CharField()
    mime_type = serializers.ChoiceField(
        choices=[
            ('image/jpeg', 'JPEG'),
            ('image/png', 'PNG'),
            ('image/webp', 'WEBP'),
        ],
        required=False,
        default='image/jpeg',
    )
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')

    def validate(self, attrs):
        raw = (attrs.get('image_base64') or '').strip()
        if raw.startswith('data:') and ';base64,' in raw:
            raw = raw.split(';base64,', 1)[1].strip()
        if not raw:
            raise serializers.ValidationError({'image_base64': 'Image base64 payload cannot be empty.'})

        # Quick upper-bound check before decoding huge payloads
        if len(raw) > (MAX_SCAN_IMAGE_BYTES * 2):
            raise serializers.ValidationError({'image_base64': 'Image size must not exceed 5 MB.'})

        try:
            decoded = base64.b64decode(raw, validate=True)
        except (binascii.Error, ValueError):
            raise serializers.ValidationError({'image_base64': 'Invalid base64 image data.'})

        if not decoded:
            raise serializers.ValidationError({'image_base64': 'Image payload cannot be empty.'})
        if len(decoded) > MAX_SCAN_IMAGE_BYTES:
            raise serializers.ValidationError({'image_base64': 'Image size must not exceed 5 MB.'})

        try:
            sanitized_b64, normalized_mime = _validate_and_strip_image_metadata(decoded)
        except serializers.ValidationError as exc:
            raise serializers.ValidationError({'image_base64': exc.detail}) from exc

        attrs['image_base64'] = sanitized_b64
        attrs['mime_type'] = normalized_mime
        return attrs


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
