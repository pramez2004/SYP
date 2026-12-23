"""Publish reviewed festival editions without replacing installed history."""

import hashlib
import json
import re
from datetime import date

from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction

from apps.festivals.models import TRADITION_LABELS, Festival, PujaItem, RitualStep


# =============================================================================
# Partial 2083/2084 BS inventory. Tradition is a primary filter only.
# =============================================================================
# BS 2084 conversion remains provisional. Observance dates require annual review.
FESTIVAL_SEEDS = [
    # -------------------------------------------------------------------------
    # 1. HINDUISM (13)
    # -------------------------------------------------------------------------
    {
        'slug': 'janai-purnima',
        'tradition': 'hinduism',
        'name_en': 'Janai Purnima (Raksha Bandhan)',
        'name_ne': 'जनै पूर्णिमा (रक्षा बन्धन)',
        'date_start': date(2026, 8, 28),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 5,
        'bs_day': 12,
        'is_national_holiday': True,
        'is_featured': False,
        'description_en': (
            'Janai Purnima is the sacred thread festival on Shrawan-Bhadra full moon. '
            'Hindu men renew their sacred janai threads and families tie a protective doro wrist cord.'
        ),
        'description_ne': (
            'जनै पूर्णिमामा हिन्दू पुरुषहरू पवित्र जनै फेर्छन् र सबैले हातमा रक्षा सूत्र (डोरो) बाँध्छन्। '
            'यस दिन क्वाँटी खाने र गोसाइँकुण्ड स्नान गर्ने परम्परा छ।'
        ),
        'significance_en': (
            'Symbolizes spiritual renewal, protection through sacred vows, and sibling harmony; '
            'pilgrims trek to sacred alpine lakes including Gosaikunda.'
        ),
        'significance_ne': (
            'धार्मिक शुद्धता, रक्षा संकल्प र पारिवारिक सद्भावको प्रतीक पर्व। '
            'गोसाइँकुण्ड लगायत तीर्थस्थलमा विशेष मेला लाग्छ।'
        ),
        'rituals': [
            ('Sacred River or Morning Bath', 'बिहानी पवित्र स्नान', 'Bathe early before rituals for physical and spiritual purification.', 'पूजा अघि बिहानै पवित्र जलले स्नान गरी शुद्ध हुने।'),
            ('Changing the Sacred Thread (Janai)', 'नयाँ जनै धारण', 'Recite Gayatri Mantra and wear a newly consecrated sacred cotton thread.', 'गायत्री मन्त्र जप गर्दै पुरोहितबाट मन्त्रिएको नयाँ जनै लगाउने।'),
            ('Tying Raksha Bandhan (Doro)', 'रक्षा डोरो बाँध्ने', 'Have a priest or elder tie the yellow-red protective wrist thread.', 'पुरोहित वा मान्यजनको हातबाट नाडीमा पहेँलो-रातो डोरो बाँध्ने।'),
            ('Sharing Kwati Sprouted Soup', 'क्वाँटी खाने', 'Cook and share nine-bean sprouted kwati soup with family for monsoon vitality.', 'नौ थरी गेडागुडीको क्वाँटी पकाएर परिवारसँग खाने।'),
        ],
        'items': [
            ('Sacred Thread (Janai)', 'नयाँ जनै', '1 bundle', True),
            ('Protective Wrist Thread (Doro)', 'रक्षा डोरो', '1 bundle', True),
            ('Nine-Bean Mix (Kwati)', 'क्वाँटी गेडागुडी', '500g', True),
            ('Akshata & Tika', 'अक्षता र टीका', '1 packet', True),
            ('Incense Sticks (Agarbatti)', 'अगरबत्ती', '1 packet', False),
        ],
    },
    {
        'slug': 'gai-jatra',
        'tradition': 'hinduism',
        'name_en': 'Gai Jatra (Saparu)',
        'name_ne': 'गाईजात्रा (सापारु)',
        'date_start': date(2026, 8, 29),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 5,
        'bs_day': 13,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Gai Jatra honours family members who passed away during the past year through a '
            'sacred cow or dressed-child procession, blended with social satire and humour.'
        ),
        'description_ne': (
            'गाईजात्रा (सापारु) बितेको वर्ष दिवंगत भएका पितृहरूको सम्झना र सद्गतिको कामना गर्दै '
            'गाई वा झाँकी सहित नगर परिक्रमा गरेर मनाइने पर्व हो।'
        ),
        'significance_en': (
            'Helps grieving families find solace and shared community support while welcoming humour '
            'about the impermanence of life.'
        ),
        'significance_ne': (
            'शोकमा रहेका परिवारलाई सान्त्वना प्रदान गर्दै मृत्युको यथार्थलाई सहजतापूर्वक स्वीकार्न '
            'सामाजिक एकता जगाउने पर्व।'
        ),
        'rituals': [
            ('Morning Ancestor Shrine Prep', 'पितृ श्रद्धा पूजा', 'Clean the home entrance and prepare portraits and offerings for the departed soul.', 'दिवंगत पितृको तस्बिर सजाएर घरको मूलढोका सफा राखी पूजा गर्ने।'),
            ('Gai Procession (Saparu)', 'गाईजात्रा परिक्रमा', 'Join the morning procession with a decorated cow or costumed child carrying symbolic horns.', 'सजाइएको गाई वा बालबालिकालाई झाँकी बनाएर टोल परिक्रमा गराउने।'),
            ('Offering Fruits & Sweets to Participants', 'भक्तजनलाई प्रसाद वितरण', 'Distribute fruits, milk, and festive treats to procession participants along the route.', 'जात्रामा सहभागीहरूलाई बाटोमा फलफूल, दूध र मिठाई वितरण गर्ने।'),
        ],
        'items': [
            ('Symbolic Bamboo Frame & Decorations', 'बाँस र कागजी सजावट', '1 set', True),
            ('Marigold Flowers', 'सयपत्री फूल', '1 bundle', True),
            ('Seasonal Fruits & Sweets', 'फलफूल र मिठाई', '1 kg', True),
            ('Oil Lamp (Diyo)', 'दियो', '1 piece', False),
        ],
    },
    {
        'slug': 'krishna-janmashtami',
        'tradition': 'hinduism',
        'name_en': 'Shree Krishna Janmashtami',
        'name_ne': 'श्रीकृष्ण जन्माष्टमी',
        'date_start': date(2026, 9, 4),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 5,
        'bs_day': 19,
        'is_national_holiday': True,
        'is_featured': False,
        'description_en': (
            'Shree Krishna Janmashtami celebrates the midnight birth of Lord Krishna. '
            'Devotees fast, sing bhajans, and gather at Patan Krishna Mandir and temples nationwide.'
        ),
        'description_ne': (
            'श्रीकृष्ण जन्माष्टमी भगवान कृष्णको मध्यरातको जन्मदिवसको रूपमा मनाइन्छ। '
            'भक्तजनहरू व्रत बसी भजनकीर्तन गर्दै पाटनको कृष्ण मन्दिर लगायत मन्दिरहरूमा पूजा गर्छन्।'
        ),
        'significance_en': (
            'Honours righteousness (dharma), devotion, and the teachings of the Bhagavad Gita.'
        ),
        'significance_ne': (
            'सत्य, धर्म र श्रीमद्भगवद्गीताको ज्ञान तथा निष्काम भक्तिभावको स्मरण गराउने पर्व।'
        ),
        'rituals': [
            ('Daytime Fast & Purifying Bath', 'व्रत र स्नान', 'Observe a calm fast through the day after a purifying morning bath.', 'बिहान स्नान गरी दिनभर श्रीकृष्णको स्मरणमा सात्विक व्रत बस्ने।'),
            ('Cradle & Idol Decoration (Jhula)', 'कृष्ण झुला सजावट', 'Dress baby Krishna idol in yellow garments and decorate a small flower cradle.', 'बालकृष्णको मूर्तिलाई पहेँलो वस्त्र र फूलको पालना सजाउने।'),
            ('Midnight Birth Aarti & Bhajan', 'मध्यरात जन्म आरती', 'Chant bhajans and perform midnight Aarti welcoming Krishna birth at 12:00 AM.', 'मध्यरात १२ बजे शंखघण्ट बजाएर आरती र भजनकीर्तन गर्ने।'),
            ('Panchamrit & Makhan Offering', 'पञ्चामृत र माखन भोग', 'Offer panchamrit, butter, and tulsi leaves before breaking the fast.', 'तुलसीपत्र सहित पञ्चामृत, माखन र मिश्री चढाएर प्रसाद ग्रहण गर्ने।'),
        ],
        'items': [
            ('Fresh Butter & Sugar Candy (Makhan-Mishri)', 'माखन र मिश्री', '250g', True),
            ('Tulsi Leaves', 'तुलसी पत्र', '1 bunch', True),
            ('Milk & Curd for Panchamrit', 'पञ्चामृत सामग्री', '500ml', True),
            ('Marigold & Yellow Flowers', 'पहेँलो फूल', '1 bundle', True),
            ('Peacock Feather & Flute Decor', 'मयूरको प्वाँख', '1 piece', False),
        ],
    },
    {
        'slug': 'teej',
        'tradition': 'hinduism',
        'name_en': 'Haritalika Teej',
        'name_ne': 'हरितालिका तीज',
        'date_start': date(2026, 9, 14),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 5,
        'bs_day': 29,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Haritalika Teej is a vibrant festival celebrated by Nepali women with red saris, '
            'folksongs, temple prayers to Shiva and Parvati, and family Dar feasts.'
        ),
        'description_ne': (
            'तीज महिलाहरूको महान चाड हो जहाँ रातो साडी र शृङ्गारका साथ शिव-पार्वतीको पूजा, '
            'व्रत र तीजका लोकगीत-नृत्य गरिन्छ।'
        ),
        'significance_en': (
            'Celebrates devotion, sisterhood, marital harmony, and maternal family reunions.'
        ),
        'significance_ne': (
            'माइती र चेलीको भेटघाट, पारिवारिक सुखशान्ति तथा शिव-पार्वतीको अटल प्रेमको प्रतीक पर्व।'
        ),
        'rituals': [
            ('Dar Eve Feast', 'दर खाने', 'Gather with maternal family the night before to share rich traditional dishes.', 'अघिल्लो रात माइती र चेली जम्मा भएर मीठा परिकार (दर) खाने।'),
            ('Morning Bath & Red Attire', 'बिहानी स्नान र रातो शृङ्गार', 'Dress in red or green sari, bangles, and pote beads before visiting a temple.', 'बिहान स्नान गरी रातो साडी, चुरा र पोते लगाएर मन्दिर जाने।'),
            ('Shiva-Parvati Temple Worship', 'शिव-पार्वती पूजा', 'Offer bel leaves, flowers, and lamps at Pashupatinath or a local Shiva shrine.', 'पशुपतिनाथ वा नजिकको शिव मन्दिरमा बेलपत्र, फूल र दियो चढाउने।'),
            ('Rishi Panchami Cleansing (Post-Teej)', 'ऋषि पञ्चमी स्नान', 'Conclude the Teej cycle with ritual purification prayers two days later.', 'तीजको समापनमा सप्तऋषिको पूजा र स्नान विधि पूरा गर्ने।'),
        ],
        'items': [
            ('Bel Patra & Flowers', 'बेलपत्र र फूल', '1 bundle', True),
            ('Red Vermilion (Sindoor) & Pote', 'सिन्दुर र सौभाग्य सामग्री', '1 set', True),
            ('Brass Oil Lamp (Diyo)', 'दियो र बत्ती', '1 set', True),
            ('Seasonal Fruits', 'फलफूल', '1 kg', True),
            ('Incense Sticks', 'अगरबत्ती', '1 packet', False),
        ],
    },
    {
        'slug': 'indra-jatra',
        'tradition': 'hinduism',
        'name_en': 'Indra Jatra (Yenya)',
        'name_ne': 'इन्द्रजात्रा (येँयाः)',
        'date_start': date(2026, 9, 25),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 6,
        'bs_day': 9,
        'is_national_holiday': False,
        'is_featured': True,
        'description_en': (
            'Indra Jatra is Kathmandu Valley’s grand street festival featuring the Kumari living '
            'goddess chariot procession, Lakhey masked dances, and raising the Yosin pole at Basantapur.'
        ),
        'description_ne': (
            'इन्द्रजात्रा काठमाडौं उपत्यकाको प्रसिद्ध जात्रा हो, जसमा कुमारी, गणेश र भैरवको रथयात्रा, '
            'लाखे नाच र बसन्तपुरमा यःसिं (लिङ्गो) ठड्याइन्छ।'
        ),
        'significance_en': (
            'Thanks Indra, king of heaven and rain, for the monsoon harvest while honouring departed ancestors.'
        ),
        'significance_ne': (
            'वर्षाका देवता इन्द्रप्रति आभार प्रकट गर्दै सहकाल र समृद्धिको कामना गर्ने ऐतिहासिक पर्व।'
        ),
        'rituals': [
            ('Raising the Yosin Pole', 'यःसिं (लिङ्गो) ठड्याउने', 'Witness or pay respects at Hanuman Dhoka as the sacred ceremonial pole is raised.', 'हनुमानढोका दरबार क्षेत्रमा पवित्र यःसिं ठड्याउने विधिमा सहभागी हुने।'),
            ('Kumari, Ganesh & Bhairav Chariot Darshan', 'कुमारी रथ दर्शन', 'Watch the living goddess Kumari chariot procession through Kathmandu old quarters.', 'कुमारी, गणेश र भैरवको रथयात्रा दर्शन गरी फूल-अक्षता चढाउने।'),
            ('Lighting Dalucha & Samay Baji Offering', 'दलूचा बत्ती र समयबजी', 'Light clay oil lamps in the evening and share traditional Samay Baji feast.', 'साँझ दियो बाली परम्परागत समयबजी र प्रसाद ग्रहण गर्ने।'),
        ],
        'items': [
            ('Clay Oil Lamps (Diyo)', 'माटोको दियो', '5 pieces', True),
            ('Akshata & Vermilion', 'अक्षता र सिन्दुर', '1 packet', True),
            ('Marigold Flowers', 'सयपत्री फूल', '1 bundle', True),
            ('Samay Baji Platter Items', 'समयबजी सामग्री', '1 set', False),
        ],
    },
    {
        'slug': 'dashain',
        'tradition': 'hinduism',
        'name_en': 'Dashain',
        'name_ne': 'दशैँ',
        'date_start': date(2026, 10, 11),
        'date_end': date(2026, 10, 25),
        'bs_year': 2083,
        'bs_month': 6,
        'bs_day': 25,
        'bs_end_year': 2083,
        'bs_end_month': 7,
        'bs_end_day': 8,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Dashain is the longest and most auspicious festival in the Nepali calendar, '
            'celebrating the victory of Goddess Durga over Mahishasura.'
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
        'rituals': [
            ('Ghatasthapana', 'घटस्थापना', 'Plant jamara seeds in a holy vessel. This marks the beginning of Dashain.', 'जमरा रोप्ने। दशैँको सुरुवात।'),
            ('Fulpati', 'फूलपाती', 'The seventh day. Holy flowers and plants from Gorkha arrive at Hanuman Dhoka.', 'सातौं दिन। गोरखाबाट पवित्र फूलपाती ल्याइन्छ।'),
            ('Maha Astami', 'महा अष्टमी', 'The great eighth day. Animal sacrifices and goddess worship.', 'महान आठौं दिन। बलि र देवी पूजा।'),
            ('Maha Navami', 'महा नवमी', 'The ninth day. Worship of tools, vehicles, and instruments of livelihood.', 'नवौं दिन। औजार, सवारी र जीविकाका साधनको पूजा।'),
            ('Vijaya Dashami', 'विजया दशमी', 'The tenth day. Elders apply tika and jamara on the foreheads of younger family members.', 'दशौं दिन। ठूलाबडाले सानाहरूको निधारमा टीका र जमरा लगाइदिन्छन्।'),
        ],
        'items': [
            ('Tika (Vermilion)', 'टीका (सिन्दुर)', '1 packet', True),
            ('Jamara Seeds', 'जमरा बिउ', '1 bundle', True),
            ('Yogurt (Dahi)', 'दही', '500ml', True),
            ('Rice Grains (Akshata)', 'अक्षता (चामल)', '1 plate', True),
            ('Marigold Flowers', 'सयपत्री फूल', '1 bundle', True),
            ('Incense Sticks', 'अगरबत्ती', '1 packet', False),
            ('Holy Thread (Kalava)', 'कलावा (रातो धागो)', '1 roll', False),
        ],
    },
    {
        'slug': 'tihar',
        'tradition': 'hinduism',
        'name_en': 'Tihar (Deepawali)',
        'name_ne': 'तिहार (दीपावली)',
        'date_start': date(2026, 11, 7),
        'date_end': date(2026, 11, 11),
        'bs_year': 2083,
        'bs_month': 7,
        'bs_day': 21,
        'bs_end_year': 2083,
        'bs_end_month': 7,
        'bs_end_day': 25,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Tihar, the festival of lights, is a five-day celebration honouring '
            'crows, dogs, cows, oxen, and the bond between brothers and sisters.'
        ),
        'description_ne': (
            'तिहार बत्तीको पर्व हो, पाँच दिनसम्म काग, कुकुर, गाई, गोरु र '
            'दाजुभाइ-दिदीबहिनी बीचको सम्बन्धको उत्सव।'
        ),
        'significance_en': (
            'Houses are lit with oil lamps and marigold garlands; Lakshmi Puja invokes prosperity '
            'and Bhai Tika celebrates sibling affection.'
        ),
        'significance_ne': (
            'घरहरूमा दियो र सयपत्री माला सजाइन्छ। लक्ष्मी पूजाले समृद्धि र भाइटीकाले '
            'दाजुभाइ-दिदीबहिनीको स्नेह गाढा बनाउँछ।'
        ),
        'rituals': [
            ('Kaag & Kukur Tihar', 'काग र कुकुर तिहार', 'Feed crows and honour loyal dogs with marigold garlands and tika.', 'काग र कुकुरलाई माला, टीका र मीठो भोजन अर्पण गर्ने।'),
            ('Lakshmi Puja & Deepawali', 'लक्ष्मी पूजा र दीपावली', 'Clean the courtyard, draw footprint paths, light clay diyas, and worship Goddess Lakshmi.', 'घर सफा गरी दियो बालेर धनधान्यकी देवी लक्ष्मीको पूजा गर्ने।'),
            ('Govardhan & Mha Puja', 'गोवर्धन र म्ह पूजा', 'Honour oxen and perform Newari self-blessing Mha Puja around sacred mandalas.', 'गोरु पूजा र नेवार समुदायमा आत्मशुद्धिको म्ह पूजा गर्ने।'),
            ('Bhai Tika', 'भाइटीका', 'Sisters apply seven-colour tika and place makhamali garlands on brothers.', 'दिदीबहिनीले दाजुभाइलाई सप्तरङ्गी टीका र मखमली माला लगाइदिने।'),
        ],
        'items': [
            ('Clay Diyo (Oil Lamp)', 'माटोको दियो', '12 pieces', True),
            ('Marigold Garland', 'सयपत्री फूलको माला', '2 garlands', True),
            ('Bhai Masala', 'भाइमसला', '1 box', True),
            ('Seven-Colour Tika (Saptarangi)', 'सप्तरङ्गी टीका', '1 set', True),
            ('Makhamali Garland', 'मखमली माला', '1 piece', True),
        ],
    },
    {
        'slug': 'chhath',
        'tradition': 'hinduism',
        'name_en': 'Chhath Puja',
        'name_ne': 'छठ पूजा',
        'date_start': date(2026, 11, 15),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 7,
        'bs_day': 29,
        'is_national_holiday': True,
        'is_featured': False,
        'description_en': (
            'Chhath Puja is dedicated to the Sun God (Surya) and Chhathi Maiya. '
            'Devotees fast and offer arghya prayers at rivers and ponds during sunset and sunrise.'
        ),
        'description_ne': (
            'छठ पूजा सूर्य भगवान र छठी मैयालाई समर्पित छ। भक्तजनहरू व्रत बस्छन् '
            'र नदी तथा पोखरीमा सूर्यास्त र सूर्योदयमा अर्घ्य अर्पण गर्छन्।'
        ),
        'significance_en': (
            'Praying for the health, longevity, and prosperity of family members; celebrated widely '
            'across the Terai and Kathmandu riverbanks.'
        ),
        'significance_ne': (
            'परिवारको स्वास्थ्य, दीर्घायु र समृद्धिको कामना गरिने अत्यन्त निष्ठापूर्वक मनाइने पर्व।'
        ),
        'rituals': [
            ('Nahay Khay & Kharna', 'नहाय-खाय र खरना', 'Purify the home, bathe in clean water, and prepare sweet rice kheer before the fast.', 'पवित्र स्नान गरी सात्विक भोजन र खरनाको खीर प्रसाद बनाउने।'),
            ('Sandhya Arghya (Sunset Offering)', 'सन्ध्या अर्घ्य', 'Stand in river or pond water carrying bamboo baskets of thekua and fruits to offer to the setting sun.', 'बाँसको ढाकीमा ठेकुवा र फलफूल राखेर अस्ताउँदो सूर्यलाई अर्घ्य दिने।'),
            ('Usha Arghya (Sunrise Offering)', 'उषा अर्घ्य', 'Offer morning prayers and milk-water arghya to the rising sun and break the fast.', 'उदाउँदो सूर्यलाई अर्घ्य दिएर व्रत समापन र प्रसाद वितरण गर्ने।'),
        ],
        'items': [
            ('Bamboo Basket (Dala / Sup)', 'बाँसको डाला र सुप्पो', '1 set', True),
            ('Wheat Flour & Jaggery (Thekua)', 'ठेकुवा सामग्री', '1 kg', True),
            ('Sugarcane & Seasonal Fruits', 'उखु र मौसमी फलफूल', '1 bundle', True),
            ('Earthen Lamps & Incense', 'दियो र अगरबत्ती', '1 set', False),
        ],
    },
    {
        'slug': 'maghe-sankranti',
        'tradition': 'hinduism',
        'name_en': 'Maghe Sankranti (Makar Sankranti)',
        'name_ne': 'माघे संक्रान्ति',
        'date_start': date(2027, 1, 15),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 10,
        'bs_day': 1,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Maghe Sankranti marks the first day of Magh and the traditional '
            'passage of the Sun into Makar (Capricorn).'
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
        'rituals': [
            ('Dawn Holy Bath (Snan)', 'बिहानी पवित्र स्नान', 'Bathe early at a sacred river confluence such as Devghat or home using sesame seeds.', 'बिहान सबेरै देवघाट वा नजिकको नदीमा वा घरमै तिल हालेको जलले स्नान गर्ने।'),
            ('Surya Arghya & Sankranti Worship', 'सूर्य अर्घ्य र संक्रान्ति पूजा', 'Offer water and sesame to the rising Sun entering Capricorn for good health.', 'मकर राशिमा प्रवेश गरेका सूर्यदेवलाई अर्घ्य र तिल अर्पण गर्ने।'),
            ('Ghee, Chaku & Tarul Feast', 'घिउ, चाकु र तरुल भोज', 'Enjoy boiled yam (tarul), sweet potato, pure ghee, chaku, and sesame laddus.', 'उसिनेको तरुल, सखरखण्ड, घिउ, चाकु र तिलको लड्डु खाने।'),
            ('Elder Blessings', 'पारिवारिक भेटघाट र आशीर्वाद', 'Visit family elders and receive warm blessings for the coming months.', 'आफन्त भेला भई ठूलाबडाको हातबाट आशीर्वाद लिने।'),
        ],
        'items': [
            ('Sesame Seeds (Til)', 'तिल (कालो र सेतो)', '250g', True),
            ('Molasses (Chaku)', 'चाकु', '500g', True),
            ('Pure Cow Ghee', 'शुद्ध गाईको घिउ', '250ml', True),
            ('Yam (Tarul)', 'तरुल', '1 kg', True),
            ('Copper Kalash & Puja Plate', 'तामाको कलश र पूजा थाली', '1 set', False),
            ('Sweet Potato (Sakarkhanda)', 'सखरखण्ड', '500g', False),
            ('Spinach Greens (Palungo)', 'पालुङ्गोको साग', '1 bundle', False),
        ],
    },
    {
        'slug': 'saraswati-puja',
        'tradition': 'hinduism',
        'name_en': 'Saraswati Puja (Basanta Panchami)',
        'name_ne': 'सरस्वती पूजा / वसन्त पञ्चमी',
        'date_start': date(2027, 2, 11),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 10,
        'bs_day': 28,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Dedicated to Goddess Saraswati, deity of wisdom, music, and learning, '
            'Basanta Panchami welcomes spring across Nepal.'
        ),
        'description_ne': (
            'विद्या, संगीत र कलाकी देवी सरस्वतीको आराधना गर्दै मनाइने वसन्त '
            'पञ्चमीले नेपालमा वसन्त ऋतुको स्वागत गर्छ।'
        ),
        'significance_en': (
            'Students worship books and writing tools, and young children perform '
            'Akshyarambha to begin formal reading and writing.'
        ),
        'significance_ne': (
            'विद्यार्थीहरूले पुस्तक र कलमको पूजा गर्छन् र साना बालबालिकालाई '
            'अक्षरारम्भ गराइन्छ।'
        ),
        'rituals': [
            ('Morning Bath & Yellow Attire', 'बिहानी स्नान र पहेँलो वस्त्र', 'Wear yellow or bright clean clothes symbolizing spring and clarity.', 'बिहान स्नान गरी वसन्तको प्रतीक पहेँलो वस्त्र धारण गर्ने।'),
            ('Saraswati Altar Setup', 'सरस्वती कलश र प्रतिमा स्थापना', 'Arrange flowers, lamp, and an image of Goddess Saraswati facing east.', 'सफा आसनमा सरस्वतीको प्रतिमा, कलश, दियो र फूल सजाउने।'),
            ('Worship of Books & Instruments', 'पुस्तक, कलम र वाद्ययन्त्र पूजा', 'Place notebooks, pens, and musical instruments near the altar and offer yellow flowers.', 'किताब, कापी, कलम र बाजागाजा मण्डपमा राखेर पहेँलो फूल चढाउने।'),
            ('Akshyarambha Ceremony', 'बालबालिकाको अक्षरारम्भ', 'Guide young children to trace their first letters on a slate or rice tray.', 'साना नानीबाबुलाई पाटीमा चक वा चामलले पहिलो अक्षर लेखाउने।'),
        ],
        'items': [
            ('Yellow Marigold Flowers', 'पहेँलो सयपत्री फूल', '1 bundle', True),
            ('Slate & Chalk', 'पाटी र चक', '1 set', True),
            ('Red & Yellow Tika', 'रातो र पहेँलो टीका', '1 packet', True),
            ('Incense Sticks (Agarbatti)', 'अगरबत्ती', '1 packet', True),
            ('Seasonal Fruits', 'मौसमी फलफूल', '1 kg', False),
        ],
    },
    {
        'slug': 'maha-shivaratri',
        'tradition': 'hinduism',
        'name_en': 'Maha Shivaratri',
        'name_ne': 'महाशिवरात्रि',
        'date_start': date(2027, 3, 6),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 11,
        'bs_day': 22,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Maha Shivaratri is the great night of Lord Shiva. Devotees fast, '
            'stay awake chanting prayers, and visit Pashupatinath and Shiva temples.'
        ),
        'description_ne': (
            'महाशिवरात्रि भगवान शिवको महान रात हो। भक्तजनहरू व्रत बस्छन्, '
            'रातभर जागा रहन्छन्, र पशुपतिनाथ लगायत शिवालय दर्शन गर्छन्।'
        ),
        'significance_en': (
            'Honours spiritual awakening and overcomes darkness and ignorance through devotion.'
        ),
        'significance_ne': (
            'अन्धकार र अज्ञानतामाथि आध्यात्मिक जागरण तथा शिवभक्तिको विजय मनाउने पर्व।'
        ),
        'rituals': [
            ('Early Bath & Fast Sankalpa', 'बिहानी स्नान र व्रत संकल्प', 'Bathe at dawn and resolve to observe a day-long fast in devotion to Shiva.', 'बिहान स्नान गरी शिवरात्रिको व्रत र पूजाको संकल्प गर्ने।'),
            ('Abhishek & Bel Patra Offering', 'जलाभिषेक र बेलपत्र अर्पण', 'Pour water, milk, and offer bel leaves on the Shiva Lingam.', 'शिवलिङ्गमा जल, दूध, पञ्चामृत र बेलपत्र चढाउने।'),
            ('Night Vigil & Sacred Bonfire (Dhuni)', 'रात्रि जागरण र धुनी', 'Stay awake through four night watches (prahars) reciting Om Namah Shivaya.', 'रातभर धुनी बालेर चार प्रहरमा शिव पूजा र भजन गर्ने।'),
        ],
        'items': [
            ('Bel Patra Leaves', 'बेलपत्र', '1 bunch', True),
            ('Raw Cow Milk & Water', 'काँचो दूध र जल', '500ml', True),
            ('Dhatura & White Flowers', 'सेतो फूल र धतुरो', '1 bunch', True),
            ('Incense & Camphor', 'कपुर र अगरबत्ती', '1 set', True),
            ('Sweet Offerings (Prasad)', 'प्रसाद मिठाई', '250g', False),
        ],
    },
    {
        'slug': 'holi',
        'tradition': 'hinduism',
        'name_en': 'Holi (Fagu Purnima)',
        'name_ne': 'होली (फागु पूर्णिमा)',
        'date_start': date(2027, 3, 21),
        'date_end': date(2027, 3, 22),
        'bs_year': 2083,
        'bs_month': 12,
        'bs_day': 7,
        'bs_end_year': 2083,
        'bs_end_month': 12,
        'bs_end_day': 8,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Holi, the festival of colours, celebrates spring and goodwill; observed on Falgun '
            'Purnima in the hills (Mar 21) and the following day across the Terai (Mar 22).'
        ),
        'description_ne': (
            'होली (फागु पूर्णिमा) रंग र सद्भावको पर्व हो। पहाडी जिल्लामा चैत ७ गते र '
            'तराईका जिल्लामा चैत ८ गते हर्षोल्लासका साथ मनाइन्छ।'
        ),
        'significance_en': (
            'Marks the arrival of spring and the triumph of faith and truth through the legend of Prahlad.'
        ),
        'significance_ne': (
            'वसन्तको आगमन, प्रेम, सद्भाव र भक्त प्रह्लादको सत्यमाथिको विजय मनाउने पर्व।'
        ),
        'rituals': [
            ('Holika Dahan (Evening Bonfire)', 'चिर दहन / होलिका दहन', 'Burn the ceremonial bonfire on the eve of Holi symbolising destruction of negativity.', 'अघिल्लो साँझ चिर दहन गरी नकारात्मकता अन्त्यको प्रार्थना गर्ने।'),
            ('Applying Abir & Colours with Elders', 'अबिर र रंग लगाउने', 'Apply safe dry abir to family and friends as a gesture of joy and harmony.', 'ठूलाबडा र साथीभाइसँग सुखद र सुरक्षित अबिर-रंग खेल्ने।'),
            ('Festive Sweets & Community Music', 'मिठाई र फागु गीत', 'Share gujiya, lassi, and traditional Fagu songs with neighbours.', 'मालपुवा, गुजिया र परम्परागत फागु गीतसँगै खुसी साटासाट गर्ने।'),
        ],
        'items': [
            ('Natural Abir & Gulal Colours', 'प्राकृतिक अबिर र रंग', '4 packets', True),
            ('Coconut Oil for Skin Protection', 'नरिवलको तेल', '1 bottle', True),
            ('Sweets & Malpua / Gujiya', 'मालपुवा र मिठाई', '500g', False),
            ('Incense & Tika', 'अगरबत्ती र टीका', '1 set', False),
        ],
    },
    {
        'slug': 'bisket-jatra',
        'tradition': 'hinduism',
        'name_en': 'Bisket Jatra (Nepali New Year)',
        'name_ne': 'बिस्केट जात्रा (नयाँ वर्ष २०८४)',
        'date_start': date(2027, 4, 14),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 1,
        'bs_day': 1,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Nepali New Year 2084 BS (Baisakh 1) coincides with Bhaktapur and Thimi’s ancient '
            'Bisket Jatra chariot tug-of-war, lingam pole raising, and Sindoor Jatra.'
        ),
        'description_ne': (
            'नेपाली नयाँ वर्ष २०८४ वैशाख १ गतेका दिन भक्तपुर र मध्यपुर थिमिमा भव्य रथ तान्ने, '
            'लिङ्गो ढाल्ने र सिन्दुर जात्रा सहित बिस्केट जात्रा मनाइन्छ।'
        ),
        'significance_en': (
            'Welcomes the Bikram Sambat New Year with blessings for health, peace, and collective resilience.'
        ),
        'significance_ne': (
            'नयाँ वर्ष २०८४ को स्वागत गर्दै सुख, शान्ति र सामुदायिक एकताको कामना गर्ने पर्व।'
        ),
        'rituals': [
            ('New Year Morning Shrine Visit', 'नयाँ वर्ष मन्दिर दर्शन', 'Visit Bhairabnath, Taleju, or a neighbourhood shrine at dawn on Baisakh 1.', 'वैशाख १ गते बिहान भैरवनाथ, तलेजु वा स्थानीय मन्दिर दर्शन गर्ने।'),
            ('Chariot & Yosin Pole Tradition', 'रथ र लिङ्गो जात्रा', 'Attend the Bhaktapur Bhairab-Bhadrakali chariot festival and celebratory Sindoor throwing.', 'भक्तपुरमा रथ र थिमिमा सिन्दुर जात्राको उत्सवमा सहभागी हुने।'),
            ('Greeting Family for New Year 2084', 'नयाँ वर्षको शुभकामना आदानप्रदान', 'Exchange New Year wishes and share a festive family meal.', 'परिवार र आफन्तजनसँग नयाँ वर्ष २०८४ को शुभकामना र भोज मनाउने।'),
        ],
        'items': [
            ('Vermilion Powder (Sindoor)', 'सिन्दुर (जात्रा र टीका)', '2 packets', True),
            ('Marigold Garlands', 'सयपत्री माला', '2 garlands', True),
            ('Akshata & Oil Lamp', 'अक्षता र दियो', '1 set', True),
            ('New Year Sweets', 'नयाँ वर्ष मिठाई', '500g', False),
        ],
    },

    # -------------------------------------------------------------------------
    # 2. BUDDHISM (4)
    # -------------------------------------------------------------------------
    {
        'slug': 'tamu-lhosar',
        'tradition': 'buddhism',
        'name_en': 'Tamu Lhosar',
        'name_ne': 'तमु ल्होसार',
        'date_start': date(2026, 12, 30),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 9,
        'bs_day': 15,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Tamu Lhosar marks the Gurung New Year and the transition of the annual animal cycle '
            '(Lho) observed on Paush 15 across Gandaki and Kathmandu communities.'
        ),
        'description_ne': (
            'तमु ल्होसार गुरुङ समुदायको नयाँ वर्ष र ल्हो (वर्ग) फेरिने महान पर्व हो, जुन पुस १५ गते '
            'सांस्कृतिक नृत्य, गम्बा पूजा र पारिवारिक भेटघाटका साथ मनाइन्छ।'
        ),
        'significance_en': (
            'Honours Gurung heritage, ancestral blessings, and gratitude for seasonal renewal.'
        ),
        'significance_ne': (
            'गुरुङ भाषा, संस्कृति, भेषभूषा र पितृ-आशीर्वादको संरक्षण तथा नयाँ वर्षको स्वागत गर्ने पर्व।'
        ),
        'rituals': [
            ('Morning Cleansing & Traditional Dress', 'बिहानी स्नान र परम्परागत भेषभूषा', 'Wear traditional Gurung attire (Bhangra, Ghalek) and clean the home altar.', 'बिहान घर सरसफाइ गरी परम्परागत भेषभूषा भाङ्ग्रा-घलेक लगाउने।'),
            ('Gumba Prayer & Rupa Thread Blessing', 'गुम्बा पूजा र रुपा धागो', 'Visit a Buddhist monastery for prayers and receive blessed protective threads from Lamas.', 'बौद्ध गुम्बामा गई लामाबाट पूजा गरी रक्षा धागो (रुपा) र आशीर्वाद लिने।'),
            ('Festive Syai Syai & Khapse Feast', 'स्यै स्यै र खाप्से भोज', 'Share sel roti, meat curries, khapse pastries, and traditional Sorathi-Kauda dances.', 'सोरठी-कौडा नृत्यसँगै सेलरोटी, खाप्से र पारिवारिक भोज मनाउने।'),
        ],
        'items': [
            ('White Silk Scarf (Khada)', 'सेतो खादा', '1 piece', True),
            ('Butter Lamps (Diyo)', 'घिउको बत्ती', '5 pieces', True),
            ('Tibetan Incense Sticks', 'धूप (अगरबत्ती)', '1 bundle', True),
            ('Khapse & Festive Fruits', 'खाप्से र फलफूल', '1 kg', False),
        ],
    },
    {
        'slug': 'sonam-lhosar',
        'tradition': 'buddhism',
        'name_en': 'Sonam Lhosar',
        'name_ne': 'सोनाम ल्होसार',
        'date_start': date(2027, 2, 7),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 10,
        'bs_day': 24,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Sonam Lhosar is the New Year festival of the Tamang and Hyolmo communities, '
            'celebrated on Magh Shukla Pratipada with Damphu music and monastery prayers.'
        ),
        'description_ne': (
            'सोनाम ल्होसार तामाङ समुदायको मुख्य नयाँ वर्ष पर्व हो। माघ शुक्ल प्रतिपदामा '
            'डम्फु, सेलो गीत, खाप्से र गुम्बा पूजासहित यो पर्व मनाइन्छ।'
        ),
        'significance_en': (
            'Celebrates the arrival of a new lunar year, harmony with nature, and Tamang cultural identity.'
        ),
        'significance_ne': (
            'तामाङ समुदायको सांस्कृतिक पहिचान, भ्रातृत्व र नयाँ चन्द्र वर्षको मंगलकामना गर्ने पर्व।'
        ),
        'rituals': [
            ('Home Altar & Torma Offering', 'घर पूजा र तोर्मा अर्पण', 'Clean the home and place water bowls, butter lamps, and prayer flags.', 'घरमा सफा गरी पूजाकोठामा दियो, जल र धजा-पताका सजाउने।'),
            ('Monastery Prayers & Khada Exchange', 'गुम्बा दर्शन र खादा आदानप्रदान', 'Offer white khadas to Lamas and elders for longevity and wisdom.', 'गुम्बामा लामा र ठूलाबडासँग खादा साटासाट गरी आशीर्वाद लिने।'),
            ('Damphu & Tamang Selo Celebration', 'डम्फु र तामाङ सेलो', 'Celebrate outdoors with Damphu drums, Tamang Selo songs, and khapse treats.', 'टोल-चोकमा डम्फु र सेलो भाकामा नाचगान गर्दै खाप्से बाँड्ने।'),
        ],
        'items': [
            ('White Silk Khada', 'खादा', '2 pieces', True),
            ('Butter Lamp & Oil', 'दियो र घिउ', '1 set', True),
            ('Juniper & Monastery Incense', 'धूप', '1 bundle', True),
            ('Khapse & Sweet Aluchi / Fruits', 'खाप्से र फलफूल', '500g', False),
        ],
    },
    {
        'slug': 'gyalpo-lhosar',
        'tradition': 'buddhism',
        'name_en': 'Gyalpo Lhosar',
        'name_ne': 'ग्याल्पो ल्होसार',
        'date_start': date(2027, 3, 9),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 11,
        'bs_day': 25,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Gyalpo Lhosar is the Tibetan/Sherpa/Bhote New Year observed on Falgun Shukla '
            'Pratipada with guthuk soup, khapse pastries, and stupa prayer flag renewals.'
        ),
        'description_ne': (
            'ग्याल्पो ल्होसार शेर्पा, भोटे र हिमाली बौद्ध समुदायको नयाँ वर्ष हो। '
            'गुथुक सुप, खाप्से, लुङदार फेरबदल र स्तूप पूजाका साथ मनाइन्छ।'
        ),
        'significance_en': (
            'Welcomes renewal, purifies misfortune before the new year, and invokes peace for all beings.'
        ),
        'significance_ne': (
            'पुराना विघ्नबाधा हटाई नयाँ वर्षमा सुख-शान्ति र सर्वप्राणी कल्याणको कामना गर्ने पर्व।'
        ),
        'rituals': [
            ('Guthuk Soup Night (Eve of Lhosar)', 'अघिल्लो साँझ गुथुक खाने', 'Share nine-ingredient guthuk noodle soup with symbolic dough fortunes on the eve.', 'अघिल्लो रात नौ थरी सामग्रीको गुथुक खाँदै रमाइलो र शुद्धीकरण गर्ने।'),
            ('Changing Lungdar Prayer Flags', 'लुङदार (प्रार्थना झण्डा) फेर्ने', 'Hang fresh colourful prayer flags on rooftops and nearby hills on New Year morning.', 'नयाँ वर्षको बिहान घरको छत र डाँडामा नयाँ लुङदार झण्डा टाँग्ने।'),
            ('Boudhanath / Monastery Offerings', 'बौद्ध वा गुम्बा दर्शन', 'Offer tsampa (roasted barley flour), khapse, butter lamps, and khadas at a stupa.', 'गुम्बा वा स्तूपमा सातु (चम्पा), खाप्से, दियो र खादा अर्पण गर्ने।'),
        ],
        'items': [
            ('Prayer Flags (Lungdar)', 'लुङदार झण्डा', '1 string', True),
            ('Roasted Barley Flour (Tsampa)', 'सातु (चम्पा)', '500g', True),
            ('Butter Lamps & Khada', 'दियो र खादा', '1 set', True),
            ('Guthuk & Khapse Ingredients', 'गुथुक र खाप्से सामग्री', '1 set', False),
        ],
    },
    {
        'slug': 'buddha-jayanti-2027',
        'tradition': 'buddhism',
        'name_en': 'Buddha Jayanti',
        'name_ne': 'बुद्ध जयन्ती',
        'date_start': date(2027, 5, 20),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 2,
        'bs_day': 6,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Buddha Jayanti commemorates the birth, enlightenment, and Mahaparinirvana '
            'of Siddhartha Gautama on Baisakh Purnima at Lumbini, Swayambhunath, and Boudhanath.'
        ),
        'description_ne': (
            'बुद्ध जयन्ती वैशाख पूर्णिमाका दिन भगवान बुद्धको जन्म, बुद्धत्व प्राप्ति र '
            'महापरिनिर्वाणको स्मरणमा लुम्बिनी, स्वयम्भू र बौद्धनाथमा विशेष पूजा गरी मनाइन्छ।'
        ),
        'significance_en': (
            'Devotees light butter lamps, circumambulate stupas, chant prayers for peace '
            'and compassion, and practise generosity.'
        ),
        'significance_ne': (
            'भक्तजनहरूले दियो बाली स्तूप परिक्रमा गर्छन्, शान्ति र करुणाको प्रार्थना गर्दै दानपुण्य गर्छन्।'
        ),
        'rituals': [
            ('Morning Prayer & Five Precepts', 'बिहानी प्रार्थना र पञ्चशील ग्रहण', 'Observe peaceful contemplation and recite the Panchashila precepts.', 'शान्त मनले पञ्चशील र बुद्ध वचनको स्मरण गर्ने।'),
            ('Lighting Butter Lamps (Diyo)', 'घिउका बत्ती बाल्ने', 'Light pure butter or oil lamps symbolising wisdom dispelling darkness.', 'अज्ञानताको अन्धकार हटाउन घिउका दियो बाल्ने।'),
            ('Stupa & Monastery Circumambulation', 'स्तूप परिक्रमा (कोरा)', 'Visit Lumbini, Swayambhunath, Boudhanath, or a local bihar and walk clockwise around the stupa.', 'लुम्बिनी, स्वयम्भू वा नजिकको स्तूपको परिक्रमा गर्ने।'),
            ('Charity & Compassion Offerings', 'दान र करुणा सेवा', 'Offer food, fruits, and khada scarves while practising kindness to all beings.', 'खादा अर्पण गर्दै दिनदुःखी र प्राणीहरूप्रति दान-सेवा गर्ने।'),
        ],
        'items': [
            ('Butter Lamps (Diyo)', 'घिउका बत्ती (दियो)', '12 pieces', True),
            ('White Silk Scarf (Khada)', 'सेतो खादा', '1 piece', True),
            ('Incense Sticks (Agarbatti)', 'धूप (अगरबत्ती)', '1 bundle', True),
            ('Fresh White & Yellow Flowers', 'ताजा फूल', '1 bundle', True),
            ('Assorted Fruits', 'फलफूल', '1 kg', False),
        ],
    },

    # -------------------------------------------------------------------------
    # 3. ISLAM (2 — subject to moon sighting)
    # -------------------------------------------------------------------------
    {
        'slug': 'eid-al-fitr',
        'tradition': 'islam',
        'name_en': 'Eid al-Fitr',
        'name_ne': 'ईद उल फित्र',
        'date_start': date(2027, 3, 9),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 11,
        'bs_day': 25,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Eid al-Fitr marks the joyful end of the holy fasting month of Ramadan with '
            'congregational morning prayers, charity (Zakat al-Fitr), and sweet vermicelli feasts. '
            'Exact date is subject to moon sighting.'
        ),
        'description_ne': (
            'ईद उल फित्र पवित्र रमजान महिनाको समापनमा सामूहिक नमाज, दान (जकात उल फित्र) र '
            'सेवइँ लगायत परिकार साटेर मनाइने पर्व हो। (चन्द्र दर्शन अनुसार मिति परिवर्तन हुन सक्ने।)'
        ),
        'significance_en': (
            'Celebrates gratitude, spiritual discipline after Ramadan, forgiveness, and sharing '
            'blessings with those in need.'
        ),
        'significance_ne': (
            'रमजानपछिको आध्यात्मिक कृतज्ञता, क्षमा, भाइचारा र गरिब-असहायसँग खुसी बाँड्ने पर्व।'
        ),
        'rituals': [
            ('Offering Zakat al-Fitr (Charity)', 'जकात उल फित्र (दान)', 'Give obligatory charity before morning prayer so every household can join the feast.', 'ईदको नमाज अघि नै खाँचोमा परेकाहरूलाई अनिवार्य दान (फित्रा) अर्पण गर्ने।'),
            ('Ghusl, New Attire & Eidgah Prayer', 'स्नान, नयाँ कपडा र ईद नमाज', 'Bathe, wear clean clothes, and attend special Eid congregation prayer at a mosque or Eidgah.', 'स्नान गरी सफा लुगा लगाएर मस्जिद वा ईदगाहमा सामूहिक ईदको नमाज पढ्ने।'),
            ('Eid Mubarak & Sweet Sewaiyan Feast', 'ईद मुबारक र सेवइँ भोज', 'Embrace family and neighbours with Eid Mubarak greetings and share sweet vermicelli.', 'आफन्त र छिमेकीसँग ईद मुबारक साट्दै मीठो सेवइँ र बिरयानी खाने।'),
        ],
        'items': [
            ('Vermicelli (Sewaiyan)', 'सेवइँ', '500g', True),
            ('Medjool Dates (Khajoor)', 'खजुर', '500g', True),
            ('Milk, Sugar & Almonds / Dry Fruits', 'दूध र काजु-बदाम', '1 set', True),
            ('Attar (Non-alcoholic Perfume)', 'अत्तर', '1 bottle', False),
        ],
    },
    {
        'slug': 'eid-al-adha',
        'tradition': 'islam',
        'name_en': 'Eid al-Adha (Bakra Eid)',
        'name_ne': 'बकर ईद (ईद उल अजहा)',
        'date_start': date(2027, 5, 16),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 2,
        'bs_day': 2,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Eid al-Adha honours Prophet Ibrahim’s devotion and obedience through morning prayers '
            'and charitable Qurbani sharing among family, neighbours, and the needy. '
            'Exact date is subject to moon sighting.'
        ),
        'description_ne': (
            'बकर ईद (ईद उल अजहा) पैगम्बर इब्राहिमको त्याग र समर्पणको सम्झनामा सामूहिक नमाज र '
            'दान-कुर्बानी साटेर मनाइने पर्व हो। (चन्द्र दर्शन अनुसार मिति परिवर्तन हुन सक्ने।)'
        ),
        'significance_en': (
            'Emphasises humility, sacrifice, charity, and caring equally for kin and the wider community.'
        ),
        'significance_ne': (
            'त्याग, विनयशीलता, दान र समाजका हरेक वर्गसँग समान रूपले खुसी साट्ने पर्व।'
        ),
        'rituals': [
            ('Morning Bath & Takbir', 'बिहानी स्नान र तकबिर', 'Take a purifying bath and recite Takbir al-Tashreeq en route to morning prayer.', 'बिहान स्नान गरी नमाजका लागि जाँदा तकबिर वाचन गर्ने।'),
            ('Congregational Eid Prayer', 'सामूहिक ईद नमाज', 'Gather at the local masjid or Eidgah for two-rakat Eid al-Adha prayers and sermon.', 'मस्जिद वा ईदगाहमा सामूहिक नमाज र खुत्बा (प्रवचन) सुन्ने।'),
            ('Qurbani & Three-Part Charitable Sharing', 'कुर्बानी र तीन भाग वितरण', 'Divide festive offerings into three parts: one for the needy, one for neighbours, and one for family.', 'भोजन सामग्री तीन भागमा बाँडी गरिब, छिमेकी र परिवारमा समान वितरण गर्ने।'),
        ],
        'items': [
            ('Dates & Dry Fruits', 'खजुर र मेवा', '500g', True),
            ('Basmati Rice & Whole Spices', 'बासमती चामल र मसला', '2 kg', True),
            ('Clean Prayer Mat (Janamaz)', 'जायनमाज (नमाज ओछ्यान)', '1 piece', True),
            ('Sweets for Neighbours', 'छिमेकीका लागि मिठाई', '500g', False),
        ],
    },

    # -------------------------------------------------------------------------
    # 4. KIRAT (3)
    # -------------------------------------------------------------------------
    {
        'slug': 'sakela-udhauli',
        'tradition': 'kirat',
        'name_en': 'Sakela Udhauli & Chasok Tangnam',
        'name_ne': 'साकेला उधौली र चासोक तङ्नाम',
        'date_start': date(2026, 12, 24),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 9,
        'bs_day': 9,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Sakela Udhauli (Rai) and Chasok Tangnam (Limbu) are the Kirat winter harvest '
            'thanksgiving festivals observed on Mangsir-Poush full moon with Sakela Sili and Kelang dances.'
        ),
        'description_ne': (
            'किरात समुदायले नयाँ अन्नबाली भित्र्याएको उपलक्ष्यमा राई समुदायले साकेला उधौली र '
            'लिम्बु समुदायले चासोक तङ्नाम मनाउँदै प्रकृति र पितृलाई नवान्न चढाउँछन्।'
        ),
        'significance_en': (
            'Expresses deep gratitude to nature, Sumnima-Paruhang / Tagera Ningwaphuma, and ancestors '
            'for an abundant harvest and seasonal migration warmth.'
        ),
        'significance_ne': (
            'सुम्निमा-पारुहाङ र तागेरा निङ्वाफुमा तथा पितृहरूप्रति अन्नबालीको कृतज्ञता व्यक्त गर्ने पर्व।'
        ),
        'rituals': [
            ('First-Harvest Offering (Chasok / Noagi)', 'नवान्न (चासोक / न्वागी) अर्पण', 'Offer newly harvested rice, ginger, and traditional brew at the family hearth and ancestors.', 'नयाँ धानको चामल, अदुवा र पेय चूलो र पितृथानमा चढाउने।'),
            ('Nakchhong / Phedangma Prayer', 'नाक्छोङ वा फेदाङमा पूजा', 'Gather at Sakela Than or Mangenna site for sacred earth and ancestor chants.', 'साकेला थानमा जम्मा भई भूमि र पितृ पूजा विधि पूरा गर्ने।'),
            ('Sakela Sili & Chyabrung Circle Dance', 'साकेला सिली र च्याब्रुङ नृत्य', 'Dance in wide communal circles with Dhol, Jhyamta cymbals, and Chyabrung drums.', 'ढोल, झ्याम्टा र च्याब्रुङको तालमा साकेला सिली र केलाङ नाच्ने।'),
        ],
        'items': [
            ('Newly Harvested Rice Grains', 'नयाँ धानको चामल (नवान्न)', '1 kg', True),
            ('Fresh Ginger (Aduwa)', 'अदुवा', '250g', True),
            ('Banana Leaves for Offering', 'केराको पात', '1 bundle', True),
            ('Millet & Traditional Brew Items', 'कोदो र प्रसाद सामग्री', '1 set', False),
        ],
    },
    {
        'slug': 'yele-sambat',
        'tradition': 'kirat',
        'name_en': 'Yele Sambat (Kirat New Year)',
        'name_ne': 'येले सम्वत् (किरात नयाँ वर्ष)',
        'date_start': date(2027, 1, 15),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 10,
        'bs_day': 1,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Yele Sambat marks the Kirat New Year (observed on Magh 1) commemorating King Yalambar '
            'and Kirat civilization across eastern Nepal and Kathmandu.'
        ),
        'description_ne': (
            'येले सम्वत् माघ १ गते प्रथम किरात राजा यलम्बरको स्मरणमा मनाइने किरात नयाँ वर्ष पर्व हो।'
        ),
        'significance_en': (
            'Celebrates Kirat history, community renewal, and prayers for harmony in the new era year.'
        ),
        'significance_ne': (
            'किरात इतिहास, यलम्बर विरासत र नयाँ वर्षको शुभकामना साटासाट गर्ने सांस्कृतिक पर्व।'
        ),
        'rituals': [
            ('Morning Hearth Worship', 'चूलो र कुलपूजा', 'Light lamps at the home hearth and remember ancestral lineage at dawn.', 'बिहान घरको चूलोमा दियो बालेर पुर्खाको स्मरण गर्ने।'),
            ('Paying Tribute at Yalambar Statues / Kirat Manghim', 'माङहिम र यलम्बर प्रतिमा दर्शन', 'Gather at Kirat Manghim or community halls to mark the Yele era change.', 'किरात माङहिम वा सामुदायिक भवनमा भेला भई नयाँ सम्वत् मनाउने।'),
            ('Traditional Meal & Cultural Gathering', 'पारिवारिक भोज र शुभकामना', 'Share tarul yams, traditional Kirat dishes, and New Year greetings.', 'तरुल र परम्परागत परिकार खाँदै नयाँ वर्षको शुभकामना आदानप्रदान गर्ने।'),
        ],
        'items': [
            ('Fresh Ginger & Rice Grains', 'अदुवा र चामल', '1 set', True),
            ('Oil Lamp & Titepati Mugwort', 'दियो र तीतेपाती', '1 bunch', True),
            ('Yam (Tarul)', 'तरुल', '1 kg', True),
        ],
    },
    {
        'slug': 'sakela-ubhauli',
        'tradition': 'kirat',
        'name_en': 'Sakela Ubhauli & Chandi Purnima',
        'name_ne': 'साकेला उभौली र चण्डी पूर्णिमा',
        'date_start': date(2027, 5, 20),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 2,
        'bs_day': 6,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Sakela Ubhauli celebrates the spring planting season on Baisakh Purnima, praying to '
            'nature deities for timely rain, healthy crops, and protection from natural calamities.'
        ),
        'description_ne': (
            'साकेला उभौली वैशाख पूर्णिमामा खेतीपाती सुरुवातको अवसरमा समयमै वर्षा, राम्रो बाली '
            'र प्राकृतिक प्रकोपबाट सुरक्षाको कामना गर्दै मनाइन्छ।'
        ),
        'significance_en': (
            'Honours ecological harmony, agricultural life cycles, and communal Kirat heritage.'
        ),
        'significance_ne': (
            'प्रकृतिसँगको सहअस्तित्व, कृषि कर्मको शुभकामना र सामुदायिक एकताको प्रतीक पर्व।'
        ),
        'rituals': [
            ('Chula & Earth Prayer at Sakela Than', 'साकेला थानमा भूमि पूजा', 'Clean the sacred Sakela grove and pray for fertile soil and good monsoon rains.', 'साकेला थान सफा गरी समयमै वर्षा र अन्नवृद्धिको कामना गर्दै पूजा गर्ने।'),
            ('Miming Farming Steps in Sili', 'उभौली सिली नृत्य', 'Perform expressive Sili movements portraying ploughing, sowing, and bird movements.', 'खेत जोत्ने, बीउ छर्ने र चराको चाल झल्काउने साकेला सिली नाच्ने।'),
            ('Sharing Community Feast', 'सामुदायिक प्रसाद भोज', 'Share traditional meals and blessings among elders and youth.', 'मान्यजनबाट आशीर्वाद लिँदै सामुदायिक भोजमा सहभागी हुने।'),
        ],
        'items': [
            ('Sowing Seeds & Rice Grains', 'बीउ बिजन र चामल', '500g', True),
            ('Fresh Ginger (Aduwa)', 'अदुवा', '250g', True),
            ('Titepati & Seasonal Flowers', 'तीतेपाती र फूल', '1 bundle', True),
        ],
    },

    # -------------------------------------------------------------------------
    # 5. CHRISTIANITY (4)
    # -------------------------------------------------------------------------
    {
        'slug': 'christmas-day',
        'tradition': 'christianity',
        'name_en': 'Christmas Day',
        'name_ne': 'क्रिसमस दिवस',
        'date_start': date(2026, 12, 25),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 9,
        'bs_day': 10,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Christmas Day celebrates the birth of Jesus Christ on December 25 with church '
            'services, carols, candlelit prayers, gift sharing, and festive family meals across Nepal.'
        ),
        'description_ne': (
            'क्रिसमस दिवस डिसेम्बर २५ मा येशु ख्रीष्टको जन्मोत्सवको रूपमा चर्च आराधना, '
            'क्यारोल गीत, मैनबत्ती प्रार्थना र पारिवारिक भोजका साथ मनाइन्छ।'
        ),
        'significance_en': (
            'Spread a message of peace on earth, love, humility, and goodwill toward neighbours.'
        ),
        'significance_ne': (
            'विश्व शान्ति, प्रेम, करुणा र आपसी सद्भावको सन्देश फैलाउने उत्सव।'
        ),
        'rituals': [
            ('Christmas Eve Carols & Candlelight', 'क्यारोल गीत र मैनबत्ती आराधना', 'Sing traditional Christmas carols and light candles celebrating hope.', 'अघिल्लो साँझ क्यारोल गीत गाउँदै आशा र शान्तिको प्रतीक मैनबत्ती बाल्ने।'),
            ('Morning Church Service', 'चर्चमा क्रिसमस आराधना', 'Attend Christmas morning worship, scripture readings, and community fellowship.', 'चर्चमा विशेष आराधना, बाइबल पाठ र प्रार्थनामा सहभागी हुने।'),
            ('Family Meal & Gift Sharing', 'क्रिसमस भोज र उपहार आदानप्रदान', 'Share plum cake, festive dinner, and warm gifts with family and friends.', 'केक, विशेष भोजन र उपहार साटेर परिवार तथा साथीहरूसँग खुसी मनाउने।'),
        ],
        'items': [
            ('Prayer Candles', 'प्रार्थना मैनबत्ती', '1 pack', True),
            ('Christmas Cake & Pastries', 'क्रिसमस केक', '500g', True),
            ('Star / Tree Decor Lights', 'तारा र सजावट बत्ती', '1 set', False),
        ],
    },
    {
        'slug': 'new-years-day',
        'tradition': 'christianity',
        'name_en': "New Year's Day (Gregorian)",
        'name_ne': 'अंग्रेजी नयाँ वर्ष २०२७',
        'date_start': date(2027, 1, 1),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 9,
        'bs_day': 17,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            "Gregorian New Year's Day (January 1) is observed with thanksgiving church services "
            'and family gatherings praying for guidance and peace in 2027.'
        ),
        'description_ne': (
            'अंग्रेजी नयाँ वर्ष (जनवरी १, २०२७) चर्चमा धन्यवाद आराधना, प्रार्थना र '
            'परिवारसँग नयाँ वर्षको शुभकामना आदानप्रदान गरी मनाइन्छ।'
        ),
        'significance_en': (
            'Marks reflection on the past year and prayers of hope, charity, and renewal.'
        ),
        'significance_ne': (
            'बितेको वर्षप्रति कृतज्ञता र आगामी वर्षका लागि आशा र शान्तिको प्रार्थना गर्ने दिन।'
        ),
        'rituals': [
            ('Watchnight or Morning Thanksgiving Prayer', 'धन्यवाद आराधना', 'Gather in prayer giving thanks for the year passed and seeking blessings for 2027.', 'बितेको वर्षप्रति धन्यवाद दिँदै नयाँ वर्ष २०२७ को आशीर्वादका लागि प्रार्थना गर्ने।'),
            ('Community Fellowship & Meal', 'सामुदायिक सहभोज', 'Share lunch and warm wishes with church members, family, and neighbours.', 'परिवार र समुदायसँग सहभोज र शुभकामना आदानप्रदान गर्ने।'),
            ('New Year Resolutions & Charity', 'नयाँ संकल्प र दान सेवा', 'Set charitable goals and visit elders or friends.', 'मानवसेवाको संकल्प लिँदै मान्यजनसँग भेटघाट गर्ने।'),
        ],
        'items': [
            ('Thanksgiving Candles', 'मैनबत्ती', '1 pack', True),
            ('Festive Fruit Cake', 'केक वा मिठाई', '500g', True),
            ('Greeting Cards / Flowers', 'शुभकामना कार्ड र फूल', '1 set', False),
        ],
    },
    {
        'slug': 'good-friday',
        'tradition': 'christianity',
        'name_en': 'Good Friday',
        'name_ne': 'गुड फ्राइडे (शुभ शुक्रबार)',
        'date_start': date(2027, 3, 26),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 12,
        'bs_day': 12,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Good Friday is a solemn Christian observance remembering the crucifixion and '
            'selfless sacrifice of Jesus Christ prior to Easter Sunday.'
        ),
        'description_ne': (
            'गुड फ्राइडे येशु ख्रीष्टको क्रुसको बलिदान र क्षमाशील प्रेमको स्मरण गर्दै '
            'प्रार्थना र उपवासका साथ मनाइने गम्भीर धार्मिक दिन हो।'
        ),
        'significance_en': (
            'Invites quiet reflection on compassion, forgiveness, and sacrificial love.'
        ),
        'significance_ne': (
            'करुणा, क्षमा र निःस्वार्थ प्रेमको गहिरो मनन गर्ने पवित्र दिन।'
        ),
        'rituals': [
            ('Fasting & Quiet Reflection', 'उपवास र आत्मचिन्तन', 'Observe solemn fasting and meditate on scripture readings.', 'प्रार्थना र उपवासका साथ बाइबलका वचन मनन गर्ने।'),
            ('Good Friday Worship Service', 'गुड फ्राइडे आराधना', 'Attend afternoon prayer service reflecting on the Seven Last Words.', 'चर्चमा क्रुसका सात वचनमा आधारित विशेष आराधनामा सहभागी हुने।'),
            ('Acts of Mercy & Service', 'करुणा र सेवा कार्य', 'Support quiet charitable giving in the community.', 'खाँचोमा परेकाहरूलाई सहयोग र प्रार्थना समर्पण गर्ने।'),
        ],
        'items': [
            ('Hymnbook & Bible / Reading Guide', 'भजन पुस्तक र बाइबल', '1 set', True),
            ('Plain Vigil Candles', 'सादा मैनबत्ती', '1 pack', True),
            ('Hot Cross Buns / Simple Meal', 'सादा रोटी (हट क्रस बन)', '1 pack', False),
        ],
    },
    {
        'slug': 'easter-sunday',
        'tradition': 'christianity',
        'name_en': 'Easter Sunday',
        'name_ne': 'इस्टर सन्डे',
        'date_start': date(2027, 3, 28),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 12,
        'bs_day': 14,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Easter Sunday celebrates the resurrection of Jesus Christ with joyful sunrise '
            'services, white lilies, Easter hymns, and celebratory fellowship meals.'
        ),
        'description_ne': (
            'इस्टर सन्डे येशु ख्रीष्टको पुनरुत्थानको खुसियालीमा बिहानी सूर्योदय आराधना, '
            'प्रार्थना र सामुदायिक भोजका साथ मनाइने प्रमुख ख्रीष्टियन पर्व हो।'
        ),
        'significance_en': (
            'Symbolizes victory of hope and eternal life over despair.'
        ),
        'significance_ne': (
            'निराशामाथि आशा र नयाँ जीवनको विजयको सन्देश दिने पावन दिन।'
        ),
        'rituals': [
            ('Sunrise Worship Service', 'बिहानी सूर्योदय आराधना', 'Gather outdoors or at church at dawn to welcome Easter morning.', 'सूर्योदयसँगै चर्चमा जम्मा भई पुनरुत्थानको आराधना गर्ने।'),
            ('Joyful Easter Hymns & Prayer', 'इस्टर भजन र प्रार्थना', 'Sing celebratory hymns and share greetings of Christ is Risen.', 'इस्टरका खुसीयाली भजन गाउँदै शुभकामना साटासाट गर्ने।'),
            ('Festive Community Lunch & Eggs', 'सामुदायिक सहभोज र इस्टर अण्डा', 'Share celebratory meals and decorated Easter eggs with children and family.', 'परिवार र बालबालिकासँग इस्टर सहभोज र रंगिन अण्डा बाँड्ने।'),
        ],
        'items': [
            ('White Lilies / Fresh Flowers', 'सेतो लिली वा ताजा फूल', '1 bunch', True),
            ('Celebration Candles', 'मैनबत्ती', '1 pack', True),
            ('Decorated Eggs & Sweets', 'इस्टर अण्डा र मिठाई', '1 set', False),
        ],
    },

    # -------------------------------------------------------------------------
    # 6. PRAKRITI / INDIGENOUS (2)
    # -------------------------------------------------------------------------
    {
        'slug': 'yomari-punhi',
        'tradition': 'prakriti',
        'name_en': 'Yomari Punhi (Dhanya Purnima)',
        'name_ne': 'योमरी पुन्ही (धान्य पूर्णिमा)',
        'date_start': date(2026, 12, 24),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 9,
        'bs_day': 9,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Observed on the full moon of Mangsir-Poush, Yomari Punhi honours Mother Earth '
            'and Annapurna by steaming fig-shaped rice-flour dumplings filled with chaku and sesame.'
        ),
        'description_ne': (
            'धान्य पूर्णिमा (योमरी पुन्ही) नयाँ अन्न भित्र्याएको खुसीमा पृथ्वी र अन्नपूर्णको '
            'पूजा गर्दै चामलको पिठोभित्र चाकु र तिल भरेर बाफमा योमरी पकाई मनाइन्छ।'
        ),
        'significance_en': (
            'Expresses indigenous reverence for harvest abundance, nature reciprocity, and winter warmth.'
        ),
        'significance_ne': (
            'अन्न, प्रकृति र श्रमतर्फको कृतज्ञता तथा जाडोमा न्यानो बाँड्ने मौलिक पर्व।'
        ),
        'rituals': [
            ('Granary & Harvest Cleansing', 'भकारी र ढुकुटी पूजा', 'Clean the rice granary and offer prayers of thanks to Mother Earth.', 'अन्नको भकारी सफा गरी धर्ती र अन्नपूर्णमाताको पूजा गर्ने।'),
            ('Shaping & Steaming Yomari', 'योमरी बनाउने र बफाउने', 'Mould fresh rice-flour dough into conical yomaris stuffed with chaku, sesame, or khuwa.', 'चामलको पिठो मुछेर चाकु, तिल वा खुवा भरी माटोको भाँडामा बफाउने।'),
            ('Tyo Chi Chanting & Sharing', 'त्यो छी माग्ने र प्रसाद बाँड्ने', 'Share steamed yomaris with family and neighbourhood youth singing Tyo Chi songs.', 'परिवार र टोलका बालबालिकालाई तातो योमरी बाँडेर खुसी साट्ने।'),
        ],
        'items': [
            ('Rice Flour (Chamal Ko Pitho)', 'चामलको पिठो', '1 kg', True),
            ('Molasses (Chaku)', 'चाकु', '250g', True),
            ('Roasted Sesame Seeds (Til)', 'भुटिएको तिल', '200g', True),
            ('Oil Lamp (Diyo)', 'दियो', '1 piece', True),
            ('Milk Solid (Khuwa)', 'खुवा', '250g', False),
        ],
    },
    {
        'slug': 'maghi-parva',
        'tradition': 'prakriti',
        'name_en': 'Maghi Parva (Tharu New Year)',
        'name_ne': 'माघी पर्व (थारु नयाँ वर्ष)',
        'date_start': date(2027, 1, 15),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 10,
        'bs_day': 1,
        'is_national_holiday': True,
        'is_featured': True,
        'description_en': (
            'Maghi is the foremost festival and New Year of the indigenous Tharu community, '
            'celebrating ancestral reverence, community governance (Barghar), and Maghi Devta worship.'
        ),
        'description_ne': (
            'माघी थारु समुदायको सबैभन्दा ठूलो पर्व र नयाँ वर्ष हो। नदी स्नान, पितृ-सेवा, '
            'बरघर चयन, ढिक्री र माघौटा नाचका साथ हर्षोल्लासपूर्वक मनाइन्छ।'
        ),
        'significance_en': (
            'Renews community democracy through Barghar selection, fosters reconciliation, and honours ancestors.'
        ),
        'significance_ne': (
            'बरघर प्रथामार्फत सामुदायिक एकता, आपसी मेलमिलाप र पितृ सम्मान नवीकरण गर्ने पर्व।'
        ),
        'rituals': [
            ('Morning River Dip (Maghi Lahaan)', 'माघी स्नान (लहान)', 'Take a cleansing dip in a nearby river at dawn before sunrise and warm up by a bonfire.', 'बिहान सूर्योदय अघि नदीमा पवित्र स्नान गरी घुर तापेर न्यानो हुने।'),
            ('Nisrau Grain Charity', 'निश्राउ (अन्न दान)', 'Touch rice, urad dal, and salt in goodwill and set aside Nisrau gifts for married daughters.', 'चामल, मासको दाल र नुन छोएर चेलीबेटीका लागि निश्राउ छुट्याउने।'),
            ('Dhikri Feast & Maghauta Dance', 'ढिक्री भोज र माघौटा नृत्य', 'Share steamed rice-flour Dhikri, ghongi, and perform traditional Maghauta group dances.', 'ढिक्री खाएर सामूहिक माघौटा नाच र बरघर छनोटमा सहभागी हुने।'),
        ],
        'items': [
            ('Rice Flour & Sticky Rice (Anadi)', 'चामलको पिठो र अनदी चामल', '2 kg', True),
            ('Black Lentils (Urad Dal) & Salt (Nisrau)', 'मासको दाल र नुन', '500g', True),
            ('Sesame & Mustard Oil', 'तोरीको तेल र तिल', '250ml', True),
            ('Clay Lamps & Flowers', 'दियो र फूल', '1 set', False),
        ],
    },

    # -------------------------------------------------------------------------
    # 7. BON (1)
    # -------------------------------------------------------------------------
    {
        'slug': 'bon-lhosar',
        'tradition': 'bon',
        'name_en': 'Bon Lhosar',
        'name_ne': 'बोन ल्होसार',
        'date_start': date(2027, 3, 9),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 11,
        'bs_day': 25,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Bon Lhosar celebrates the New Year of Nepal’s ancient Himalayan Bon tradition '
            'observed in Dolpa, Mustang, and Kathmandu monasteries with counter-clockwise circumambulation.'
        ),
        'description_ne': (
            'बोन ल्होसार डोल्पा, मुस्ताङ र हिमाली क्षेत्रको प्राचीन बोन धर्म परम्पराको नयाँ वर्ष हो, '
            'जसमा बोन गुम्बा पूजा, साङ धुवाँ र कोरा परिक्रमा गरिन्छ।'
        ),
        'significance_en': (
            'Preserves pre-Buddhist Himalayan spiritual heritage honouring elemental balance and ancestors.'
        ),
        'significance_ne': (
            'हिमाली प्राचीन बोन दर्शन, पञ्चतत्व सन्तुलन र शान्तिको कामना गर्ने पर्व।'
        ),
        'rituals': [
            ('Juniper Sang Smoke Purification', 'धूप (साङ) शुद्धीकरण', 'Burn aromatic juniper branches on the rooftop at dawn to purify the new year.', 'बिहान छतमा धुपीको साङ बालेर वातावरण शुद्ध गर्ने।'),
            ('Bon Monastery Prayer & Flags', 'बोन गुम्बा पूजा र झण्डा', 'Hoist new Bon prayer flags and attend mantra recitations at the monastery.', 'बोन गुम्बामा मन्त्र पाठ गरी नयाँ ध्वजा-पताका फहराउने।'),
            ('Counter-Clockwise Stupa Kora', 'वामावर्त स्तूप परिक्रमा', 'Perform traditional Bon circumambulation and offer butter lamps for harmony.', 'बोन परम्परा अनुसार स्तूप परिक्रमा गरी घिउको दियो बाल्ने।'),
        ],
        'items': [
            ('Juniper Incense (Dhupi)', 'धुपी धूप', '1 bundle', True),
            ('Butter Lamps & Oil', 'दियो र घिउ', '1 set', True),
            ('White Silk Khada', 'सेतो खादा', '1 piece', True),
            ('Tsampa Roasted Barley Flour', 'सातु (चम्पा)', '500g', False),
        ],
    },

    # -------------------------------------------------------------------------
    # 8. JAINISM (2)
    # -------------------------------------------------------------------------
    {
        'slug': 'mahavira-nirvana',
        'tradition': 'jainism',
        'name_en': 'Mahavira Nirvana (Jain Diwali)',
        'name_ne': 'महावीर निर्वाण (जैन दीपावली)',
        'date_start': date(2026, 11, 9),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 7,
        'bs_day': 23,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Jain Diwali commemorates Lord Mahavira attaining Moksha (liberation) at Pawapuri '
            'on Kartik Amavasya, observed with lamps symbolising the light of inner knowledge.'
        ),
        'description_ne': (
            'कार्तिक औँसीका दिन भगवान महावीरले मोक्ष (निर्वाण) प्राप्त गरेको स्मरणमा जैन समुदायले '
            'ज्ञानको दीप प्रज्वलन र तप-पूजा गरी महावीर निर्वाण दिवस मनाउँछन्।'
        ),
        'significance_en': (
            'Honours non-violence (Ahimsa), detachment, and the spiritual lamp of enlightenment.'
        ),
        'significance_ne': (
            'अहिंसा, सत्य र आध्यात्मिक ज्ञानको ज्योतिको स्मरण गराउने पावन पर्व।'
        ),
        'rituals': [
            ('Early Temple Visit & Snatra Puja', 'प्रातः जिनालय दर्शन र स्नात्र पूजा', 'Visit the Jain temple at dawn and chant Mahavira Nirvana Stotra.', 'बिहान जैन मन्दिरमा दर्शन गरी महावीर निर्वाण स्तोत्र पाठ गर्ने।'),
            ('Nirvan Laddu Offering', 'निर्वाण लड्डु अर्पण', 'Offer sweet laddu at the shrine commemorating Mahavira final liberation.', 'भगवान महावीरको निर्वाण स्मरणमा मन्दिरमा निर्वाण लड्डु चढाउने।'),
            ('Evening Lamps & Forgiveness', 'दीप प्रज्वलन र शान्ति प्रार्थना', 'Light vegetarian earthen lamps in quiet prayer without firecrackers.', 'पटाका नपड्काई शान्त मनले माटोका दियो बाली प्रार्थना गर्ने।'),
        ],
        'items': [
            ('Earthen Oil Lamps (Diyo)', 'माटोको दियो', '12 pieces', True),
            ('Raw Rice & Saffron (Kesar)', 'अक्षता र केसर', '1 set', True),
            ('Nirvan Laddu (Pure Ghee)', 'शुद्ध लड्डु', '500g', True),
            ('Incense Sticks', 'अगरबत्ती', '1 packet', False),
        ],
    },
    {
        'slug': 'mahavir-jayanti',
        'tradition': 'jainism',
        'name_en': 'Mahavir Jayanti',
        'name_ne': 'महावीर जयन्ती',
        'date_start': date(2027, 4, 19),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 1,
        'bs_day': 6,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Mahavir Jayanti celebrates the birth anniversary of Lord Mahavira, 24th Tirthankara '
            'of Jainism, marked by charitable acts, temple processions, and Ahimsa teachings.'
        ),
        'description_ne': (
            'महावीर जयन्ती जैन धर्मका २४ औँ तीर्थंकर भगवान महावीरको जन्मोत्सव हो, जुन '
            'अहिंसाको सन्देश, रथयात्रा र जीवदया दानका साथ मनाइन्छ।'
        ),
        'significance_en': (
            'Champions Ahimsa (non-violence), Satya (truth), and compassion toward every living creature.'
        ),
        'significance_ne': (
            'अहिंसा परमो धर्म, सत्य र सम्पूर्ण प्राणीप्रति करुणा भाव जगाउने पर्व।'
        ),
        'rituals': [
            ('Morning Abhishek & Prabhat Pheri', 'प्रभातफेरी र अभिषेक पूजा', 'Join morning chants and perform sacred abhishek of Lord Mahavira idol.', 'बिहान प्रभातफेरी र महावीर प्रतिमाको अभिषेक पूजामा सहभागी हुने।'),
            ('Rath Yatra & Discourse on Ahimsa', 'रथयात्रा र प्रवचन', 'Participate in the peaceful chariot procession and listen to teachings on non-violence.', 'शान्ति रथयात्रा र अहिंसा विषयक प्रवचनमा सहभागी हुने।'),
            ('Jeev Daya (Compassion & Charity)', 'जीवदया दान र सेवा', 'Donate food, medical aid, or shelter support for people and animals.', 'मानव र प्राणी कल्याणका लागि अन्न र औषधि दान गर्ने।'),
        ],
        'items': [
            ('Saffron & White Flowers', 'सेतो र पहेँलो फूल', '1 bundle', True),
            ('Dry Fruits & Coconut', 'नरिबल र मेवा', '1 set', True),
            ('Pure Incense & Lamp', 'धूप र दियो', '1 set', True),
        ],
    },

    # -------------------------------------------------------------------------
    # 9. SIKHISM (3)
    # -------------------------------------------------------------------------
    {
        'slug': 'guru-nanak-gurpurab',
        'tradition': 'sikhism',
        'name_en': 'Guru Nanak Gurpurab',
        'name_ne': 'गुरु नानक जयन्ती',
        'date_start': date(2026, 11, 24),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 8,
        'bs_day': 8,
        'is_national_holiday': False,
        'is_featured': True,
        'description_en': (
            'Guru Nanak Gurpurab commemorates the birth anniversary of Guru Nanak Dev Ji, '
            'founder of Sikhism, observed at Kupondole Gurudwara and Nepalgunj with Kirtan and Langar.'
        ),
        'description_ne': (
            'गुरु नानक जयन्ती सिख धर्मका संस्थापक गुरु नानक देवजीको जन्मोत्सव हो, जुन '
            'कुपण्डोल गुरुद्वारा लगायत स्थानमा कीर्तन, अखण्ड पाठ र लङ्गर प्रसाद सहित मनाइन्छ।'
        ),
        'significance_en': (
            'Upholds equality, selfless service (Seva), honest living, and sharing meals with all at Langar.'
        ),
        'significance_ne': (
            'समानता, निःस्वार्थ सेवा, परिश्रम र सामूहिक लङ्गर प्रसादको आदर्श प्रवर्द्धन गर्ने पर्व।'
        ),
        'rituals': [
            ('Akhand Path Completion (48-Hour Reading)', 'अखण्ड पाठ समापन', 'Listen to the concluding verses of the Guru Granth Sahib at the Gurudwara.', 'गुरुद्वारामा गुरु ग्रन्थ साहिबको अखण्ड पाठ समापनमा सहभागी हुने।'),
            ('Shabad Kirtan & Ardas Prayer', 'शबद कीर्तन र अरदास', 'Join devotional hymn singing and congregational Ardas prayer with covered head.', 'शिर ढाकी गुरुवाणी कीर्तन सुन्ने र सामूहिक अरदास प्रार्थना गर्ने।'),
            ('Karah Prasad & Community Langar', 'कड़ा प्रसाद र सामूहिक लङ्गर', 'Volunteer in Seva and sit together on the floor sharing free Langar meals.', 'सेवा कार्यमा जुट्दै सबैसँगै बसेर कड़ा प्रसाद र लङ्गर भोजन ग्रहण गर्ने।'),
        ],
        'items': [
            ('Whole Wheat Flour, Ghee & Sugar (Karah Prasad)', 'कड़ा प्रसाद सामग्री', '1 set', True),
            ('Head Covering Scarf (Patka / Chunni)', 'सफा रुमाल वा चुन्नी', '1 piece', True),
            ('Fresh Flowers & Candles', 'ताजा फूल र दियो', '1 set', False),
        ],
    },
    {
        'slug': 'guru-gobind-singh-jayanti',
        'tradition': 'sikhism',
        'name_en': 'Guru Gobind Singh Jayanti',
        'name_ne': 'गुरु गोविन्द सिंह जयन्ती',
        'date_start': date(2027, 1, 5),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 9,
        'bs_day': 21,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Guru Gobind Singh Jayanti honours the 10th Sikh Guru and founder of the Khalsa, '
            'celebrated with Gurbani Kirtan, prayers for courage, and Langar service.'
        ),
        'description_ne': (
            'गुरु गोविन्द सिंह जयन्ती खालसा पन्थका संस्थापक दसौँ गुरु गोविन्द सिंहजीको '
            'जन्मोत्सव हो, जुन गुरुद्वारामा कीर्तन र लङ्गर सेवाका साथ मनाइन्छ।'
        ),
        'significance_en': (
            'Inspires moral courage, justice, service to humanity, and protection of the vulnerable.'
        ),
        'significance_ne': (
            'साहस, न्याय, सत्य र असहायहरूको रक्षा गर्ने प्रेरणादायक पर्व।'
        ),
        'rituals': [
            ('Morning Asa di Var & Kirtan', 'प्रातः गुरुवाणी कीर्तन', 'Attend morning Gurbani singing at the local Gurudwara.', 'बिहान गुरुद्वारामा आसा दी वार र शबद कीर्तन सुन्ने।'),
            ('Ardas & Karah Prasad Distribution', 'अरदास र कड़ा प्रसाद', 'Offer respectful Ardas prayer and receive warm Karah Prasad.', 'अरदास प्रार्थना गरी कड़ा प्रसाद ग्रहण गर्ने।'),
            ('Langar Seva & Charity', 'लङ्गर सेवा र दान', 'Prepare and serve free meals or distribute warm winter clothing.', 'लङ्गर भोजन सेवा र न्यानो कपडा दान गर्ने।'),
        ],
        'items': [
            ('Head Scarf for Gurudwara', 'रुमाल / चुन्नी', '1 piece', True),
            ('Ghee & Semolina / Flour for Prasad', 'प्रसाद र लङ्गर सामग्री', '1 set', True),
            ('Marigold Flowers', 'सयपत्री फूल', '1 bundle', False),
        ],
    },
    {
        'slug': 'vaisakhi',
        'tradition': 'sikhism',
        'name_en': 'Vaisakhi (Khalsa Foundation Day)',
        'name_ne': 'वैशाखी पर्व (खालसा स्थापना दिवस)',
        'date_start': date(2027, 4, 14),
        'date_end': None,
        'bs_year': 2084,
        'bs_month': 1,
        'bs_day': 1,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'Vaisakhi marks the founding of the Khalsa order in 1699 and the solar Baisakh 1 '
            'harvest thanksgiving celebrated with Nishan Sahib flag renewal and Kirtan.'
        ),
        'description_ne': (
            'वैशाखी पर्व वैशाख १ गते खालसा पन्थको स्थापना र बालीनालीप्रति आभार व्यक्त गर्दै '
            'निशान साहिब फेर्ने, कीर्तन र लङ्गरका साथ मनाइन्छ।'
        ),
        'significance_en': (
            'Celebrates brotherhood, equality without caste barriers, and harvest gratitude.'
        ),
        'significance_ne': (
            'समानता, भेदभावहीन समाज र बालीनालीको कृतज्ञता मनाउने पावन पर्व।'
        ),
        'rituals': [
            ('Nishan Sahib Flag Renewal', 'निशान साहिब (झण्डा) सेवा', 'Clean and dress the saffron Nishan Sahib flag pole outside the Gurudwara.', 'गुरुद्वारा बाहिरको निशान साहिब स्तम्भ सफा गरी नयाँ झण्डा फहराउने।'),
            ('Gurbani Kirtan & Khalsa Discourse', 'शबद कीर्तन र खालसा स्मरण', 'Reflect on the Five Beloved Ones (Panj Pyare) and sing devotional hymns.', 'पञ्ज प्यारेको त्याग स्मरण गर्दै कीर्तन र अरदास गर्ने।'),
            ('Community Langar Feast', 'सामूहिक लङ्गर भोज', 'Enjoy celebratory community meals served equally to all visitors.', 'सबै भक्तजन र आगन्तुकलाई समान रूपले लङ्गर भोजन सेवा गर्ने।'),
        ],
        'items': [
            ('Saffron Flag Cloth / Garland', 'निशान माला र फूल', '1 set', True),
            ('Head Covering Scarf', 'शिर ढाक्ने रुमाल', '1 piece', True),
            ('Wheat & Lentils for Langar', 'अन्न र दाल', '1 kg', False),
        ],
    },

    # -------------------------------------------------------------------------
    # 10. BAHÁ'Í FAITH (2)
    # -------------------------------------------------------------------------
    {
        'slug': 'naw-ruz',
        'tradition': 'bahai',
        'name_en': "Naw-Rúz (Bahá'í New Year)",
        'name_ne': 'नवरोज (बहाई नयाँ वर्ष)',
        'date_start': date(2027, 3, 21),
        'date_end': None,
        'bs_year': 2083,
        'bs_month': 12,
        'bs_day': 7,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            "Naw-Rúz falls on the vernal equinox and marks the Bahá'í New Year after the "
            '19-day fast, celebrated with devotional prayers, music, and warm hospitality.'
        ),
        'description_ne': (
            'नवरोज वसन्त विषुवको दिन १९ दिनको उपवास समापनपछि मनाइने बहाई नयाँ वर्ष हो, '
            'जसमा प्रार्थना, संगीत र सामुदायिक भोजको आयोजना गरिन्छ।'
        ),
        'significance_en': (
            'Symbolizes spiritual springtime, the oneness of humanity, and global unity.'
        ),
        'significance_ne': (
            'आध्यात्मिक वसन्त, विश्व एकता र मानवजातिको एकात्मकताको प्रतीक पर्व।'
        ),
        'rituals': [
            (
                'Prayers of gratitude after the fast', 'उपवासपछि कृतज्ञताको प्रार्थना',
                'During the 19 days before Naw-Rúz, those observing the Bahá’í fast abstain from food '
                'and drink each day from sunrise to sunset. Welcome the new year with prayers of gratitude.',
                'नवरोजअघिका १९ दिन बहाई उपवास बस्नेहरूले हरेक दिन सूर्योदयदेखि सूर्यास्तसम्म '
                'खानपान गर्दैनन्। कृतज्ञताको प्रार्थना गर्दै नयाँ वर्षको स्वागत गरौँ।',
            ),
            ('Devotional Gathering & Readings', 'सामुदायिक प्रार्थना र वाचन', 'Recite revealed Bahá’í prayers and passages with family and neighbours.', 'परिवार र समुदाय भेला भई शान्ति र एकताका प्रार्थना पाठ गर्ने।'),
            ('Hospitality & Shared Feast', 'आतिथ्य र शुभकामना भोज', 'Share sweets, seasonal greens, and New Year hospitality across communities.', 'मिठाई र भोजन साट्दै नवरोजको शुभकामना आदानप्रदान गर्ने।'),
        ],
        'items': [
            ('Bahá’í Prayer Book', 'प्रार्थना पुस्तक', '1 copy', True),
            ('Fresh Spring Flowers & Candles', 'ताजा फूल र मैनबत्ती', '1 set', True),
            ('Festive Tea & Sweets', 'चिया र मिठाई', '500g', False),
        ],
    },
    {
        'slug': 'festival-of-ridvan',
        'tradition': 'bahai',
        'name_en': 'Festival of Ridván',
        'name_ne': 'रिजवान पर्व',
        'date_start': date(2027, 4, 21),
        'date_end': date(2027, 5, 2),
        'bs_year': 2084,
        'bs_month': 1,
        'bs_day': 8,
        'bs_end_year': 2084,
        'bs_end_month': 1,
        'bs_end_day': 19,
        'is_national_holiday': False,
        'is_featured': False,
        'description_en': (
            'The twelve-day Festival of Ridván ("Paradise") commemorates Bahá’u’lláh’s 1863 '
            'declaration in Baghdad; its 1st, 9th, and 12th days are especially sacred.'
        ),
        'description_ne': (
            'बाह्र दिनसम्म मनाइने रिजवान पर्वले बहाउल्लाहको सन् १८६३ को घोषणाको स्मरण गर्छ; '
            'यसको पहिलो, नवौँ र बाह्रौँ दिन विशेष पवित्र मानिन्छ।'
        ),
        'significance_en': (
            'Celebrates peace, global fellowship, and the annual election of Local Spiritual Assemblies.'
        ),
        'significance_ne': (
            'विश्व शान्ति, सद्भाव र स्थानीय आध्यात्मिक सभा निर्वाचनको पावन अवसर।'
        ),
        'rituals': [
            ('First Day of Ridván Devotionals (Apr 21)', 'पहिलो दिनको प्रार्थना (वैशाख ८)', 'Gather with gardens and flowers for prayers and readings on Ridván Day 1.', 'पहिलो दिन फूल र बगैँचामा जम्मा भई प्रार्थना र प्रवचन वाचन गर्ने।'),
            ('Local Spiritual Assembly Election', 'सामुदायिक आध्यात्मिक सभा सेवा', 'Participate in quiet, prayerful community election and unity service.', 'शान्त र प्रार्थनापूर्ण वातावरणमा सामुदायिक सेवा र सभा कार्यमा जुट्ने।'),
            ('Ninth & Twelfth Day Celebrations', 'नवौँ र बाह्रौँ दिनको समापन', 'Host neighbours for devotional songs, stories, and hospitality on Day 9 and Day 12.', 'नवौँ र बाह्रौँ दिनमा समुदाय र छिमेकीसँग प्रार्थना र सहभोज मनाउने।'),
        ],
        'items': [
            ('Roses or Garden Flowers', 'गुलाफ वा ताजा फूल', '1 bunch', True),
            ('Prayer Book & Readings', 'प्रार्थना पुस्तक', '1 copy', True),
            ('Sweets & Refreshments for Guests', 'अतिथि मिठाई र फलफूल', '500g', False),
        ],
    },
]


