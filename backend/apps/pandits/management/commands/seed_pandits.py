from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.festivals.models import LifeRitual
from apps.pandits.models import PanditProfile

User = get_user_model()

SEED_PANDITS = [
    {
        'username': 'pandit_damak',
        'email': 'pandit_damak@chaadbaad.local',
        'first_name': 'Hari Prasad',
        'last_name': 'Acharya',
        'display_name': 'Pt. Hari Prasad Acharya',
        'display_name_ne': 'पं. हरिप्रसाद आचार्य',
        'tradition': 'hinduism',
        'city': 'Damak',
        'address': 'Ganesh Mandir Marg, Damak-6, Jhapa',
        'service_areas': ['Damak', 'Urlabari', 'Gauradaha', 'Birtamod'],
        'latitude': Decimal('26.658600'),
        'longitude': Decimal('87.700000'),
        'phone': '9842610101',
        'years_experience': 18,
        'qualification': 'Shastri (Vedic Karmakanda)',
        'languages': ['Nepali', 'Sanskrit', 'Hindi'],
        'bio_en': (
            'Experienced Vedic Karmakanda priest in Damak guiding auspicious Sait timing, '
            'Nwaran, Pasni, Bratabandha, Vivah, and Griha Pravesh rituals.'
        ),
        'bio_ne': (
            'दमकमा १८ वर्षदेखि न्वारन, पास्नी, व्रतबन्ध, विवाह र गृहप्रवेश लगायत '
            'वैदिक कर्मकाण्ड र शुभ साइत परामर्श सेवा प्रदान गर्दै आउनुभएका शास्त्री पुरोहित।'
        ),
        'specialty_slugs': [
            'nwaran',
            'pasni',
            'bratabandha',
            'satyanarayan-puja',
            'vivah',
            'griha-pravesh',
        ],
        'consultation_fee': Decimal('300.00'),
        'ceremony_base_fee': Decimal('2500.00'),
        'average_rating': Decimal('4.90'),
        'total_reviews': 14,
    },
    {
        'username': 'pandit_itahari',
        'email': 'pandit_itahari@chaadbaad.local',
        'first_name': 'Keshav Raj',
        'last_name': 'Ghimire',
        'display_name': 'Pt. Keshav Raj Ghimire',
        'display_name_ne': 'पं. केशवराज घिमिरे',
        'tradition': 'hinduism',
        'city': 'Itahari',
        'address': 'Sangeet Chowk, Itahari-6, Sunsari',
        'service_areas': ['Itahari', 'Dharan', 'Inaruwa', 'Biratnagar'],
        'latitude': Decimal('26.664600'),
        'longitude': Decimal('87.271800'),
        'phone': '9842610202',
        'years_experience': 14,
        'qualification': 'Acharya (Vedic Karmakanda & Jyotish)',
        'languages': ['Nepali', 'Sanskrit', 'Maithili'],
        'bio_en': (
            'Jyotish Acharya and Karmakanda scholar specializing in Griha Pravesh Vastu, '
            'Graha Shanti, Havan-Yagya, Pitri Shraddha, and Vehicle Puja across Sunsari.'
        ),
        'bio_ne': (
            'सुनसरी क्षेत्रमा गृहप्रवेश वास्तु, ग्रह शान्ति, हवन-यज्ञ, श्राद्ध र '
            'सवारी पूजाका अनुभवी ज्योतिष आचार्य पुरोहित।'
        ),
        'specialty_slugs': [
            'griha-pravesh',
            'graha-shanti',
            'havan-yagya',
            'shraddha',
            'vehicle-puja',
        ],
        'consultation_fee': Decimal('350.00'),
        'ceremony_base_fee': Decimal('2800.00'),
        'average_rating': Decimal('4.85'),
        'total_reviews': 11,
    },
    {
        'username': 'pandit_birtamod',
        'email': 'pandit_birtamod@chaadbaad.local',
        'first_name': 'Narayan',
        'last_name': 'Pokhrel',
        'display_name': 'Pt. Narayan Pokhrel',
        'display_name_ne': 'पं. नारायण पोखरेल',
        'tradition': 'hinduism',
        'city': 'Birtamod',
        'address': 'Mukti Chowk, Birtamod-4, Jhapa',
        'service_areas': ['Birtamod', 'Damak', 'Bhadrapur', 'Kakarbhitta'],
        'latitude': Decimal('26.643500'),
        'longitude': Decimal('87.989600'),
        'phone': '9842610303',
        'years_experience': 12,
        'qualification': 'Vedic Karmakanda',
        'languages': ['Nepali', 'Sanskrit'],
        'bio_en': (
            'Dedicated local priest in Birtamod performing Satyanarayan Katha, Nwaran, '
            'Vivah, and daily household puja with clear bilingual guidance.'
        ),
        'bio_ne': (
            'बिर्तामोडमा सत्यनारायण पूजा, न्वारन, विवाह र दैनिक घरपूजा विधि सरल रूपमा '
            'सम्पन्न गराउने अनुभवी वैदिक पुरोहित।'
        ),
        'specialty_slugs': [
            'nwaran',
            'satyanarayan-puja',
            'daily-puja-sagun',
            'vivah',
        ],
        'consultation_fee': Decimal('250.00'),
        'ceremony_base_fee': Decimal('2200.00'),
        'average_rating': Decimal('4.75'),
        'total_reviews': 9,
    },
    {
        'username': 'lama_damak',
        'email': 'lama_damak@chaadbaad.local',
        'first_name': 'Tenzing',
        'last_name': 'Sherpa',
        'display_name': 'Lama Tenzing Sherpa',
        'display_name_ne': 'लामा तेन्जिङ शेर्पा',
        'tradition': 'buddhism',
        'city': 'Damak',
        'address': 'Beldaangi Monastery Lane, Damak-3, Jhapa',
        'service_areas': ['Damak', 'Birtamod', 'Itahari', 'Ilam'],
        'latitude': Decimal('26.661200'),
        'longitude': Decimal('87.694500'),
        'phone': '9842610404',
        'years_experience': 15,
        'qualification': 'Monastery Geshe',
        'languages': ['Nepali', 'Tibetan', 'Sherpa'],
        'bio_en': (
            'Monastery-trained Buddhist Lama conducting Sang Puja, house blessing, '
            'child naming prayers, Graha Shanti, and Lhosar auspicious ceremonies.'
        ),
        'bio_ne': (
            'साङ पूजा, गृह शान्ति, बाल नामकरण प्रार्थना र ल्होसारका शुभ अनुष्ठान '
            'सञ्चालन गर्ने अनुभवी बौद्ध लामा।'
        ),
        'specialty_slugs': [
            'nwaran',
            'griha-pravesh',
            'graha-shanti',
            'daily-puja-sagun',
        ],
        'consultation_fee': Decimal('300.00'),
        'ceremony_base_fee': Decimal('2600.00'),
        'average_rating': Decimal('4.90'),
        'total_reviews': 10,
    },
    {
        'username': 'phedangma_itahari',
        'email': 'phedangma_itahari@chaadbaad.local',
        'first_name': 'Birkha',
        'last_name': 'Limbu',
        'display_name': 'Nakchhong Birkha Limbu',
        'display_name_ne': 'नाक्छोङ बिर्ख लिम्बू',
        'tradition': 'kirat',
        'city': 'Itahari',
        'address': 'Kirat Manghim Road, Itahari-9, Sunsari',
        'service_areas': ['Itahari', 'Dharan', 'Damak', 'Birtamod'],
        'latitude': Decimal('26.669100'),
        'longitude': Decimal('87.280400'),
        'phone': '9842610505',
        'years_experience': 20,
        'qualification': 'Traditional Mundhum Priest',
        'languages': ['Nepali', 'Limbu', 'Kirat'],
        'bio_en': (
            'Respected Kirat Mundhum priest leading Yangdang Phongma (naming), '
            'Pasni, Mekhim marriage rituals, and ancestral household blessings.'
        ),
        'bio_ne': (
            'याङदाङ फोङमा (न्वारन), पास्नी, मेखिम विवाह र मुन्धुम परम्परागत घरपूजा '
            'सम्पन्न गर्ने २० वर्ष अनुभवी किरात पुरोहित।'
        ),
        'specialty_slugs': [
            'nwaran',
            'pasni',
            'vivah',
            'griha-pravesh',
        ],
        'consultation_fee': Decimal('300.00'),
        'ceremony_base_fee': Decimal('2400.00'),
        'average_rating': Decimal('4.85'),
        'total_reviews': 8,
    },
]


