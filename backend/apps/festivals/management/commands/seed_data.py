"""
Management command to seed the database with Nepali festival data
(festivals, ritual steps, and puja checklist items) for Sprint 2.
"""

from datetime import date
from django.core.management.base import BaseCommand
from apps.festivals.models import Festival, PujaItem, RitualStep


# =============================================================================
# FESTIVAL SEED DATES (2083/2084 BS)
# =============================================================================
# TODO: verify every date against the official Nepali patro
#
# Missing / unconfirmed festivals intentionally omitted until verified:
# - Buddha Jayanti (2027 AD date not known; 1 May 2026 / Baisakh 18 was 2083 BS)
# - Maghe Sankranti (Magh 1, 2083 BS; AD date not confirmed)
FESTIVAL_SEED_DATES = {
    # Dashain 2026: Ghatasthapana 11 Oct (Ashwin 25); Phulpati 17 Oct;
    # Maha Ashtami 18 Oct; Maha Navami 20 Oct; Vijaya Dashami expected 21 Oct (confirm);
    # ends about 25 Oct (confirm).
    'dashain': {
        'date_start': date(2026, 10, 11),
        'date_end': date(2026, 10, 25),
        'bs_year': 2083,
        'bs_month': 6,
        'bs_day': 25,
        'bs_end_year': 2083,
        'bs_end_month': 7,
        'bs_end_day': 8,
    },
    # Tihar 2026: 7-11 Nov (single source, confirm).
    'tihar': {
        'date_start': date(2026, 11, 7),
        'date_end': date(2026, 11, 11),
        'bs_year': 2083,
        'bs_month': 7,
        'bs_day': 21,
        'bs_end_year': 2083,
        'bs_end_month': 7,
        'bs_end_day': 25,
    },
    # Chhath 2026: 15 Nov (Kartik 29).
    'chhath': {
        'date_start': date(2026, 11, 15),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 7,
        'bs_day': 29,
    },
    # Janai Purnima / Raksha Bandhan: 28 Aug 2026 (Bhadra 12).
    'janai-purnima': {
        'date_start': date(2026, 8, 28),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 5,
        'bs_day': 12,
    },
    # Teej (Haritalika): 14 Sep 2026 (Bhadra 29).
    'teej': {
        'date_start': date(2026, 9, 14),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 5,
        'bs_day': 29,
    },
    # Maha Shivaratri: 6 Mar 2027 (Falgun 22).
    'maha-shivaratri': {
        'date_start': date(2027, 3, 6),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 11,
        'bs_day': 22,
    },
    # Holi / Fagu Purnima: 21 Mar 2027 (hills, Chaitra 7), 22 Mar 2027 (Terai, Chaitra 8).
    'holi': {
        'date_start': date(2027, 3, 21),
        'date_end': date(2027, 3, 22),
        'bs_year': 2083,
        'bs_month': 12,
        'bs_day': 7,
        'bs_end_year': 2083,
        'bs_end_month': 12,
        'bs_end_day': 8,
    },
    # Bisket Jatra: starts Baisakh 1, 2084 = 14 Apr 2027.
    'bisket-jatra': {
        'date_start': date(2027, 4, 14),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 1,
        'bs_day': 1,
    },
}


