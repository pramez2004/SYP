"""
Management command to seed the database with 14 Traditional Nepali Life Rituals
(Sanskar, Newar/Buddhist rites, Daily Puja & Sagun, Home/Vehicle, Deity,
Ancestor, Planetary, and Havan/Yagya ceremonies).

100% idempotent: safe to run multiple times with zero duplicates.
"""

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.festivals.models import LifeRitual, LifeRitualItem, LifeRitualStep
from apps.marketplace.models import Product

PROD_SINDOOR = 'Pure Dashain Abir & Sindoor Pack'
PROD_JAMARA_BARLEY = 'Ghatasthapana Jamara Barley Seeds'
PROD_INCENSE = 'Chandan & Loban Puja Incense'
PROD_KALAVA = 'Sacred Cotton Kalava (Raksha Sutra)'
PROD_MARIGOLD = 'Fresh Marigold (Sayapatri) Garland'
PROD_CLAY_DIYO = 'Handcrafted Clay Diyo Set (Mato ko Diyo)'
PROD_AKSHATA = 'Auspicious Akshata Rice Grains'
PROD_KALASH = 'Copper Kalash & Puja Plate Set'
PROD_MASALA = 'Tihar Bhai Masala & Makhana Box'
PROD_BRASS_DIYO = 'Brass Akhanda Diyo Lamp'
PROD_CAMPHOR = 'Camphor (Kapur) Tablets'
PROD_COW_GHEE = 'Pure Cow Puja Ghee'
PROD_COTTON_BATTI = 'Cotton Batti (Wicks) Pack'
PROD_SUPARI_JANAI = 'Supari (Betel Nut) & Janai Set'
PROD_KUSHA_DUBO = 'Kusha & Dubo Grass Bundle'
PROD_PANCHAPATRA = 'Brass Panchapatra & Achamani Set'
PROD_HAVAN_PACK = 'Havan Samagri & Samidha Pack'
PROD_NWARAN_KIT = 'Nwaran & Pasni Sanskar Puja Kit'
PROD_BRATABANDHA_KIT = 'Bratabandha Sacred Thread & Peetambar Kit'
PROD_SATYANARAYAN_KIT = 'Satyanarayan Puja Complete Kit'
PROD_SHRADDHA_KIT = 'Shraddha Til-Jau & Pinda Kit'
PROD_SAGUN_PACK = 'Auspicious Sagun & Dry Fruits Pack'