# Bound to the catalogue checked by scripts/validate-festival-publication.cjs.
# This is a review checkpoint, not an independent BS calendar or a signature.
CALENDAR_REVISION = 'bs-2075-2090-r2'
REVIEWED_CATALOGUE = '6b2832adbbc67aea13378951b23fbf36a4e3b2ee42811b3be525e577e8e8ae0a'

BS_START = ('bs_year', 'bs_month', 'bs_day')
BS_END = ('bs_end_year', 'bs_end_month', 'bs_end_day')
IDENTITY = ('name_en', 'name_ne', 'tradition', 'date_start', 'date_end', *BS_START, *BS_END)
TEXT = ('description_en', 'description_ne', 'significance_en', 'significance_ne')
FLAGS = ('is_national_holiday', 'is_featured')
STEP_FIELDS = ('title_en', 'title_ne', 'description_en', 'description_ne')
ITEM_FIELDS = ('name_en', 'name_ne', 'quantity', 'is_essential')
REQUIRED = {'slug', 'rituals', 'items', *IDENTITY, *TEXT, *FLAGS} - set(BS_END)

# Exact previous wording is only a precondition for the explicit editorial operation.
PREVIOUS_MAGHE = (
    'Maghe Sankranti marks the auspicious winter solstice transition of the '
    'Sun into Capricorn (Makar) and the first day of the month of Magh.'
)
PREVIOUS_NAW_RUZ = (
    'Breaking the 19-Day Fast at Sunrise', 'सूर्योदय प्रार्थना र उपवास समापन',
    'Offer prayers of gratitude concluding the 19-day Bahá’í fast at the spring equinox.',
    '१९ दिनको उपवास समापन गर्दै सूर्योदयमा कृतज्ञता प्रार्थना गर्ने।',
)