class Command(BaseCommand):
    help = 'Seed 5 verified Koshi Province Pandits / Priests idempotently.'

    def handle(self, *args, **options):
        created_count = 0
        updated_count = 0
        rituals_by_slug = {r.slug: r for r in LifeRitual.objects.all()}

        for spec in SEED_PANDITS:
            with transaction.atomic():
                user, created = User.objects.update_or_create(
                    username=spec['username'],
                    defaults={
                        'email': spec['email'],
                        'first_name': spec['first_name'],
                        'last_name': spec['last_name'],
                        'role': User.Role.PANDIT,
                        'city': spec['city'],
                        'phone_number': spec['phone'],
                        'address': spec['address'],
                        'preferred_language': 'ne',
                        'is_active': True,
                    },
                )
                if created or not user.has_usable_password():
                    user.set_password('PanditPass123!')
                    user.save(update_fields=['password'])

                profile_defaults = {
                    'display_name': spec['display_name'],
                    'display_name_ne': spec['display_name_ne'],
                    'tradition': spec['tradition'],
                    'city': spec['city'],
                    'address': spec['address'],
                    'service_areas': spec['service_areas'],
                    'latitude': spec['latitude'],
                    'longitude': spec['longitude'],
                    'phone': spec['phone'],
                    'years_experience': spec['years_experience'],
                    'qualification': spec['qualification'],
                    'languages': spec['languages'],
                    'bio_en': spec['bio_en'],
                    'bio_ne': spec['bio_ne'],
                    'consultation_fee': spec['consultation_fee'],
                    'ceremony_base_fee': spec['ceremony_base_fee'],
                    'is_verified': True,
                    'is_available': True,
                }

                profile, profile_created = PanditProfile.objects.update_or_create(
                    user=user,
                    defaults=profile_defaults,
                )

                # Seed initial rating metrics only if no customer reviews exist yet
                if profile.reviews.count() == 0:
                    PanditProfile.objects.filter(pk=profile.pk).update(
                        average_rating=spec['average_rating'],
                        total_reviews=spec['total_reviews'],
                    )

                specialties = [
                    rituals_by_slug[slug]
                    for slug in spec['specialty_slugs']
                    if slug in rituals_by_slug
                ]
                profile.specialties.set(specialties)

            if profile_created:
                created_count += 1
                self.stdout.write(
                    f"  Created Pandit: {spec['display_name']} ({spec['city']})"
                )
            else:
                updated_count += 1
                self.stdout.write(
                    f"  Updated Pandit: {spec['display_name']} ({spec['city']})"
                )

        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded Koshi Province Pandits (created={created_count}, updated={updated_count}).'
            )
        )