LIFE_RITUAL_SEEDS = [
    {
        'slug': 'nwaran',
        'category': 'sanskar',
        'tradition': 'hinduism',
        'name_en': 'Nwaran (Naming Ceremony)',
        'name_ne': 'न्वारन (नामकरण संस्कार)',
        'timing_note_en': '9th or 11th day after birth',
        'timing_note_ne': 'शिशु जन्मेको ९ औं वा ११ औं दिन',
        'needs_pandit': True,
        'is_featured': True,
        'description_en': (
            'Nwaran purifies the mother and newborn after birth and bestows the child\'s '
            'astrological name (Janma Naam) and horoscope (Cheena) according to birth time.'
        ),
        'description_ne': (
            'न्वारन सुत्केरी र नवजात शिशुको शुद्धि गर्दै शिशुको जन्म समय अनुसार राशी नाम '
            'र चिना (जन्मकुण्डली) राख्ने महत्त्वपूर्ण संस्कार हो।'
        ),
        'significance_en': (
            'Welcomes the newborn spiritually into the family lineage while blessing mother and '
            'child with protection, health, and longevity.'
        ),
        'significance_ne': (
            'नवजात शिशुलाई पारिवारिक र सांस्कृतिक पहिचान दिँदै आमा र शिशुको आरोग्य तथा '
            'दीर्घायुको कामना गरिन्छ।'
        ),
        'steps': [
            ('Home & Gahat Purification', 'घर तथा गहुँत शुद्धीकरण', 'Clean the home and sprinkle sacred cow urine mixed with holy water to conclude birth impurity.', 'घर सफा गरी पञ्चगव्य तथा गहुँत छर्केर सुतक निवारण गरिन्छ।'),
            ('Surya Darshan (First Sunlight)', 'सूर्य दर्शन', 'Briefly bring the newborn outside to receive auspicious morning sunlight.', 'नवजात शिशुलाई बिहानीको पवित्र सूर्यको दर्शन गराइन्छ।'),
            ('Ganesh, Kalash & Navagraha Puja', 'गणेश, कलश र नवग्रह पूजा', 'Offer puja with panchamrit, barley, sesame, and butter lamps led by a priest.', 'पुरोहितको अगुवाइमा कलश स्थापना, गणेश र नवग्रह पूजा गरिन्छ।'),
            ('Whispering the Janma Naam & Tying Doro', 'नामकरण र रक्षा डोरो', 'Tie yellow turmeric cotton thread (Doro) on the wrist and announce the Vedic name.', 'शिशुको कानमा वैदिक राशी नाम सुनाएर हातगोडामा पहेँलो रक्षा डोरो बाँधिन्छ।'),
        ],
        'items': [
            ('Kalash & Panchapatra Set', 'तामाको कलश र पञ्चपात्र', '1 set', True, PROD_PANCHAPATRA),
            ('Sacred Cotton Thread (Doro / Kalava)', 'पहेँलो रक्षा डोरो', '2 rolls', True, PROD_KALAVA),
            ('Whole Akshata Rice Grains', 'अक्षता चामल', '500g', True, PROD_AKSHATA),
            ('Barley (Jawa) & Sesame (Til)', 'जौ र कालो तिल', '250g', True, PROD_JAMARA_BARLEY),
            ('Pure Cow Ghee & Clay Diyo Lamps', 'गाईको घ्यू र माटोको दियो', '1 set', True, PROD_COW_GHEE),
            ('Nwaran Starter Puja Kit', 'न्वारन र पास्नी संस्कार पूजा सेट', '1 kit', False, PROD_NWARAN_KIT),
        ],
    },
    {
        'slug': 'pasni',
        'category': 'sanskar',
        'tradition': 'hinduism',
        'name_en': 'Pasni (Rice Feeding / Annaprashan)',
        'name_ne': 'पास्नी (अन्नप्राशन)',
        'timing_note_en': '5th month for girls, 6th month for boys',
        'timing_note_ne': 'छोरीलाई ५ औं महिनामा, छोरालाई ६ औं महिनामा',
        'needs_pandit': True,
        'is_featured': True,
        'description_en': (
            'Pasni (Annaprashan) marks the joyful milestone when an infant tastes solid rice '
            'kheer for the first time, dressed in traditional velvet or Dhaka attire.'
        ),
        'description_ne': (
            'पास्नी शिशुलाई पहिलो पटक अन्न (खीर) खुवाइने र परम्परागत मखमल वा ढाकाको पोसाक '
            'लगाइदिई आशीर्वाद लिने शुभ संस्कार हो।'
        ),
        'significance_en': (
            'Celebrates nourishment, healthy growth, and future aptitudes through the playful '
            'symbolic tray ceremony where the baby picks an object.'
        ),
        'significance_ne': (
            'शिशुको शारीरिक वृद्धि, सुस्वास्थ्य र उज्ज्वल भविष्यको कामना गर्दै थालीमा राखिएका '
            'प्रतीकात्मक वस्तु छान्ने रमाइलो परम्परा मनाइन्छ।'
        ),
        'steps': [
            ('Morning Ganesh & Kalash Worship', 'बिहानी गणेश र कलश पूजा', 'Bless the baby before a consecrated copper kalash and oil lamp.', 'तामाको कलश र बत्ती बालेर शिशुको सुस्वास्थ्यको कामना गरिन्छ।'),
            ('Chaurasi Byanjan & Kheer Offering', 'चौरासी व्यञ्जन र खीर अर्पण', 'Prepare sweet rice kheer along with traditional side dishes offered first to deities.', 'ईश्वरलाई चढाएपछि मीठो खीर र विभिन्न परिकार थालीमा सजाइन्छ।'),
            ('First Bite with Silver Coin/Spoon', 'चाँदीको चम्चाले अन्नप्राशन', 'Elders and family members feed the baby warm kheer using a silver spoon or coin.', 'बाजेबज्यै र अभिभावकले चाँदीको चम्चा वा मोहरले खीर खुवाउँछन्।'),
            ('Auspicious Object Selection & Tika', 'थाली छनोट र टीका आशीर्वाद', 'Offer items like book, pen, soil, or coin on a tray and bless the baby with tika.', 'पुस्तक, कलम, माटो वा पैसा राखी शिशुले छान्ने र टीका लगाइन्छ।'),
        ],
        'items': [
            ('Auspicious Akshata & Kheer Rice', 'अक्षता र खीरको चामल', '1 kg', True, PROD_AKSHATA),
            ('Tika & Abir Pack', 'टीका र अबिर', '1 packet', True, PROD_SINDOOR),
            ('Brass Oil Lamp (Diyo)', 'पित्तलको दियो', '1 piece', True, PROD_BRASS_DIYO),
            ('Fresh Marigold Garland', 'सयपत्री फूलको माला', '2 garlands', True, PROD_MARIGOLD),
            ('Pasni Sanskar Puja Kit', 'पास्नी संस्कार पूजा सेट', '1 kit', False, PROD_NWARAN_KIT),
            ('Sandalwood Agarbatti', 'चन्दन अगरबत्ती', '1 packet', False, PROD_INCENSE),
        ],
    },
    {
        'slug': 'bratabandha',
        'category': 'sanskar',
        'tradition': 'hinduism',
        'name_en': 'Bratabandha (Sacred Thread Ceremony)',
        'name_ne': 'व्रतबन्ध (उपनयन संस्कार)',
        'timing_note_en': 'Odd years in childhood (e.g. age 7, 9, 11)',
        'timing_note_ne': 'बाल्यकालको बिजोर वर्ष (जस्तै ७, ९, ११ वर्ष)',
        'needs_pandit': True,
        'is_featured': True,
        'description_en': (
            'Bratabandha initiates a young boy into responsible spiritual and scholarly life '
            'with head-shaving (Chudakarma), Gayatri Mantra initiation, and the Janai thread.'
        ),
        'description_ne': (
            'व्रतबन्ध बालकलाई चुडाकर्म गरी गायत्री मन्त्र उपदेश र पवित्र जनै धारण गराएर '
            'अनुशासन तथा जिम्मेवार जीवनमा प्रवेश गराउने संस्कार हो।'
        ),
        'significance_en': (
            'Marks passage from carefree childhood into moral duty, learning, and lifelong reverence '
            'toward parents, teachers, and truth.'
        ),
        'significance_ne': (
            'बाल्यकालबाट कर्तव्यबोध, विद्यार्जन र नैतिक उत्तरदायित्वको जीवनमा प्रवेश गरेको '
            'प्रतीकात्मक वैदिक संस्कार।'
        ),
        'steps': [
            ('Purification & Chudakarma', 'शुद्धीकरण र चुडाकर्म', 'Maternal uncle (Mama) initiates ceremonial head-shaving leaving a small shikha.', 'मामाको उपस्थितिमा कपाल खौरेर टुपी राख्ने चुडाकर्म गरिन्छ।'),
            ('Sacred Thread (Janai) & Gayatri Mantra', 'जनै धारण र गायत्री दीक्षा', 'Father and guru impart the Gayatri Mantra and drape the sacred thread over the left shoulder.', 'बुबा र गुरुबाट गायत्री मन्त्र सुनाई पवित्र जनै धारण गराइन्छ।'),
            ('Bhiksha Symbolic Alms Round', 'भिक्षा माग्ने विधि', 'The boy symbolically requests alms from mother and elders to learn humility.', 'विनयशीलताका लागि आमा र मान्यजनसँग प्रतीकात्मक भिक्षा मागिन्छ।'),
            ('Agni Homa & Family Tika', 'हवन र पारिवारिक आशीर्वाद', 'Offer ahuti into the sacred fire and receive tika and blessings from relatives.', 'हवन कुण्डमा आहुति दिई आफन्तजनबाट टीका र आशीर्वाद लिइन्छ।'),
        ],
        'items': [
            ('Sacred Cotton Thread (Janai & Kalava)', 'पवित्र जनै र रक्षा सूत्र', '2 sets', True, PROD_SUPARI_JANAI),
            ('Barley (Jawa) & Sesame Homa Mix', 'हवन चरु र जौ-तिल', '500g', True, PROD_HAVAN_PACK),
            ('Akshata Rice & Red Abir', 'अक्षता र अबिर', '1 set', True, PROD_AKSHATA),
            ('Tika Sindoor Pack', 'टीका र सिन्दूर', '1 packet', True, PROD_SINDOOR),
            ('Bratabandha Janai & Peetambar Kit', 'व्रतबन्ध जनै र पीताम्बर सेट', '1 kit', True, PROD_BRATABANDHA_KIT),
            ('Sandalwood Puja Incense', 'चन्दन धूप', '2 packets', False, PROD_INCENSE),
        ],
    },
    {
        'slug': 'bel-bibaha-ihi',
        'category': 'newar_buddhist',
        'tradition': 'hinduism',
        'name_en': 'Bel Bibaha / Ihi',
        'name_ne': 'बेल विवाह (इही संस्कार)',
        'timing_note_en': 'Odd-numbered girlhood age before menarche (5, 7, or 9 years)',
        'timing_note_ne': 'कन्या रजोस्वला हुनुअघि (५, ७ वा ९ वर्षको उमेरमा)',
        'needs_pandit': True,
        'is_featured': True,
        'description_en': (
            'Ihi (Bel Bibaha) is a revered Newar ceremony in which young girls are symbolically '
            'married to the sacred golden-skinned Bel fruit representing Lord Suvarna Kumar.'
        ),
        'description_ne': (
            'इही (बेल विवाह) नेवार समुदायमा कन्यालाई सुवर्णकुमार (विष्णु) को प्रतीक पवित्र '
            'बेलसँग विधिपूर्वक विवाह गराइने अनमोल सांस्कृतिक संस्कार हो।'
        ),
        'significance_en': (
            'Bestows eternal auspiciousness so a woman is culturally never considered a widow '
            'later in life, affirming lifelong dignity and protection.'
        ),
        'significance_ne': (
            'ईश्वरसँगको अखण्ड सौभाग्यको प्रतीक मानिने हुँदा कन्यालाई जीवनभर सौभाग्य र '
            'सामाजिक सुरक्षाको आशीर्वाद प्राप्त हुने विश्वास छ।'
        ),
        'steps': [
            ('Pre-Ceremony Dushala Cleansing', 'दुसाला र शुद्धि स्नान', 'Cleanse fingernails and attire the young girl in festive red Newar wedding garments.', 'कन्यालाई शुद्ध स्नान गराई रातो नेवारी परम्परागत पोसाक लगाइन्छ।'),
            ('Kalash & Suvarna Kumar Setup', 'सुवर्णकुमार कलश स्थापना', 'Priest arranges the flawless Bel fruit beside an auspicious kalash and oil lamps.', 'दाग नभएको पवित्र बेल र कलश स्थापना गरी सुवर्णकुमारको आराधना गरिन्छ।'),
            ('Kanyadaan & Sindoor Ritual', 'कन्यादान र सिन्दूर अर्पण', 'Parents perform Kanyadaan while the girl exchanges sacred garlands and tika.', 'आमाबुबाबाट कन्यादान तथा कन्यालाई माला र सिन्दूर प्रदान गरिन्छ।'),
            ('Sagun Blessing Ceremony', 'सगुन र आशीर्वाद', 'Serve traditional Sagun (boiled egg, dried fish/sweets, and curd) from elders.', 'मान्यजनबाट परम्परागत पञ्चतत्त्व सगुन दिएर शुभकामना व्यक्त गरिन्छ।'),
        ],
        'items': [
            ('Flawless Sacred Bel Fruit (Wood Apple)', 'निर्मल बेल फल', '1 piece', True, None),
            ('Sindoor & Abir Vermilion', 'शुद्ध सिन्दूर र अबिर', '1 packet', True, PROD_SINDOOR),
            ('Akshata Whole Rice Grains', 'अक्षता चामल', '500g', True, PROD_AKSHATA),
            ('Fresh Marigold Garland', 'फूलको माला', '2 garlands', True, PROD_MARIGOLD),
            ('Copper Kalash Set', 'कलश पूजा सेट', '1 set', True, PROD_KALASH),
            ('Sukunda / Brass Oil Lamp', 'दियो बत्ती सेट', '1 piece', False, PROD_BRASS_DIYO),
        ],
    },
    {
        'slug': 'janku',
        'category': 'newar_buddhist',
        'tradition': 'buddhism',
        'name_en': 'Janku (Bhimaratharohan)',
        'name_ne': 'जङ्कु (भीमरथारोहण)',
        'timing_note_en': '77 years, 7 months, 7 days (first Janku)',
        'timing_note_ne': '७७ वर्ष ७ महिना ७ दिन पुगेको शुभ दिन (पहिलो जङ्कु)',
        'needs_pandit': True,
        'is_featured': False,
        'description_en': (
            'Janku is a grand Newar longevity celebration honoring elders at 77 years 7 months '
            '7 days with chariot procession, Bajracharya/pandit rites, and family homage.'
        ),
        'description_ne': (
            'जङ्कु वृद्धवृद्धाले ७७ वर्ष ७ महिना ७ दिन पार गरेको उपलक्ष्यमा दीर्घायु र सम्मानका '
            'साथ रथारोहण, पूजापाठ र पञ्चपक्वान्न अर्पण गरी मनाइने नेवार संस्कार हो।'
        ),
        'significance_en': (
            'Honors elders as living deities, expressing deep gratitude across three generations '
            'and invoking prolonged vitality.'
        ),
        'significance_ne': (
            'तीन पुस्ताको उपस्थितिमा ज्येष्ठ नागरिकलाई देवतुल्य सम्मान गर्दै दीर्घजीवन, शान्ति '
            'र आरोग्यको कामना गरिन्छ।'
        ),
        'steps': [
            ('Kalash Sthapana & Panchagavya Puja', 'कलश स्थापना र दीर्घायु पूजा', 'Perform morning worship of the elder with sacred kalash and protective mantras.', 'ज्येष्ठ नागरिकको दीर्घायुका लागि कलश स्थापना र मन्त्रोच्चारण गरिन्छ।'),
            ('Lifting Through Window / Chariot Seating', 'रथारोहण तथा शोभायात्रा', 'Seat the honored elder in a flower-bedecked wooden chariot pulled by family.', 'फूलमालाले सजाइएको रथमा बसालेर परिवारजनले सम्मानपूर्वक नगर परिक्रमा गराउँछन्।'),
            ('Feet Washing & Daan Offerings', 'पादप्रक्षालन र दान', 'Children and grandchildren wash the elder\'s feet with holy water and offer gifts.', 'छोराछोरी र नातिनातिनाले गोडा धोई वस्त्र तथा दान अर्पण गर्छन्।'),
            ('Sagun & Festive Feast', 'सगुन र भोज', 'Present auspicious Sagun trays and share a celebratory multi-generational feast.', 'अण्डा, मासु वा सात्त्विक मिठाइको सगुन दिई पारिवारिक भोज मनाइन्छ।'),
        ],
        'items': [
            ('Brass Akhanda Oil Lamp', 'पित्तलको अखण्ड दियो', '1 piece', True, PROD_BRASS_DIYO),
            ('Fresh Marigold Flower Garlands', 'सयपत्री फूलको माला', '4 garlands', True, PROD_MARIGOLD),
            ('Copper Kalash Vessel', 'तामाको कलश सेट', '1 set', True, PROD_KALASH),
            ('Dry Fruits & Sagun Tray Box', 'काजु-बदाम सगुन बक्स', '1 box', True, PROD_SAGUN_PACK),
            ('Akshata Rice & Tika', 'अक्षता र टीका', '1 pack', True, PROD_AKSHATA),
            ('Pure Sandalwood Incense', 'चन्दन धूप', '2 packets', False, PROD_INCENSE),
        ],
    },
    {
        'slug': 'daily-puja-sagun',
        'category': 'daily_sagun',
        'tradition': 'hinduism',
        'name_en': 'Daily Puja & Sagun',
        'name_ne': 'दैनिक पूजा र सगुन',
        'timing_note_en': 'Every morning at home shrine or before auspicious journeys',
        'timing_note_ne': 'प्रत्येक बिहान घरको पूजाकोठा वा शुभ यात्रा अघि',
        'needs_pandit': False,
        'is_featured': True,
        'description_en': (
            'Simple household Nitya Puja with butter lamp, incense, fresh flowers, water jal, '
            'and Sagun blessings (dahi-tika-flower) offered before exams, travel, or milestones.'
        ),
        'description_ne': (
            'दैनिक नित्य पूजा तथा परीक्षा, यात्रा वा शुभ कार्य अघि दही, टीका, फूल र सगुन दिई '
            'सकारात्मक ऊर्जा र सफलताको कामना गर्ने सरल घरेलु विधि।'
        ),
        'significance_en': (
            'Brings daily mindfulness, peace inside the home, and warm family encouragement when '
            'stepping out for important tasks.'
        ),
        'significance_ne': (
            'घरमा शान्ति र सकारात्मकता कायम राख्दै नयाँ काम वा यात्रामा निस्कँदा परिवारको '
            'आशीर्वाद र आत्मबल प्रदान गर्दछ।'
        ),
        'steps': [
            ('Wash Hands & Offer Clean Jal', 'आचमन र शुद्ध जल अर्पण', 'Lightly cleanse the altar and offer fresh water to household deities.', 'पूजाकोठा सफा गरी कलश वा ताम्रपत्रबाट शुद्ध जल चढाइन्छ।'),
            ('Light the Batti Lamp & Incense', 'दियो र अगरबत्ती बाल्ने', 'Ignite a cotton wick with oil or ghee and burn fragrant agarbatti.', 'घ्यू वा तेलको दियो र सुगन्धित धूप बालेर आरती गरिन्छ।'),
            ('Offer Flowers, Akshata & Tika', 'फूल, अक्षता र टीका चढाउने', 'Place fresh flowers and akshata before deities, then apply tika on forehead.', 'ताजा फूल र अक्षता चढाएर निधारमा टीका लगाइन्छ।'),
            ('Serve Sagun (Curd / Dry Fruits) for Travel', 'शुभ सगुन प्रदान', 'When departing on a journey or milestone, take a spoon of yogurt and blessing.', 'शुभ काम वा यात्रा अघि दही वा फलफूलको सगुन खाइन्छ।'),
        ],
        'items': [
            ('Brass Daily Puja Diyo Lamp', 'दैनिक पूजाको पित्तल दियो', '1 piece', True, PROD_BRASS_DIYO),
            ('Chandan & Loban Agarbatti', 'दैनिक पूजाको चन्दन धूप', '1 packet', True, PROD_INCENSE),
            ('Whole Akshata Rice Grains', 'दैनिक पूजा अक्षता', '500g', True, PROD_AKSHATA),
            ('Red Abir & Tika Powder', 'अबिर र टीका प्याक', '1 packet', True, PROD_SINDOOR),
            ('Fresh Sayapatri Flower Garland', 'ताजा फूल र माला', '1 garland', False, PROD_MARIGOLD),
        ],
    },
    {
        'slug': 'vivah',
        'category': 'sanskar',
        'tradition': 'hinduism',
        'name_en': 'Vivah (Traditional Nepali Wedding)',
        'name_ne': 'विवाह संस्कार',
        'timing_note_en': 'Auspicious Lagan dates across Mangsir, Magh, Falgun & Baisakh',
        'timing_note_ne': 'मंसिर, माघ, फागुन र वैशाखको शुभ लगन साइत',
        'needs_pandit': True,
        'is_featured': False,
        'description_en': (
            'Nepali Vivah unites two families through colorful Swayambar garlands, Jagge fire '
            'ceremony, Kanyadaan, Sindoor Daan, and seven sacred vows (Saptapadi).'
        ),
        'description_ne': (
            'नेपाली विवाह स्वयम्बर, जग्गे पूजा, कन्यादान, सिन्दूरदान र सप्तपदी जस्ता पावन '
            'वैदिक र सांस्कृतिक विधिद्वारा दुई परिवारलाई जोड्ने पवित्र बन्धन हो।'
        ),
        'significance_en': (
            'Celebrates lifelong partnership, mutual dharma, prosperity, and harmonious union of '
            'two households and ancestral lineages.'
        ),
        'significance_ne': (
            'दाम्पत्य जीवनको धर्म, प्रेम, सहअस्तित्व र दुई परिवारबीचको आत्मीय सम्बन्धको '
            'पवित्र सामाजिक तथा आध्यात्मिक उत्सव।'
        ),
        'steps': [
            ('Baraat Welcome & Swayambar', 'जन्ती स्वागत र स्वयम्बर', 'Bride and groom exchange fresh marigold/dubo garlands and engagement rings.', 'जन्ती स्वागत पछि वरवधूले दुबो तथा फूलको माला र औंठी साटासाट गर्छन्।'),
            ('Kanyadaan & Hastamilap', 'कन्यादान र गोडा धुने विधि', 'Parents bless the union beside the sacred Jagge fire altar and join hands.', 'जग्गे मण्डपमा आमाबुबाले कन्यादान गरी वरवधूको हात मिलाइदिन्छन्।'),
            ('Saptapadi (Seven Sacred Steps)', 'सप्तपदी र अग्नि परिक्रमा', 'Couple circles the sacred fire seven times affirming seven vows of marriage.', 'पवित्र अग्नि साक्षी राखी सात फेरा र सात वचन पूरा गरिन्छ।'),
            ('Sindoor Daan & Pote', 'सिन्दूरदान र पोते', 'Groom applies vermilion (sindoor) and auspicious beads to welcome the bride home.', 'वरले वधूको सिउँदोमा सिन्दूर भरी अटल सौभाग्यको कामना गर्दछन्।'),
        ],
        'items': [
            ('Pure Sindoor & Abir Pack', 'शुद्ध सिन्दूर र अबिर', '2 packs', True, PROD_SINDOOR),
            ('Double Copper Kalash Set', 'मण्डप तामा कलश सेट', '1 set', True, PROD_KALASH),
            ('Fresh Sayapatri Marriage Garlands', 'स्वयम्बर फूलको माला', '4 garlands', True, PROD_MARIGOLD),
            ('Sacred Cotton Thread (Kalava)', 'मण्डप रक्षा सूत्र', '2 rolls', True, PROD_KUSHA_DUBO),
            ('Sandalwood Incense & Camphor', 'धूप र कपुर', '2 packets', True, PROD_CAMPHOR),
            ('Sweets & Dry Fruits Saipata Box', 'सगुन ड्राई फ्रुट्स बक्स', '1 box', False, PROD_SAGUN_PACK),
        ],
    },
    {
        'slug': 'griha-pravesh',
        'category': 'home_business',
        'tradition': 'hinduism',
        'name_en': 'Griha Pravesh (Housewarming Puja)',
        'name_ne': 'गृहप्रवेश तथा वास्तु पूजा',
        'timing_note_en': 'Before moving into a newly built or purchased home',
        'timing_note_ne': 'नयाँ घर वा कार्यालय सर्नु अघिको शुभ साइत',
        'needs_pandit': True,
        'is_featured': True,
        'description_en': (
            'Griha Pravesh blends Vastu Shanti, Dwarpuja, Kalash entry, and boiling milk inside '
            'the new kitchen to invite peace, warmth, and abundance.'
        ),
        'description_ne': (
            'गृहप्रवेश नयाँ घरमा वास्तु शान्ति, द्वारपूजा, कलश सहित प्रवेश र भान्सामा दूध '
            'उमालेर शान्ति, सुख र समृद्धिको आव्हान गर्ने शुभ पूजा हो।'
        ),
        'significance_en': (
            'Harmonizes the five elements (Vastu) of a living space and protects residents '
            'from negativity as a new chapter begins.'
        ),
        'significance_ne': (
            'नयाँ आवासको वास्तुदोष शमन गरी पञ्चतत्त्वमा सन्तुलन ल्याई परिवारमा सुख-समृद्धि '
            'स्थापित गराउँछ।'
        ),
        'steps': [
            ('Doorway Toran & Dwar Puja', 'तोरण सजावट र द्वारपूजा', 'Hang mango leaves and marigold garland on the main door and worship the threshold.', 'मूल ढोकामा आँपको पात र सयपत्री माला बाँधी द्वारपूजा गरिन्छ।'),
            ('Kalash & Right-Foot Entry', 'कलश सहित गृहप्रवेश', 'Couple carries a consecrated copper kalash filled with water and steps inside right foot first.', 'कलश बोकेर दाहिने खुट्टा पहिले राख्दै घरभित्र प्रवेश गरिन्छ।'),
            ('Vastu Shanti & Havan', 'वास्तु शान्ति र हवन', 'Recite Vastu mantras and offer samidha and ghee into the small homa vessel.', 'वास्तुदेवको पूजा र हवन गरी घरको चारै कुनामा शान्ति आव्हान गरिन्छ।'),
            ('Boiling Milk in the New Kitchen', 'नयाँ भान्सामा दूध उमाल्ने', 'Let fresh milk boil over slightly in a new pot as an emblem of overflowing prosperity.', 'समृद्धि र अन्नपूर्णाको प्रतीकस्वरूप भान्सामा ताजा दूध उमालिन्छ।'),
        ],
        'items': [
            ('Copper Kalash Vessel Set', 'प्रवेश कलश सेट', '1 set', True, PROD_KALASH),
            ('Fresh Marigold Entrance Garlands', 'ढोका तोरण फूल माला', '3 garlands', True, PROD_MARIGOLD),
            ('Clay Diyo Lamps (12 pcs)', 'घर उज्यालो माटोको दियो', '1 set', True, PROD_CLAY_DIYO),
            ('Chandan & Loban Incense', 'वास्तु सुगन्ध धूप', '2 packets', True, PROD_INCENSE),
            ('Barley Seeds & Akshata', 'वास्तु जौ र अक्षता', '1 pack', False, PROD_AKSHATA),
        ],
    },
    {
        'slug': 'vehicle-puja',
        'category': 'home_business',
        'tradition': 'hinduism',
        'name_en': 'Vehicle Puja (New Vehicle Blessing)',
        'name_ne': 'सवारी साधन (वाहन) पूजा',
        'timing_note_en': 'Immediately upon bringing home a new bike, car, or scooter',
        'timing_note_ne': 'नयाँ गाडी, मोटरसाइकल वा स्कुटर किनेको शुभ दिन',
        'needs_pandit': False,
        'is_featured': False,
        'description_en': (
            'Vehicle Puja is a quick 15-minute blessing ceremony performed with marigold garlands, '
            'tika, sacred kalava thread, incense, and coconut to pray for safe journeys.'
        ),
        'description_ne': (
            'नयाँ सवारी साधनको सुरक्षित यात्रा र रक्षाको कामना गर्दै फूलको माला, टीका, रक्षा सूत्र, '
            'धूप र नरिवल अर्पण गरी गरिने संक्षिप्त तथा पावन वाहन पूजा।'
        ),
        'significance_en': (
            'Expresses gratitude for a new milestone and invokes attentiveness, protection, '
            'and trouble-free travel on every road.'
        ),
        'significance_ne': (
            'नयाँ उपलब्धिप्रति कृतज्ञता व्यक्त गर्दै हरेक यात्रा सुरक्षित, मंगलमय र '
            'बाधारहित होस् भन्ने प्रार्थना गरिन्छ।'
        ),
        'steps': [
            ('Clean the Vehicle & Place Lemon/Chili', 'सवारी सफाइ र दृष्टि रक्षा', 'Wash or dust the vehicle and hang a fresh marigold garland on the front.', 'सवारी सफा गरी अगाडि भागमा ताजा सयपत्री फूलको माला लगाइन्छ।'),
            ('Apply Swastik & Sindoor Tika', 'स्वस्तिक र टीका लगाउने', 'Draw a small auspicious swastik with sindoor paste and turmeric on the hood or handle.', 'सिन्दूर र बेसारले सवारीको अगाडि शुभ स्वस्तिक चिन्ह बनाइन्छ।'),
            ('Tie Raksha Sutra (Kalava) & Light Incense', 'रक्षा सूत्र र धूप आरती', 'Tie sacred red-yellow thread on the mirror/handle and circle lit incense and lamp.', 'रक्षा सूत्र बाँधेर दियो र धूपले सवारीको परिक्रमा आरती गरिन्छ।'),
            ('Break Coconut & Share Sweets', 'नरिवल फोर्ने र प्रसाद वितरण', 'Break a coconut near the front wheel and distribute sweets to family and neighbors.', 'अगाडि चक्का नजिक नरिवल फोरेर सबैलाई प्रसाद वितरण गरिन्छ।'),
        ],
        'items': [
            ('Fresh Marigold Vehicle Garland', 'गाडी सजाउने सयपत्री माला', '1 garland', True, PROD_MARIGOLD),
            ('Sindoor & Abir Tika Pack', 'सिन्दूर र टीका प्याक', '1 packet', True, PROD_SINDOOR),
            ('Sacred Cotton Kalava Thread', 'रक्षा सूत्र धागो', '1 roll', True, PROD_KALAVA),
            ('Loban Agarbatti Incense', 'अगरबत्ती', '1 packet', True, PROD_INCENSE),
            ('Dry Fruits / Sweets Prasad Box', 'प्रसाद र मिश्री प्याक', '1 box', False, PROD_MASALA),
        ],
    },
    {
        'slug': 'satyanarayan-puja',
        'category': 'deity',
        'tradition': 'hinduism',
        'name_en': 'Satyanarayan Puja',
        'name_ne': 'सत्यनारायण पूजा तथा कथा',
        'timing_note_en': 'Full moon (Purnima), Ekadashi, or thanksgiving occasions',
        'timing_note_ne': 'पूर्णिमा, एकादशी वा सुखद पारिवारिक अवसर',
        'needs_pandit': True,
        'is_featured': True,
        'description_en': (
            'Satyanarayan Puja honors Lord Vishnu as the embodiment of Truth through five '
            'Katha chapters, Panchamrit, and warm roasted-semolina Prasad (Churun/Halwa).'
        ),
        'description_ne': (
            'सत्यनारायण पूजा भगवान विष्णुको सत्य स्वरूपको आराधना गर्दै पाँच अध्याय कथा श्रवण, '
            'पञ्चामृत स्नान र सूजीको प्रसाद वितरण गरिने लोकप्रिय पारिवारिक पूजा हो।'
        ),
        'significance_en': (
            'Cultivates truthfulness, gratitude for family milestones, and community bonding '
            'as neighbors gather to listen to the Katha and receive Prasad.'
        ),
        'significance_ne': (
            'सत्यनिष्ठा, पारिवारिक कृतज्ञता र छरछिमेकबीच आत्मीय सद्भाव बढाउने पावन कथा अनुष्ठान।'
        ),
        'steps': [
            ('Sankalpa & Kalash Altar Setup', 'मण्डप सजावट र कलश स्थापना', 'Wrap cloth on four banana stems to form the altar and place the copper kalash.', 'केराको बोटको मण्डप बनाई तामाको कलश र गणेश स्थापना गरिन्छ।'),
            ('Shodashopachara Worship & Panchamrit', 'षोडशोपचार र पञ्चामृत स्नान', 'Offer five-nectar bath, tulsi leaves, garlands, lamps, and incense to Lord Vishnu.', 'तुलसीदल, पञ्चामृत, फूल र दियो-धूपद्वारा भगवानको पूजा गरिन्छ।'),
            ('Listening to Five Chapters of Katha', 'पाँच अध्याय कथा श्रवण', 'Priest reads all five chapters explaining the merits of truthfulness and devotion.', 'पुरोहितबाट पाँच अध्यायको सत्यनारायण कथा वाचन र श्रवण गरिन्छ।'),
            ('Aarti & Churun Prasad Distribution', 'आरती र चरुण प्रसाद वितरण', 'Wave oil lamps in collective aarti and serve semolina-banana prasad.', 'सामूहीक आरती पश्चात् पञ्चामृत र सूजीको प्रसाद सबैलाई बाँडिन्छ।'),
        ],
        'items': [
            ('Satyanarayan Complete Puja Kit', 'सत्यनारायण पूजा सम्पूर्ण सेट', '1 kit', True, PROD_SATYANARAYAN_KIT),
            ('Brass Akhanda Oil Lamp', 'पित्तलको अखण्ड दियो', '1 piece', True, PROD_BRASS_DIYO),
            ('Marigold Flower Garlands', 'ताजा फूलको माला', '2 garlands', True, PROD_MARIGOLD),
            ('Whole Akshata Rice Grains', 'अक्षता चामल', '500g', True, PROD_AKSHATA),
            ('Dry Fruits for Prasad Halwa', 'प्रसादको लागि ड्राई फ्रुट्स', '1 box', False, PROD_SAGUN_PACK),
            ('Camphor & Sandalwood Incense', 'कपुर र चन्दन धूप', '1 packet', False, PROD_CAMPHOR),
        ],
    },
    {
        'slug': 'shraddha',
        'category': 'ancestor',
        'tradition': 'hinduism',
        'name_en': 'Shraddha & Pitri Tarpan',
        'name_ne': 'श्राद्ध तथा पितृतर्पण',
        'timing_note_en': 'Annual lunar death anniversary (Tithi) & Sorha Shraddha',
        'timing_note_ne': 'वार्षिक पुण्यतिथि तथा सोह्र श्राद्ध पक्ष',
        'needs_pandit': True,
        'is_featured': False,
        'description_en': (
            'Shraddha pays reverent homage to departed parents and ancestors through Pitri '
            'Tarpan, Kusha grass rings, black sesame, and Pinda rice-ball offerings.'
        ),
        'description_ne': (
            'श्राद्ध तथा पितृतर्पण दिवंगत मातापिता र पितृहरूको स्मरण गर्दै कुश, कालो तिल, '
            'जल तर्पण र पिण्ड दान अर्पण गर्ने श्रद्धापूर्ण पितृकर्म हो।'
        ),
        'significance_en': (
            'Strengthens intergenerational gratitude and remembers ancestral sacrifices with '
            'humility, charity, and pure Sattvic food.'
        ),
        'significance_ne': (
            'पितृहरूप्रति कृतज्ञता प्रकट गर्दै सद्भाव, दान र सात्त्विक भोजनद्वारा पुर्खाको '
            'योगदान स्मरण गर्ने संस्कार।'
        ),
        'steps': [
            ('Morning Bath & Kusha Preparation', 'शुद्ध स्नान र कुश पवित्र', 'Wear clean unstitched dhoti and prepare rings from sacred kusha grass.', 'बिहान स्नान गरी शुद्ध वस्त्र लगाएर कुशको पवित्री तयार पारिन्छ।'),
            ('Tarpan with Black Sesame & Barley', 'कालो तिल र जौ सहित तर्पण', 'Pour water with black sesame and barley toward the south invoking three generations.', 'दक्षिण फर्किएर कालो तिल, जौ र जलद्वारा तीन पुस्ताका पितृलाई तर्पण दिइन्छ।'),
            ('Pinda Daan Offerings', 'पिण्ड दान विधि', 'Offer cooked barley-rice spheres (pinda) alongside incense and butter lamp.', 'पकाएको जौ-चामलको पिण्ड र धूप-बत्ती श्रद्धापूर्वक अर्पण गरिन्छ।'),
            ('Brahman Bhojan & Daan', 'सात्त्विक भोजन र दान', 'Serve pure sattvic meal and offer dakshina and essentials in memory of ancestors.', 'पुरोहित तथा कन्या वा गरिवलाई सात्त्विक भोजन र दान दिइन्छ।'),
        ],
        'items': [
            ('Barley (Jawa) & Sesame Seed Mix', 'पितृ कार्य जौ र तिल', '500g', True, PROD_SHRADDHA_KIT),
            ('Whole Akshata Rice (Unbroken)', 'पिण्डको अखण्ड चामल', '1 kg', True, PROD_AKSHATA),
            ('Copper Kalash & Panchapatra', 'तर्पण तामाको पात्र', '1 set', True, PROD_PANCHAPATRA),
            ('Sacred Kusha Grass & Thread', 'कुश र रक्षा सूत्र', '1 bundle', True, PROD_KUSHA_DUBO),
            ('Clay Diyo & Ghee Wick', 'माटोको दियो र बत्ती', '1 set', False, PROD_COTTON_BATTI),
        ],
    },
    {
        'slug': 'graha-shanti',
        'category': 'planetary',
        'tradition': 'hinduism',
        'name_en': 'Graha Shanti Puja',
        'name_ne': 'ग्रह शान्ति (नवग्रह) पूजा',
        'timing_note_en': 'Before major life transitions or based on birth horoscope',
        'timing_note_ne': 'जीवनको नयाँ चरण अघि वा चिना अनुसार आवश्यक समयमा',
        'needs_pandit': True,
        'is_featured': False,
        'description_en': (
            'Graha Shanti worships all nine celestial bodies (Navagraha) using colorful offerings, '
            'Navadhanya nine grains, sacred samidha wood, and Rudri/Vedic chanting.'
        ),
        'description_ne': (
            'ग्रह शान्ति पूजा नवग्रह (सूर्य, चन्द्र लगायत नौ ग्रह) को अनुकूलता र मानसिक '
            'शान्तिका लागि नवरत्न, नवधान्य र हवन सहित गरिने वैदिक अनुष्ठान हो।'
        ),
        'significance_en': (
            'Calms mental restlessness and seeks balance, clarity, and resilience during '
            'challenging planetary periods or big life shifts.'
        ),
        'significance_ne': (
            'मानसिक एकाग्रता, धैर्य र जीवनका उतारचढावमा सकारात्मक सन्तुलन र शान्ति प्रदान '
            'गर्ने आध्यात्मिक उपाय।'
        ),
        'steps': [
            ('Navagraha Mandala & Kalash Setup', 'नवग्रह मण्डल र कलश स्थापना', 'Arrange nine colored cloth squares with grains and consecrate a central kalash.', 'नौ रङ्गका कपडा र अन्नमा नवग्रह मण्डल र कलश स्थापना गरिन्छ।'),
            ('Individual Mantra Recitation (Japa)', 'नवग्रह मन्त्र जप', 'Priest chants specific mantras for Sun, Moon, Mars, Mercury, Jupiter, Venus, Saturn, Rahu, and Ketu.', 'सूर्यदेखि केतुसम्मका नौ ग्रहका वैदिक मन्त्र जप गरिन्छ।'),
            ('Nine-Wood (Samidha) Havan', 'नवसमिधा हवन', 'Offer nine specific sacred twigs dipped in ghee into the ceremonial homa fire.', 'अर्क, पलाश, खयर आदि नौ समिधा घ्यूमा डुबाई हवन गरिन्छ।'),
            ('Daan & Blessing Tika', 'नवग्रह दान र आशीर्वाद', 'Donate respective grains/cloths and receive protective raksha thread and tika.', 'नवधान्य र वस्त्र दान गरी रक्षा सूत्र र टीका लगाइन्छ।'),
        ],
        'items': [
            ('Mixed Grains & Barley Seeds', 'नवधान्य र जौ मिश्रण', '500g', True, PROD_JAMARA_BARLEY),
            ('Brass Oil Lamp (Akhanda Diyo)', 'अखण्ड दियो', '1 piece', True, PROD_BRASS_DIYO),
            ('Sacred Kalava Thread', 'नवग्रह रक्षा सूत्र', '2 rolls', True, PROD_KALAVA),
            ('Copper Kalash Set', 'तामाको कलश सेट', '1 set', True, PROD_KALASH),
            ('Pure Chandan & Loban Incense', 'चन्दन र लोबान धूप', '2 packets', True, PROD_INCENSE),
        ],
    },
    {
        'slug': 'havan-yagya',
        'category': 'havan_yagya',
        'tradition': 'hinduism',
        'name_en': 'Havan & Yagya Ceremony',
        'name_ne': 'हवन तथा यज्ञ अनुष्ठान',
        'timing_note_en': 'Auspicious dates for wellness, gratitude, or community harmony',
        'timing_note_ne': 'आरोग्य, कृतज्ञता वा सामूहिक कल्याणको शुभ दिन',
        'needs_pandit': True,
        'is_featured': False,
        'description_en': (
            'Havan and Yagya invoke Agni (sacred fire) with aromatic herbs, camphor, ghee, '
            'and Swaha oblations (Ahuti) to purify the atmosphere and mind.'
        ),
        'description_ne': (
            'हवन तथा यज्ञ पवित्र अग्निमा शुद्ध गाईको घ्यू, जडीबुटी युक्त चरु र स्वाहा उच्चारण '
            'सहित आहुति अर्पण गरी वातावरण र मन शुद्ध बनाउने अनुष्ठान हो।'
        ),
        'significance_en': (
            'Symbolizes selfless offering and environmental purification as fragrant smoke rises '
            'with prayers for universal well-being.'
        ),
        'significance_ne': (
            'निःस्वार्थ त्याग, वातावरण शुद्धीकरण र सर्वजन हितायको प्रार्थनाको महान् वैदिक '
            'परम्परा।'
        ),
        'steps': [
            ('Preparing the Havan Kund (Altar)', 'हवन कुण्ड सजावट', 'Draw lotus/swastik around the copper or earthen havan kund and arrange samidha.', 'हवन कुण्ड वरिपरि मण्डल र समिधाको काठ सजाइन्छ।'),
            ('Agni Sthapana (Igniting Sacred Fire)', 'अग्नि प्रज्वलन र आचमन', 'Light camphor carefully inside the kund while chanting Agni invocation hymns.', 'मन्त्रोच्चारणका साथ कपुरद्वारा पवित्र अग्नि प्रज्वलित गरिन्छ।'),
            ('108 Ahuti Oblations ("Swaha")', '१०८ आहुति अर्पण', 'Offer ghee and herbal havan samagri into the fire concluding each mantra with "Swaha".', 'प्रत्येक मन्त्रको अन्त्यमा स्वाहा भन्दै घ्यू र चरुको आहुति दिइन्छ।'),
            ('Purnahuti & Bhasma Tika', 'पूर्णाहुति र भस्म टीका', 'Offer final coconut/cloth Purnahuti and apply sacred ash (bibhuti) on forehead.', 'नरिवल सहित पूर्णाहुति गरी अग्नि विभूति निधारमा लगाइन्छ।'),
        ],
        'items': [
            ('Herbal Havan Samagri & Barley', 'हवन चरु र जौ-तिल', '1 kg', True, PROD_HAVAN_PACK),
            ('Chandan & Loban Aromatic Sticks', 'लोबान र चन्दन धूप', '2 packets', True, PROD_INCENSE),
            ('Clay Diyo Lamps & Cotton Wicks', 'माटोको दियो बत्ती', '1 set', True, PROD_COTTON_BATTI),
            ('Pure Cow Puja Ghee', 'शुद्ध गाईको घ्यू', '1 jar', True, PROD_COW_GHEE),
            ('Whole Akshata Rice Grains', 'अक्षता चामल', '500g', False, PROD_AKSHATA),
        ],
    },
    {
        'slug': 'gufa-bahra',
        'category': 'newar_buddhist',
        'tradition': 'buddhism',
        'name_en': 'Gufa / Bahra',
        'name_ne': 'गुफा राख्ने (बाह्रा तयेगु)',
        'timing_note_en': 'Before or around a young girl\'s transition into adolescence',
        'timing_note_ne': 'किशोरी अवस्थामा प्रवेश गर्ने बेला शुभ दिन हेरेर १२ दिन',
        'needs_pandit': True,
        'is_featured': False,
        'description_en': (
            'Gufa (Bahra Tayegu) is a gentle 12-day Newar rite of passage where a young girl '
            'rests in a quiet sunlit-free chamber cared for by sisters and mothers before greeting Surya.'
        ),
        'description_ne': (
            'बाह्रा (गुफा राख्ने) नेवार समुदायमा किशोरीलाई १२ दिनसम्म दिदीबहिनी र आमाको स्नेहपूर्ण '
            'हेरचाहमा राखी बाह्रौं दिन सूर्य दर्शन गराई बयस्क जीवनमा स्वागत गर्ने संस्कार हो।'
        ),
        'significance_en': (
            'Nurtures body positivity, sisterhood, and emotional readiness for adulthood, ending '
            'with bright celebration and symbolic marriage with the Sun (Surya).'
        ),
        'significance_ne': (
            'किशोरीलाई शारीरिक र मानसिक परिपक्वता, पारिवारिक माया र आत्मविश्वासका साथ नयाँ '
            'जीवन चरणमा स्वागत गर्ने सांस्कृतिक पर्व।'
        ),
        'steps': [
            ('Entering the Quiet Chamber', 'गुफा प्रवेश', 'Settle the girl in a comfortable room adorned with the Bahra Khyah guardian figure.', 'बाह्रा ख्याः चित्र र सफा बिस्तरा भएको शान्त कोठामा प्रवेश गराइन्छ।'),
            ('Twelve Days of Nourishing Rest', '१२ दिनको स्नेह र विश्राम', 'Female relatives bring nourishing meals, stories, and turmeric skincare each day.', 'दिदीबहिनी र आफन्त महिलाहरूले पोषिलो भोजन र बेसार-तेलको स्याहार गर्छन्।'),
            ('Final Bath & Traditional Attire', '१२ औं दिन स्नान र शृङ्गार', 'On the twelfth morning, bathe with pure water and dress in bright ceremonial sari/hakupatasi.', 'बाह्रौं दिन स्नान गरी परम्परागत रातो वस्त्र र गहनाले सजाइन्छ।'),
            ('Surya Darshan & Sagun', 'सूर्य दर्शन र सगुन', 'Offer water toward the morning sun via a mirror reflection, followed by Sagun feast.', 'ऐनामार्फत सूर्य दर्शन गरी परिवारजनबाट सगुन र आशीर्वाद लिइन्छ।'),
        ],
        'items': [
            ('Pure Sindoor & Abir Pack', 'सिन्दूर र अबिर', '1 packet', True, PROD_SINDOOR),
            ('Dry Fruits & Sagun Nourishing Box', 'सगुन ड्राई फ्रुट्स बक्स', '1 box', True, PROD_SAGUN_PACK),
            ('Marigold Flower Garland', 'सयपत्री फूलको माला', '2 garlands', True, PROD_MARIGOLD),
            ('Whole Akshata Rice Grains', 'अक्षता चामल', '500g', True, PROD_AKSHATA),
            ('Brass Oil Lamp (Sukunda Style)', 'पित्तलको दियो', '1 piece', False, PROD_BRASS_DIYO),
        ],
    },
]