def catalogue_digest(entries):
    payload = json.dumps([CALENDAR_REVISION, entries], default=date.isoformat, sort_keys=True)
    return hashlib.sha256(payload.encode()).hexdigest()


def _validate_dates(entry):
    slug = entry['slug']
    start, end = entry['date_start'], entry['date_end']
    if type(start) is not date or (end is not None and (type(end) is not date or end < start)):
        raise CommandError(f'{slug}: require valid Gregorian dates in ascending order.')
    first = tuple(entry[key] for key in BS_START)
    last = tuple(entry.get(key) for key in BS_END)
    if end is None and any(part is not None for part in last):
        raise CommandError(f'{slug}: remove BS end components for a single date.')
    for year, month, day in ([first] if end is None else [first, last]):
        if not (all(type(n) is int for n in (year, month, day))
                and 2000 <= year <= 2100 and 1 <= month <= 12 and 1 <= day <= 32):
            raise CommandError(f'{slug}: require a complete valid BS date for each AD endpoint.')
    if end is not None and (last < first or (last == first) != (end == start)):
        raise CommandError(f'{slug}: contradictory AD/BS interval. Verify both endpoints.')


def _nonblank(value):
    return isinstance(value, str) and bool(value.strip())


def validate_catalogue(entries):
    """Check the proposal without querying or changing installed content."""
    if not entries:
        raise CommandError('Festival catalogue is empty. Check the publication source.')
    slugs, occurrences = set(), set()
    for index, entry in enumerate(entries, 1):
        if not isinstance(entry, dict):
            raise CommandError(f'Invalid festival entry {index}.')
        if not REQUIRED <= entry.keys() <= REQUIRED.union(BS_END):
            raise CommandError(f'Entry {index}: check required fields including tradition and unexpected keys.')
        slug = entry['slug']
        if (not _nonblank(slug) or len(slug) > 50 or not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', slug)
                or slug.isdigit() or slug in {'tracked', 'calendar', 'upcoming', 'today'}):
            raise CommandError(f'Entry {index}: use a unique, routable festival slug.')
        if slug in slugs:
            raise CommandError(f'{slug}: duplicate slug. Review the proposed edition.')
        slugs.add(slug)
        if not _nonblank(entry['tradition']) or entry['tradition'] not in TRADITION_LABELS:
            raise CommandError(f'{slug}: choose an explicit primary tradition.')
        if not all(_nonblank(entry[key]) for key in ('name_en', 'name_ne', *TEXT)):
            raise CommandError(f'{slug}: supply bilingual names, descriptions and significance.')
        if max(len(entry['name_en']), len(entry['name_ne'])) > 200:
            raise CommandError(f'{slug}: festival names must fit 200 characters.')
        if not all(type(entry[key]) is bool for key in FLAGS):
            raise CommandError(f'{slug}: check holiday and featured flags.')
        _validate_dates(entry)
        identity = (entry['name_en'], entry['name_ne'], entry['date_start'])
        if identity in occurrences:
            raise CommandError(f'{slug}: duplicate occurrence. Review the names and dates.')
        occurrences.add(identity)
        for key in ('rituals', 'items'):
            rows = entry[key]
            if not isinstance(rows, list) or not rows:
                raise CommandError(f'{slug}: supply {key}.')
            for row in rows:
                if (not isinstance(row, (tuple, list)) or len(row) != 4
                        or not all(_nonblank(value) for value in row[:3])
                        or not (_nonblank(row[3]) if key == 'rituals' else type(row[3]) is bool)):
                    raise CommandError(f'{slug}: invalid {key} content.')
                if max(len(row[0]), len(row[1])) > 200 or (key == 'items' and len(row[2]) > 50):
                    raise CommandError(f'{slug}: check {key} name or quantity length.')
        if len({item[0] for item in entry['items']}) != len(entry['items']):
            raise CommandError(f'{slug}: duplicate checklist item name.')


