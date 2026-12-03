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
# All 2083 BS dates verified against Hamro Patro / Saral Patro.
# All 2084 BS dates verified against AstroFusion / Sacred Trails (pending final
# Nepal Gazette 2084 public-holiday notice).
FESTIVAL_SEED_DATES = {
    # Dashain 2026: Ghatasthapana 11 Oct (Ashwin 25); Phulpati 17 Oct;
    # Maha Ashtami 18 Oct; Maha Navami 20 Oct; Vijaya Dashami 21 Oct (Ashwin 31 = 17 Oct -> Kartik 1 = 18 Oct);
    # Kojagrata Purnima ends 25 Oct (Kartik 8).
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
    # Tihar 2026: 7-11 Nov (Kartik 21-25).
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
    # Udhauli Parva / Yomari Punhi 2026: 24 Dec (Poush 9, 2083 BS).
    'udhauli-yomari-punhi': {
        'date_start': date(2026, 12, 24),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 9,
        'bs_day': 9,
    },
    # Maghe Sankranti 2027: 15 Jan (Magh 1, 2083 BS).
    'maghe-sankranti': {
        'date_start': date(2027, 1, 15),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 10,
        'bs_day': 1,
    },
    # Saraswati Puja (Basanta Panchami) 2027: 11 Feb (Magh 28, 2083 BS).
    'saraswati-puja': {
        'date_start': date(2027, 2, 11),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 10,
        'bs_day': 28,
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
    # Buddha Jayanti 2027: 20 May (Jestha 6, 2084 BS).
    'buddha-jayanti-2027': {
        'date_start': date(2027, 5, 20),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 2,
        'bs_day': 6,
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
            {
                'name_en': 'Udhauli Parva / Yomari Punhi',
                'name_ne': 'उधौली पर्व / योमरी पुन्ही',
                'slug': 'udhauli-yomari-punhi',
                'description_en': (
                    'Celebrated on Mangsir-Poush full moon, Udhauli marks Kirat winter '
                    'harvest gratitude with Sakela dances, while the Newar community '
                    'observes Yomari Punhi by steaming sweet chaku-filled rice dumplings.'
                ),
                'description_ne': (
                    'किरात समुदायले अन्नबाली भित्र्याएको खुसीमा साकेला नाचेर उधौली '
                    'मनाउँछन् भने नेवार समुदायले चाकु र तिल भरेको मीठो योमरी पकाएर '
                    'योमरी पुन्ही मनाउँछन्।'
                ),
                'significance_en': (
                    'Honours ancestors, nature, and the winter harvest while strengthening '
                    'community solidarity across hills and valley households.'
                ),
                'significance_ne': (
                    'प्रकृति, पितृ र नवान्नप्रतिको कृतज्ञता व्यक्त गर्दै परिवार र समुदायमा '
                    'सद्भाव र एकता बलियो बनाउने पर्व।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
            },
            {
                'name_en': 'Maghe Sankranti (Makar Sankranti)',
                'name_ne': 'माघे संक्रान्ति',
                'slug': 'maghe-sankranti',
                'description_en': (
                    'Maghe Sankranti marks the auspicious winter solstice transition of the '
                    'Sun into Makar (Capricorn) and the first day of the month of Magh.'
                ),
                'description_ne': (
                    'माघे संक्रान्तिले सूर्य मकर राशिमा प्रवेश गर्ने शुभ दिन र माघ '
                    'महिनाको सुरुवातलाई जनाउँछ। यस दिन पवित्र स्नान र जाडोको पौष्टिक '
                    'परिवारिक भोज गरिन्छ।'
                ),
                'significance_en': (
                    'Families take holy river baths at dawn, share warming ghee, chaku, '
                    'sesame til-laddu, and boiled tarul yams, and receive blessings from elders.'
                ),
                'significance_ne': (
                    'बिहान पवित्र नदीमा स्नान गरी घिउ, चाकु, तिलको लड्डु र तरुल खाएर '
                    'ठूलाबडाबाट आशीर्वाद लिने परम्परा छ।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
            },
            {
                'name_en': 'Saraswati Puja (Basanta Panchami)',
                'name_ne': 'सरस्वती पूजा / वसन्त पञ्चमी',
                'slug': 'saraswati-puja',
                'description_en': (
                    'Dedicated to Goddess Saraswati, deity of wisdom, music, and art, '
                    'Basanta Panchami welcomes the arrival of spring across Nepal.'
                ),
                'description_ne': (
                    'विद्या, संगीत र कलाकी देवी सरस्वतीको आराधना गर्दै मनाइने वसन्त '
                    'पञ्चमीले नेपालमा वसन्त ऋतुको स्वागत गर्छ।'
                ),
                'significance_en': (
                    'Students worship books and writing tools, and young children perform '
                    'Akshyarambha to begin reading and writing.'
                ),
                'significance_ne': (
                    'विद्यार्थीहरूले पुस्तक र कलमको पूजा गर्छन् र साना बालबालिकालाई '
                    'अक्षरारम्भ गराइन्छ।'
                ),
                'is_national_holiday': False,
                'is_featured': False,
            },
            {
                'name_en': 'Buddha Jayanti',
                'name_ne': 'बुद्ध जयन्ती',
                'slug': 'buddha-jayanti-2027',
                'description_en': (
                    'Buddha Jayanti commemorates the birth, enlightenment, and Mahaparinirvana '
                    'of Siddhartha Gautama, celebrated solemnly at Lumbini, Swayambhunath, '
                    'and Boudhanath.'
                ),
                'description_ne': (
                    'बुद्ध जयन्तीले सिद्धार्थ गौतमको जन्म, बुद्धत्व प्राप्ति र महापरिनिर्वाणको '
                    'स्मरण गर्छ। लुम्बिनी, स्वयम्भू र बौद्धनाथमा विशेष पूजा र दीप प्रज्वलन गरिन्छ।'
                ),
                'significance_en': (
                    'Devotees light butter lamps, circumambulate stupas, chant prayers for '
                    'peace and compassion, and offer charity.'
                ),
                'significance_ne': (
                    'भक्तजनहरूले दियो बाली स्तूप परिक्रमा गर्छन्, शान्ति र करुणाको '
                    'प्रार्थना गर्दै दानपुण्य गर्छन्।'
                ),
                'is_national_holiday': True,
                'is_featured': True,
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

        rituals_by_slug = {
            'dashain': [
                ('Ghatasthapana', 'घटस्थापना', 'Plant jamara seeds in a holy vessel. This marks the beginning of Dashain.', 'जमरा रोप्ने। दशैँको सुरुवात।'),
                ('Fulpati', 'फूलपाती', 'The seventh day. Holy flowers and plants from Gorkha arrive at Hanuman Dhoka.', 'सातौं दिन। गोरखाबाट पवित्र फूलपाती ल्याइन्छ।'),
                ('Maha Astami', 'महा अष्टमी', 'The great eighth day. Animal sacrifices and goddess worship.', 'महान आठौं दिन। बलि र देवी पूजा।'),
                ('Maha Navami', 'महा नवमी', 'The ninth day. Worship of tools, vehicles, and instruments of livelihood.', 'नवौं दिन। औजार, सवारी र जीविकाका साधनको पूजा।'),
                ('Vijaya Dashami', 'विजया दशमी', 'The tenth day. Elders apply tika and jamara on the foreheads of younger family members.', 'दशौं दिन। ठूलाबडाले सानाहरूको निधारमा टीका र जमरा लगाइदिन्छन्।'),
            ],
            'udhauli-yomari-punhi': [
                ('Morning Purification & Harvest Thanks', 'बिहानी स्नान र नवान्न कृतज्ञता', 'Clean the kitchen hearth and offer prayers thanking nature for the new rice harvest.', 'चुलो र पूजास्थल सफा गरी नयाँ अन्नबालीको लागि प्रकृतिप्रति कृतज्ञता अर्पण गर्ने।'),
                ('Steaming Fresh Yomari', 'तातो योमरी पकाउने', 'Shape rice-flour dough into figs filled with melted chaku and roasted sesame, then steam.', 'चामलको पिठोमा चाकु र तिल भरेर बाफमा योमरी पकाउने।'),
                ('Annapurna & Granary Offering', 'अन्नपूर्ण र भकारी पूजा', 'Offer steamed yomari at the grain storehouse and family shrine before sharing.', 'खान सुरु गर्नुअघि अन्नको भकारी र कुलदेवतालाई योमरी चढाउने।'),
                ('Sakela Sili & Community Gathering', 'साकेला सिली र सामुदायिक भोज', 'Join community circles for traditional Sakela Sili dances and share festive meals.', 'साकेला थानमा जम्मा भएर सिली नाच्ने र सामूहिक भोज मनाउने।'),
            ],
            'maghe-sankranti': [
                ('Dawn Holy Bath (Snan)', 'बिहानी पवित्र स्नान', 'Bathe early in the morning at a sacred river confluence or home using sesame seeds.', 'बिहान सबेरै पवित्र नदी त्रिवेणी वा घरमै तिल हालेको जलले स्नान गर्ने।'),
                ('Surya Arghya & Sankranti Worship', 'सूर्य अर्घ्य र संक्रान्ति पूजा', 'Offer water and sesame to the rising Sun entering Capricorn (Makar) for good health.', 'मकर राशिमा प्रवेश गरेका सूर्यदेवलाई अर्घ्य र तिल अर्पण गर्ने।'),
                ('Ghee, Chaku & Tarul Feast', 'घिउ, चाकु र तरुल भोज', 'Enjoy boiled yam (tarul), sweet potato, pure ghee, chaku, and sesame laddus for winter warmth.', 'शरीरलाई न्यानो राख्न उसिनेको तरुल, सखरखण्ड, घिउ, चाकु र तिलको लड्डु खाने।'),
                ('Family Gatherings & Elder Blessings', 'पारिवारिक भेटघाट र आशीर्वाद', 'Married daughters and relatives visit family homes and receive tika and blessings.', 'चेलीबेटी तथा आफन्त भेला भई ठूलाबडाको हातबाट आशीर्वाद लिने।'),
            ],
            'saraswati-puja': [
                ('Morning Bath & Yellow Attire', 'बिहानी स्नान र पहेंलो वस्त्र', 'Take a morning bath and wear yellow or clean festive clothes symbolizing spring.', 'बिहान स्नान गरी वसन्तको प्रतीक पहेंलो वा सफा वस्त्र धारण गर्ने।'),
                ('Saraswati Altar & Kalash Setup', 'सरस्वती कलश र प्रतिमा स्थापना', 'Arrange flowers, lamp, and an image of Goddess Saraswati facing east on a clean cloth.', 'सफा आसनमा सरस्वतीको प्रतिमा, कलश, दियो र फूल सजाउने।'),
                ('Worship of Books & Instruments', 'पुस्तक, कलम र वाद्ययन्त्र पूजा', 'Place notebooks, pens, and musical instruments near the altar and offer yellow flowers.', 'किताब, कापी, कलम र बाजागाजा मण्डपमा राखेर पहेंलो फूल चढाउने।'),
                ('Akshyarambha Ceremony', 'बालबालिकाको अक्षरारम्भ', 'Guide young children to write their first letters with chalk or rice grains.', 'साना नानीबाबुलाई पाटीमा चक वा चामलले पहिलो अक्षर लेराउने।'),
            ],
            'buddha-jayanti-2027': [
                ('Morning Prayer & Five Precepts', 'बिहानी प्रार्थना र पञ्चशील ग्रहण', 'Observe peaceful contemplation at home or temple and recite the Panchashila precepts.', 'घर वा बिहारमा शान्त मनले पञ्चशील र बुद्ध वचनको स्मरण गर्ने।'),
                ('Lighting Butter Lamps (Diyo)', 'घिउका बत्ती बाल्ने', 'Light pure butter or oil lamps symbolising wisdom dispelling darkness.', 'अज्ञानताको अन्धकार हटाउन ज्ञानको प्रतीक घिउ वा तेलका दियो बाल्ने।'),
                ('Stupa & Monastery Circumambulation', 'स्तूप र गुम्बा परिक्रमा (कोरा)', 'Visit Lumbini, Swayambhunath, Boudhanath, or local monasteries and walk clockwise around the stupa.', 'लुम्बिनी, स्वयम्भू, बौद्धनाथ वा नजिकको गुम्बामा गई स्तूपको परिक्रमा गर्ने।'),
                ('Charity & Compassion Offerings', 'दान, करुणा र प्रसाद वितरण', 'Offer food, fruits, and khada scarves while practising kindness to people and animals.', 'खादा अर्पण गर्दै दिनदुःखी र प्राणीहरूप्रति करुणा तथा दान सेवा गर्ने।'),
            ],
        }

        items_by_slug = {
            'dashain': [
                ('Tika (Vermilion)', 'टीका (सिन्दुर)', '1 packet', True),
                ('Jamara Seeds', 'जमरा बिउ', '1 bundle', True),
                ('Yogurt (Dahi)', 'दही', '500ml', True),
                ('Rice Grains (Akshata)', 'अक्षता (चामल)', '1 plate', True),
                ('Marigold Flowers', 'सयपत्री फूल', '1 bundle', True),
                ('Incense Sticks', 'अगरबत्ती', '1 packet', False),
                ('Holy Thread (Kalava)', 'कलावा (रातो धागो)', '1 roll', False),
            ],
            'udhauli-yomari-punhi': [
                ('Rice Flour (Chamal Ko Pitho)', 'चामलको पिठो', '1 kg', True),
                ('Molasses (Chaku)', 'चाकु', '250g', True),
                ('Roasted Sesame Seeds (Til)', 'भुटिएको तिल', '200g', True),
                ('Oil Lamp (Diyo)', 'दियो', '1 piece', True),
                ('Fresh Ginger', 'अदुवा', '100g', False),
                ('Incense Sticks (Agarbatti)', 'अगरबत्ती', '1 packet', False),
            ],
            'maghe-sankranti': [
                ('Sesame Seeds (Til)', 'तिल (कालो र सेतो)', '250g', True),
                ('Molasses (Chaku)', 'चाकु', '500g', True),
                ('Pure Cow Ghee', 'शुद्ध गाईको घिउ', '250ml', True),
                ('Yam (Tarul)', 'तरुल', '1 kg', True),
                ('Sweet Potato (Sakarkhanda)', 'सखरखण्ड', '500g', False),
                ('Spinach Greens (Palungo)', 'पालुङ्गोको साग', '1 bundle', False),
            ],
            'saraswati-puja': [
                ('Yellow Marigold Flowers', 'पहेंलो सयपत्री फूल', '1 bundle', True),
                ('Slate & Chalk', 'पाटी र चक', '1 set', True),
                ('Red & Yellow Tika', 'रातो र पहेंलो टीका', '1 packet', True),
                ('Incense Sticks (Agarbatti)', 'अगरबत्ती', '1 packet', True),
                ('Seasonal Fruits', 'मौसमी फलफूल', '1 kg', True),
                ('Milk Sweets (Buniya / Laddu)', 'मिठाई (बुनिया / लड्डु)', '500g', False),
            ],
            'buddha-jayanti-2027': [
                ('Butter Lamps (Diyo)', 'घिउका बत्ती (दियो)', '12 pieces', True),
                ('White Silk Scarf (Khada)', 'सेतो खादा', '1 piece', True),
                ('Incense Sticks (Agarbatti)', 'धूप (अगरबत्ती)', '1 bundle', True),
                ('Fresh White & Yellow Flowers', 'ताजा फूल', '1 bundle', True),
                ('Pure Ghee / Mustard Oil', 'शुद्ध घिउ वा तोरीको तेल', '250ml', True),
                ('Assorted Fruits', 'फलफूल', '1 kg', False),
            ],
        }

        for slug, ritual_steps in rituals_by_slug.items():
            festival = Festival.objects.get(slug=slug)
            for i, (en, ne, desc_en, desc_ne) in enumerate(ritual_steps, 1):
                RitualStep.objects.update_or_create(
                    festival=festival,
                    order=i,
                    defaults={
                        'title_en': en,
                        'title_ne': ne,
                        'description_en': desc_en,
                        'description_ne': desc_ne,
                    },
                )

        for slug, puja_items in items_by_slug.items():
            festival = Festival.objects.get(slug=slug)
            for name_en, name_ne, qty, essential in puja_items:
                PujaItem.objects.update_or_create(
                    festival=festival,
                    name_en=name_en,
                    defaults={
                        'name_ne': name_ne,
                        'quantity': qty,
                        'is_essential': essential,
                    },
                )

        self.stdout.write(
            f'  Added ritual steps & puja items for {len(rituals_by_slug)} festivals'
        )