class Command(BaseCommand):
    help = 'Seed database with Nepali festivals, ritual steps, and puja checklist items'

    def handle(self, *args, **options):
        self.stdout.write('Seeding Chaad Baad festival data...\n')
        self._seed_festivals()
        self.stdout.write(self.style.SUCCESS('\nFestival data seeded successfully!'))

    def _seed_festivals(self):
        festivals_content = [
            {
                'name_en': 'Dashain',
                'name_ne': 'दशैँ',
                'slug': 'dashain',
                'description_en': (
                    'Dashain is the longest and the most auspicious festival in the '
                    'Nepali annual calendar. It celebrates the victory of the goddess '
                    'Durga over the demon Mahishasura.'
                ),
                'description_ne': (
                    'दशैँ नेपालीहरूको सबैभन्दा ठूलो र महत्त्वपूर्ण चाड हो। यो चाडले '
                    'दुर्गा देवीले महिषासुर राक्षसलाई मारेको विजयको उत्सव मनाउँछ।'
                ),
                'significance_en': (
                    'Symbolizes the triumph of good over evil. Families reunite, '
                    'fly kites, and receive tika and jamara from elders.'
                ),
                'significance_ne': (
                    'असत्यमाथि सत्यको विजयको प्रतीक। परिवार भेला हुन्छ, चंगा उडाउँछ, '
                    'र ठूलाबडाबाट टीका र जमरा लिन्छ।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
            },
            {
                'name_en': 'Tihar (Deepawali)',
                'name_ne': 'तिहार (दीपावली)',
                'slug': 'tihar',
                'description_en': (
                    'Tihar, the festival of lights, is a five-day celebration honouring '
                    'crows, dogs, cows, oxen, and the bond between brothers and sisters.'
                ),
                'description_ne': (
                    'तिहार बत्तीको पर्व हो, पाँच दिनसम्म काग, कुकुर, गाई, गोरु र '
                    'दाजुभाइ-दिदीबहिनी बीचको सम्बन्धको उत्सव।'
                ),
                'significance_en': (
                    'Houses are lit with oil lamps and candles. Lakshmi Puja on '
                    'the third day invokes prosperity.'
                ),
                'significance_ne': (
                    'घरहरूमा दियो र मैनबत्ती बाल्छ। तेस्रो दिन लक्ष्मी पूजाले '
                    'समृद्धिको आह्वान गर्छ।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
            },
            {
                'name_en': 'Chhath Puja',
                'name_ne': 'छठ पूजा',
                'slug': 'chhath',
                'description_en': (
                    'Chhath Puja is dedicated to the Sun God (Surya) and Chhathi Maiya. '
                    'Devotees fast and offer prayers at rivers and ponds during sunrise and sunset.'
                ),
                'description_ne': (
                    'छठ पूजा सूर्य भगवान र छठी मैयालाई समर्पित छ। भक्तजनहरू व्रत बस्छन् '
                    'र नदी तथा पोखरीमा सूर्योदय र सूर्यास्तमा पूजा गर्छन्।'
                ),
                'significance_en': (
                    'Praying for the well-being and prosperity of family members. '
                    'The festival is widely celebrated in the Terai region.'
                ),
                'significance_ne': (
                    'परिवारको स्वास्थ्य र समृद्धिको कामना गरिन्छ। यो चाड तराई क्षेत्रमा '
                    'व्यापक रूपमा मनाइन्छ।'
                ),
                'is_national_holiday': True,
                'is_featured': False,
            },
            {
                'name_en': 'Maha Shivaratri',
                'name_ne': 'महाशिवरात्रि',
                'slug': 'maha-shivaratri',
                'description_en': (
                    'Maha Shivaratri is the great night of Lord Shiva. Devotees fast, '
                    'stay awake through the night, and visit Pashupatinath Temple.'
                ),
                'description_ne': (
                    'महाशिवरात्रि भगवान शिवको महान रात हो। भक्तजनहरू व्रत बस्छन्, '
                    'रातभर जागा रहन्छन्, र पशुपतिनाथ मन्दिर जान्छन्।'
                ),
                'significance_en': (
                    'Celebrates Lord Shiva. Devotees throng Pashupatinath from across '
                    'Nepal and India.'
                ),
                'significance_ne': (
                    'भगवान शिवको पूजा। पशुपतिनाथमा नेपाल र भारतबाट भक्तजनहरू आउँछन्।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
            },
            {
                'name_en': 'Holi',
                'name_ne': 'होली (फागु पूर्णिमा)',
                'slug': 'holi',
                'description_en': (
                    'Holi, the festival of colours, celebrates spring and the victory '
                    'of good over evil. People throw coloured powder and water at each other.'
                ),
                'description_ne': (
                    'होली रंगहरूको पर्व हो, वसन्तको स्वागत र असत्यमाथि सत्यको जित मनाउँछ। '
                    'मानिसहरू एकअर्कामा रंग र पानी हान्छन्।'
                ),
                'significance_en': (
                    'Celebrates the arrival of spring and the legend of Holika and Prahlad.'
                ),
                'significance_ne': (
                    'वसन्तको आगमन र होलिका-प्रह्लादको कथा मनाउँछ।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
            },
            {
                'name_en': 'Bisket Jatra',
                'name_ne': 'बिस्केट जात्रा',
                'slug': 'bisket-jatra',
                'description_en': (
                    'Bisket Jatra is celebrated in Bhaktapur during the Nepali New Year. '
                    'A chariot procession, tug-of-war, and the raising of a lingam pole '
                    'are the highlights.'
                ),
                'description_ne': (
                    'बिस्केट जात्रा नयाँ वर्षमा भक्तपुरमा मनाइन्छ। रथ यात्रा, रस्साकस्सी '
                    'र लिंगो ठड्याउने प्रमुख आकर्षण हो।'
                ),
                'significance_en': (
                    'Marks the Nepali New Year in Bhaktapur with ancient traditions.'
                ),
                'significance_ne': (
                    'भक्तपुरमा प्राचीन परम्परासहित नयाँ वर्ष मनाइन्छ।'
                ),
                'is_national_holiday': True,
                'is_featured': False,
            },
            {
                'name_en': 'Teej',
                'name_ne': 'तीज',
                'slug': 'teej',
                'description_en': (
                    'Teej is a festival for women who fast and pray for the long life '
                    'and happiness of their husbands. Women dress in red saris and sing Teej songs.'
                ),
                'description_ne': (
                    'तीज महिलाहरूको चाड हो जहाँ तिनीहरू पतिको लामो आयु र सुखको लागि '
                    'व्रत बस्छन्। महिलाहरू रातो साडी लगाएर तीजका गीत गाउँछन्।'
                ),
                'significance_en': (
                    'Celebrates marital happiness. Women gather at temples, dance, '
                    'and sing traditional songs.'
                ),
                'significance_ne': (
                    'वैवाहिक सुखको उत्सव। महिलाहरू मन्दिरमा भेला भएर नाच्छन् र गीत गाउँछन्।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
            },
            {
                'name_en': 'Janai Purnima (Raksha Bandhan)',
                'name_ne': 'जनै पूर्णिमा (रक्षा बन्धन)',
                'slug': 'janai-purnima',
                'description_en': (
                    'Janai Purnima is a sacred thread festival. Hindu men change their '
                    'sacred threads (janai), and everyone ties a protective thread (doro) '
                    'on their wrists.'
                ),
                'description_ne': (
                    'जनै पूर्णिमामा हिन्दू पुरुषहरू जनै फेर्छन्, र सबैले हातमा रक्षा '
                    'सूत्र (डोरो) बाँध्छन्।'
                ),
                'significance_en': (
                    'Renewal of sacred threads and protection rituals. Gosaikunda '
                    'attracts thousands of pilgrims.'
                ),
                'significance_ne': (
                    'जनै फेर्ने र रक्षा विधि। गोसाइँकुण्डमा हजारौं तीर्थयात्री जम्मा हुन्छन्।'
                ),
                'is_national_holiday': True,
                'is_featured': False,
            },
        ]

        for item in festivals_content:
            slug = item['slug']
            date_info = FESTIVAL_SEED_DATES[slug]
            festival_data = {**item, **date_info}

            festival, created = Festival.objects.update_or_create(
                slug=slug,
                defaults=festival_data,
            )
            action = 'Created' if created else 'Updated'
            self.stdout.write(f'  {action} festival: {festival.name_en}')

        # Add ritual steps for Dashain (idempotent)
        dashain = Festival.objects.get(slug='dashain')
        ritual_steps = [
            ('Ghatasthapana', 'घटस्थापना', 'Plant jamara seeds in a holy vessel. This marks the beginning of Dashain.', 'जमरा रोप्ने। दशैँको सुरुवात।'),
            ('Fulpati', 'फूलपाती', 'The seventh day. Holy flowers and plants from Gorkha arrive at Hanuman Dhoka.', 'सातौं दिन। गोरखाबाट पवित्र फूलपाती ल्याइन्छ।'),
            ('Maha Astami', 'महा अष्टमी', 'The great eighth day. Animal sacrifices and goddess worship.', 'महान आठौं दिन। बलि र देवी पूजा।'),
            ('Maha Navami', 'महा नवमी', 'The ninth day. Worship of tools, vehicles, and instruments of livelihood.', 'नवौं दिन। औजार, सवारी र जीविकाका साधनको पूजा।'),
            ('Vijaya Dashami', 'विजया दशमी', 'The tenth day. Elders apply tika and jamara on the foreheads of younger family members.', 'दशौं दिन। ठूलाबडाले सानाहरूको निधारमा टीका र जमरा लगाइदिन्छन्।'),
        ]
        for i, (en, ne, desc_en, desc_ne) in enumerate(ritual_steps, 1):
            RitualStep.objects.update_or_create(
                festival=dashain,
                order=i,
                defaults={
                    'title_en': en,
                    'title_ne': ne,
                    'description_en': desc_en,
                    'description_ne': desc_ne,
                },
            )

        # Add puja items for Dashain (idempotent)
        puja_items = [
            ('Tika (Vermilion)', 'टीका (सिन्दुर)', '1 packet', True),
            ('Jamara Seeds', 'जमरा बिउ', '1 bundle', True),
            ('Yogurt (Dahi)', 'दही', '500ml', True),
            ('Rice Grains (Akshata)', 'अक्षता (चामल)', '1 plate', True),
            ('Marigold Flowers', 'सयपत्री फूल', '1 bundle', True),
            ('Incense Sticks', 'अगरबत्ती', '1 packet', False),
            ('Holy Thread (Kalava)', 'कलावा (रातो धागो)', '1 roll', False),
        ]
        for name_en, name_ne, qty, essential in puja_items:
            PujaItem.objects.update_or_create(
                festival=dashain,
                name_en=name_en,
                defaults={
                    'name_ne': name_ne,
                    'quantity': qty,
                    'is_essential': essential,
                },
            )

        self.stdout.write('  Added ritual steps & puja items for Dashain')