def _correction(festival, entry):
    if festival.slug == 'maghe-sankranti':
        target = festival
        fields = ('description_en',)
        previous = (PREVIOUS_MAGHE,)
        desired = (entry['description_en'],)
    elif festival.slug == 'naw-ruz':
        target = festival.ritual_steps.select_for_update().filter(order=1).first()
        if target is None:
            raise CommandError('naw-ruz: first ritual missing. Review it before correction.')
        fields = STEP_FIELDS
        previous = PREVIOUS_NAW_RUZ
        desired = entry['rituals'][0]
    else:
        raise CommandError('No reviewed correction for this edition.')
    current = tuple(getattr(target, field) for field in fields)
    if current == tuple(desired):
        return None
    if current != previous:
        raise CommandError(f'{festival.slug}: local wording differs. Review before correcting.')
    return target, dict(zip(fields, desired))


def _create_edition(entry):
    festival = Festival.objects.create(**{
        key: value for key, value in entry.items() if key not in ('rituals', 'items')
    })
    for order, row in enumerate(entry['rituals'], 1):
        RitualStep.objects.create(festival=festival, order=order, **dict(zip(STEP_FIELDS, row)))
    for row in entry['items']:
        PujaItem.objects.create(festival=festival, **dict(zip(ITEM_FIELDS, row)))