class Command(BaseCommand):
    help = 'Idempotently seed 14 Traditional Nepali Life Rituals with steps and checklist items.'

    @transaction.atomic
    def handle(self, *args, **options):
        self.stdout.write('Seeding Traditional Nepali Life Rituals...')
        products_by_name = {
            p.name_en: p
            for p in Product.objects.select_related('shop').filter(
                is_available=True,
                shop__is_active=True,
                shop__is_verified=True,
            )
        }

        created_count = 0
        updated_count = 0
        linked_count = 0

        for entry in LIFE_RITUAL_SEEDS:
            ritual, created = LifeRitual.objects.update_or_create(
                slug=entry['slug'],
                defaults={
                    'category': entry['category'],
                    'tradition': entry['tradition'],
                    'name_en': entry['name_en'],
                    'name_ne': entry['name_ne'],
                    'timing_note_en': entry['timing_note_en'],
                    'timing_note_ne': entry['timing_note_ne'],
                    'description_en': entry['description_en'],
                    'description_ne': entry['description_ne'],
                    'significance_en': entry['significance_en'],
                    'significance_ne': entry['significance_ne'],
                    'needs_pandit': entry['needs_pandit'],
                    'is_featured': entry['is_featured'],
                },
            )
            if created:
                created_count += 1
            else:
                updated_count += 1

            step_orders = set()
            for idx, (t_en, t_ne, d_en, d_ne) in enumerate(entry['steps'], start=1):
                step_orders.add(idx)
                LifeRitualStep.objects.update_or_create(
                    ritual=ritual,
                    order=idx,
                    defaults={
                        'title_en': t_en,
                        'title_ne': t_ne,
                        'description_en': d_en,
                        'description_ne': d_ne,
                    },
                )
            ritual.steps.exclude(order__in=step_orders).delete()

            item_names = set()
            for item_name_en, item_name_ne, qty, is_essential, prod_name in entry['items']:
                item_names.add(item_name_en)
                linked_product = products_by_name.get(prod_name) if prod_name else None
                if linked_product:
                    linked_count += 1

                # Keep existing items deduplicated before update_or_create
                existing = list(
                    LifeRitualItem.objects.filter(ritual=ritual, name_en=item_name_en).order_by('id')
                )
                if len(existing) > 1:
                    LifeRitualItem.objects.filter(id__in=[e.id for e in existing[1:]]).delete()

                LifeRitualItem.objects.update_or_create(
                    ritual=ritual,
                    name_en=item_name_en,
                    defaults={
                        'name_ne': item_name_ne,
                        'quantity': qty,
                        'is_essential': is_essential,
                        'product': linked_product,
                    },
                )
            ritual.items.exclude(name_en__in=item_names).delete()

        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded {len(LIFE_RITUAL_SEEDS)} life rituals '
                f'({created_count} created, {updated_count} updated, '
                f'{linked_count} checklist items linked to verified products).'
            )
        )