class Command(BaseCommand):
    help = 'Append missing festival editions. Never replace installed editions or their children.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--corrections-only', action='store_true',
            help='Apply only the two reviewed CB-CAL-003C text corrections to matching installed content.',
        )

    def handle(self, *args, **options):
        validate_catalogue(FESTIVAL_SEEDS)
        if catalogue_digest(FESTIVAL_SEEDS) != REVIEWED_CATALOGUE:
            raise CommandError(
                'Unreviewed festival catalogue. Run node scripts/validate-festival-publication.cjs '
                'and review all edition and content changes before publication.'
            )
        try:
            created, corrected = self._publish(options['corrections_only'])
        except DatabaseError as exc:
            raise CommandError(
                'Festival publication failed. Check database constraints and competing writes before retrying.'
            ) from exc
        self.stdout.write(self.style.SUCCESS(
            f'Created {created} editions, corrected {corrected} records. '
            'Existing relationships preserved. Coverage is partial and BS 2084 onward is provisional.'
        ))

    @transaction.atomic
    def _publish(self, corrections_only):
        # Row locks alone cannot serialize two initial loads into an empty database.
        if connection.vendor == 'postgresql':
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_try_advisory_xact_lock(hashtext('chaadbaad.festivals.seed_data'))")
                if not cursor.fetchone()[0]:
                    raise CommandError('Festival publication already running. Retry after it finishes.')

        proposed = {
            row['slug']: row for row in FESTIVAL_SEEDS
            if not corrections_only or row['slug'] in {'maghe-sankranti', 'naw-ruz'}
        }
        existing = Festival.objects.select_for_update().filter(slug__in=proposed).order_by('slug')
        corrections = []
        for festival in existing:
            entry = proposed.pop(festival.slug)
            conflicts = [key for key in IDENTITY if getattr(festival, key) != entry.get(key)]
            if conflicts:
                raise CommandError(
                    f'{festival.slug}: installed occurrence differs in {", ".join(conflicts)}. '
                    'Preserve this record and review a separate edition slug or a targeted repair.'
                )
            if corrections_only:
                change = _correction(festival, entry)
                if change:
                    corrections.append(change)

        if corrections_only:
            for slug in proposed:
                self.stderr.write(f'{slug}: not installed. No correction to apply.')
            for target, fields in corrections:
                for name, value in fields.items():
                    setattr(target, name, value)
                changed = list(fields)
                if isinstance(target, Festival):
                    changed.append('updated_at')
                target.save(update_fields=changed)
            return 0, len(corrections)

        # Children belong to one installed edition. Do not merge them by order or translated name.
        for entry in proposed.values():
            _create_edition(entry)
        return len(proposed), 0
