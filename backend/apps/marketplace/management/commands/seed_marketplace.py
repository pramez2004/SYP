from decimal import Decimal
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.festivals.models import Festival, PujaItem
from apps.marketplace.models import Category, Shop, Product

User = get_user_model()


CATEGORIES = [
    {
        'slug': 'puja-samagri',
        'name_en': 'Puja Samagri',
        'name_ne': 'पूजा सामग्री',
        'icon': 'candle',
        'order': 1,
    },
    {
        'slug': 'diyo-batti',
        'name_en': 'Diyo & Batti',
        'name_ne': 'दियो र बत्ती',
        'icon': 'fire',
        'order': 2,
    },
    {
        'slug': 'incense-agarbatti',
        'name_en': 'Incense & Agarbatti',
        'name_ne': 'धूप र अगरबत्ती',
        'icon': 'smoke',
        'order': 3,
    },
    {
        'slug': 'flowers-garlands',
        'name_en': 'Flowers & Garlands',
        'name_ne': 'फूल र माला',
        'icon': 'flower',
        'order': 4,
    },
    {
        'slug': 'seeds-grains',
        'name_en': 'Seeds & Grains',
        'name_ne': 'बीउ र अन्न',
        'icon': 'sprout',
        'order': 5,
    },
    {
        'slug': 'prasad-sweets',
        'name_en': 'Prasad & Festive Packs',
        'name_ne': 'प्रसाद र चाडपर्व प्याक',
        'icon': 'gift',
        'order': 6,
    },
]

SELLERS_AND_SHOPS = [
    {
        'user': {
            'username': 'seller_damak',
            'email': 'seller.damak@chaadbaad.np',
            'first_name': 'Ram',
            'last_name': 'Adhikari',
            'city': 'Damak',
            'phone_number': '9842601101',
            'address': 'Ganesh Mandir Chowk, Damak-6, Jhapa',
        },
        'shop': {
            'name': 'Damak Puja Bhandar',
            'description': 'Authentic Dashain, Tihar, and daily puja essentials in Damak.',
            'phone': '9842601101',
            'city': 'Damak',
            'address': 'Ganesh Mandir Chowk, Damak-6, Jhapa',
            'is_verified': True,
            'is_active': True,
            'rating': Decimal('4.80'),
            'total_reviews': 24,
        },
    },
    {
        'user': {
            'username': 'seller_birtamod',
            'email': 'seller.birtamod@chaadbaad.np',
            'first_name': 'Sita',
            'last_name': 'Dahal',
            'city': 'Birtamod',
            'phone_number': '9842602202',
            'address': 'Mukti Chowk, Birtamod-4, Jhapa',
        },
        'shop': {
            'name': 'Birtamod Sanskar Samagri',
            'description': 'Fresh flowers, clay diyas, and festival samagri kits across Birtamod.',
            'phone': '9842602202',
            'city': 'Birtamod',
            'address': 'Mukti Chowk, Birtamod-4, Jhapa',
            'is_verified': True,
            'is_active': True,
            'rating': Decimal('4.70'),
            'total_reviews': 18,
        },
    },
    {
        'user': {
            'username': 'seller_itahari',
            'email': 'seller.itahari@chaadbaad.np',
            'first_name': 'Hari',
            'last_name': 'Niraula',
            'city': 'Itahari',
            'phone_number': '9842603303',
            'address': 'Sangeet Chowk, Itahari-6, Sunsari',
        },
        'shop': {
            'name': 'Itahari Utsav Emporium',
            'description': 'Traditional brassware, incense, kalash, and festival kits in Itahari.',
            'phone': '9842603303',
            'city': 'Itahari',
            'address': 'Sangeet Chowk, Itahari-6, Sunsari',
            'is_verified': True,
            'is_active': True,
            'rating': Decimal('4.90'),
            'total_reviews': 31,
        },
    },
]

PRODUCTS = [
    {
        'shop_name': 'Damak Puja Bhandar',
        'category_slug': 'puja-samagri',
        'name_en': 'Pure Dashain Abir & Sindoor Pack',
        'name_ne': 'शुद्ध दशैं अबिर र सिन्दूर प्याक',
        'description_en': 'Traditional bright red tika vermilion prepared for Dashain blessings.',
        'description_ne': 'दशैंको टीका र आशीर्वादको लागि शुद्ध रातो अबिर र सिन्दूर।',
        'price': Decimal('120.00'),
        'discount_price': Decimal('95.00'),
        'unit': '100g pack',
        'stock': 80,
        'is_available': True,
    },
    {
        'shop_name': 'Damak Puja Bhandar',
        'category_slug': 'seeds-grains',
        'name_en': 'Ghatasthapana Jamara Barley Seeds',
        'name_ne': 'घटस्थापना जमरा जौको बीउ',
        'description_en': 'Selected golden barley seeds ready for sowing on Ghatasthapana.',
        'description_ne': 'घटस्थापनाको दिन छर्नको लागि छानिएको शुद्ध जौको बीउ।',
        'price': Decimal('150.00'),
        'discount_price': None,
        'unit': '250g pack',
        'stock': 65,
        'is_available': True,
    },
    {
        'shop_name': 'Damak Puja Bhandar',
        'category_slug': 'incense-agarbatti',
        'name_en': 'Chandan & Loban Puja Incense',
        'name_ne': 'चन्दन र लोबान पूजा धूप',
        'description_en': 'Hand-rolled sandalwood incense sticks with natural aroma.',
        'description_ne': 'प्राकृतिक सुगन्धयुक्त हस्तनिर्मित चन्दन अगरबत्ती।',
        'price': Decimal('85.00'),
        'discount_price': None,
        'unit': '50 sticks',
        'stock': 120,
        'is_available': True,
    },
    {
        'shop_name': 'Damak Puja Bhandar',
        'category_slug': 'puja-samagri',
        'name_en': 'Sacred Cotton Kalava (Raksha Sutra)',
        'name_ne': 'पवित्र रक्षा सूत्र (कलाव)',
        'description_en': 'Red and yellow auspicious cotton thread for puja and tika.',
        'description_ne': 'पूजा र टीकामा बाँध्ने रातो र पहेँलो पवित्र धागो।',
        'price': Decimal('45.00'),
        'discount_price': None,
        'unit': '2 rolls',
        'stock': 150,
        'is_available': True,
    },
    {
        'shop_name': 'Birtamod Sanskar Samagri',
        'category_slug': 'flowers-garlands',
        'name_en': 'Fresh Marigold (Sayapatri) Garland',
        'name_ne': 'ताजा सयपत्री फूलको माला',
        'description_en': 'Hand-woven orange marigold garland ideal for Dashain and Tihar.',
        'description_ne': 'दशैं र तिहारको लागि ताजा सयपत्री फूलको माला।',
        'price': Decimal('180.00'),
        'discount_price': Decimal('150.00'),
        'unit': '1 garland',
        'stock': 40,
        'is_available': True,
    },
    {
        'shop_name': 'Birtamod Sanskar Samagri',
        'category_slug': 'diyo-batti',
        'name_en': 'Handcrafted Clay Diyo Set (Mato ko Diyo)',
        'name_ne': 'माटोको दियो सेट',
        'description_en': 'Sun-dried terracotta oil lamps with cotton wicks for Laxmi Puja.',
        'description_ne': 'लक्ष्मी पूजा र तिहारको लागि कपासको बत्ती सहित माटोको दियो।',
        'price': Decimal('220.00'),
        'discount_price': Decimal('195.00'),
        'unit': '12 pieces',
        'stock': 95,
        'is_available': True,
    },
    {
        'shop_name': 'Birtamod Sanskar Samagri',
        'category_slug': 'seeds-grains',
        'name_en': 'Auspicious Akshata Rice Grains',
        'name_ne': 'अक्षता शुद्ध चामल',
        'description_en': 'Whole unbroken rice grains cleaned for tika and sankalpa puja.',
        'description_ne': 'टीका र पूजाको लागि सफा गरिएको अखण्ड अक्षता चामल।',
        'price': Decimal('90.00'),
        'discount_price': None,
        'unit': '500g pack',
        'stock': 70,
        'is_available': True,
    },
    {
        'shop_name': 'Itahari Utsav Emporium',
        'category_slug': 'puja-samagri',
        'name_en': 'Copper Kalash & Puja Plate Set',
        'name_ne': 'तामाको कलश र पूजा थाली सेट',
        'description_en': 'Traditional pure copper kalash with panchapatra and spoon.',
        'description_ne': 'पञ्चपात्र र आचमनी सहित परम्परागत तामाको कलश सेट।',
        'price': Decimal('1250.00'),
        'discount_price': Decimal('1100.00'),
        'unit': '1 set',
        'stock': 20,
        'is_available': True,
    },
    {
        'shop_name': 'Itahari Utsav Emporium',
        'category_slug': 'prasad-sweets',
        'name_en': 'Tihar Bhai Masala & Makhana Box',
        'name_ne': 'तिहार भाइ मसला र मखना बक्स',
        'description_en': 'Festive assortment of walnuts, almonds, cashews, kismis, and mishri.',
        'description_ne': 'ओखर, बदाम, काजु, किसमिस र मिश्री सहितको भाइ मसला प्याक।',
        'price': Decimal('650.00'),
        'discount_price': Decimal('590.00'),
        'unit': '500g box',
        'stock': 35,
        'is_available': True,
    },
    {
        'shop_name': 'Itahari Utsav Emporium',
        'category_slug': 'diyo-batti',
        'name_en': 'Brass Akhanda Diyo Lamp',
        'name_ne': 'पित्तलको अखण्ड दियो',
        'description_en': 'Heavy brass oil lamp designed for steady flame during navaratri and puja.',
        'description_ne': 'नवरात्री र दैनिक पूजाको लागि बलियो पित्तलको अखण्ड दियो।',
        'price': Decimal('480.00'),
        'discount_price': None,
        'unit': '1 piece',
        'stock': 28,
        'is_available': True,
    },
]

PUJA_ITEM_PRODUCT_LINKS = [
    # Janai Purnima
    ('janai-purnima', 'Akshata & Tika', 'Auspicious Akshata Rice Grains'),
    ('janai-purnima', 'Incense Sticks (Agarbatti)', 'Chandan & Loban Puja Incense'),
    # Gai Jatra
    ('gai-jatra', 'Marigold Flowers', 'Fresh Marigold (Sayapatri) Garland'),
    ('gai-jatra', 'Oil Lamp (Diyo)', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    # Krishna Janmashtami
    ('krishna-janmashtami', 'Marigold & Yellow Flowers', 'Fresh Marigold (Sayapatri) Garland'),
    # Teej
    ('teej', 'Red Vermilion (Sindoor) & Pote', 'Pure Dashain Abir & Sindoor Pack'),
    ('teej', 'Brass Oil Lamp (Diyo)', 'Brass Akhanda Diyo Lamp'),
    ('teej', 'Incense Sticks', 'Chandan & Loban Puja Incense'),
    # Indra Jatra
    ('indra-jatra', 'Clay Oil Lamps (Diyo)', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    ('indra-jatra', 'Akshata & Vermilion', 'Auspicious Akshata Rice Grains'),
    ('indra-jatra', 'Marigold Flowers', 'Fresh Marigold (Sayapatri) Garland'),
    # Dashain
    ('dashain', 'Tika (Vermilion)', 'Pure Dashain Abir & Sindoor Pack'),
    ('dashain', 'Jamara Seeds', 'Ghatasthapana Jamara Barley Seeds'),
    ('dashain', 'Rice Grains (Akshata)', 'Auspicious Akshata Rice Grains'),
    ('dashain', 'Marigold Flowers', 'Fresh Marigold (Sayapatri) Garland'),
    ('dashain', 'Incense Sticks', 'Chandan & Loban Puja Incense'),
    ('dashain', 'Holy Thread (Kalava)', 'Sacred Cotton Kalava (Raksha Sutra)'),
    # Tihar
    ('tihar', 'Clay Diyo (Oil Lamp)', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    ('tihar', 'Marigold Garland', 'Fresh Marigold (Sayapatri) Garland'),
    ('tihar', 'Bhai Masala', 'Tihar Bhai Masala & Makhana Box'),
    # Chhath
    ('chhath', 'Earthen Lamps & Incense', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    # Maghe Sankranti
    ('maghe-sankranti', 'Copper Kalash & Puja Plate', 'Copper Kalash & Puja Plate Set'),
    # Saraswati Puja
    ('saraswati-puja', 'Yellow Marigold Flowers', 'Fresh Marigold (Sayapatri) Garland'),
    ('saraswati-puja', 'Red & Yellow Tika', 'Pure Dashain Abir & Sindoor Pack'),
    ('saraswati-puja', 'Incense Sticks (Agarbatti)', 'Chandan & Loban Puja Incense'),
    # Maha Shivaratri
    ('maha-shivaratri', 'Incense & Camphor', 'Chandan & Loban Puja Incense'),
    # Holi
    ('holi', 'Incense & Tika', 'Chandan & Loban Puja Incense'),
    # Bisket Jatra
    ('bisket-jatra', 'Vermilion Powder (Sindoor)', 'Pure Dashain Abir & Sindoor Pack'),
    ('bisket-jatra', 'Marigold Garlands', 'Fresh Marigold (Sayapatri) Garland'),
    ('bisket-jatra', 'Akshata & Oil Lamp', 'Brass Akhanda Diyo Lamp'),
    # Buddhist Lhosars & Buddha Jayanti
    ('tamu-lhosar', 'Butter Lamps (Diyo)', 'Brass Akhanda Diyo Lamp'),
    ('tamu-lhosar', 'Tibetan Incense Sticks', 'Chandan & Loban Puja Incense'),
    ('sonam-lhosar', 'Butter Lamp & Oil', 'Brass Akhanda Diyo Lamp'),
    ('sonam-lhosar', 'Juniper & Monastery Incense', 'Chandan & Loban Puja Incense'),
    ('gyalpo-lhosar', 'Butter Lamps & Khada', 'Brass Akhanda Diyo Lamp'),
    ('buddha-jayanti-2027', 'Butter Lamps (Diyo)', 'Brass Akhanda Diyo Lamp'),
    ('buddha-jayanti-2027', 'Incense Sticks (Agarbatti)', 'Chandan & Loban Puja Incense'),
    ('buddha-jayanti-2027', 'Fresh White & Yellow Flowers', 'Fresh Marigold (Sayapatri) Garland'),
    # Indigenous & Kirat
    ('yele-sambat', 'Oil Lamp & Titepati Mugwort', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    ('yomari-punhi', 'Oil Lamp (Diyo)', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    ('maghi-parva', 'Clay Lamps & Flowers', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    # Bon & Jainism
    ('bon-lhosar', 'Juniper Incense (Dhupi)', 'Chandan & Loban Puja Incense'),
    ('bon-lhosar', 'Butter Lamps & Oil', 'Brass Akhanda Diyo Lamp'),
    ('mahavira-nirvana', 'Earthen Oil Lamps (Diyo)', 'Handcrafted Clay Diyo Set (Mato ko Diyo)'),
    ('mahavira-nirvana', 'Incense Sticks', 'Chandan & Loban Puja Incense'),
    ('mahavir-jayanti', 'Pure Incense & Lamp', 'Chandan & Loban Puja Incense'),
    # Sikhism & Bahá'í
    ('guru-nanak-gurpurab', 'Fresh Flowers & Candles', 'Fresh Marigold (Sayapatri) Garland'),
    ('guru-gobind-singh-jayanti', 'Marigold Flowers', 'Fresh Marigold (Sayapatri) Garland'),
    ('naw-ruz', 'Fresh Spring Flowers & Candles', 'Fresh Marigold (Sayapatri) Garland'),
]


class Command(BaseCommand):
    help = 'Seed idempotent sample categories, verified shops, products, and festival puja links.'

    @transaction.atomic
    def handle(self, *args, **options):
        categories_by_slug = {}
        for cat_data in CATEGORIES:
            category, _ = Category.objects.update_or_create(
                slug=cat_data['slug'],
                defaults={
                    'name_en': cat_data['name_en'],
                    'name_ne': cat_data['name_ne'],
                    'icon': cat_data['icon'],
                    'order': cat_data['order'],
                },
            )
            categories_by_slug[category.slug] = category

        shops_by_name = {}
        for entry in SELLERS_AND_SHOPS:
            user_data = entry['user']
            user, created = User.objects.get_or_create(
                username=user_data['username'],
                defaults={
                    'email': user_data['email'],
                    'first_name': user_data['first_name'],
                    'last_name': user_data['last_name'],
                    'role': User.Role.SELLER,
                    'city': user_data['city'],
                    'phone_number': user_data['phone_number'],
                    'address': user_data['address'],
                    'preferred_language': 'ne',
                },
            )
            if created:
                user.set_password('SellerPass123!')
                user.save()

            shop_data = entry['shop']
            shop, _ = Shop.objects.update_or_create(
                owner=user,
                name=shop_data['name'],
                defaults={
                    'description': shop_data['description'],
                    'phone': shop_data['phone'],
                    'city': shop_data['city'],
                    'address': shop_data['address'],
                    'is_verified': shop_data['is_verified'],
                    'is_active': shop_data['is_active'],
                    'rating': shop_data['rating'],
                    'total_reviews': shop_data['total_reviews'],
                },
            )
            shops_by_name[shop.name] = shop

        products_by_name = {}
        for prod_data in PRODUCTS:
            shop = shops_by_name[prod_data['shop_name']]
            category = categories_by_slug[prod_data['category_slug']]
            product, _ = Product.objects.update_or_create(
                shop=shop,
                name_en=prod_data['name_en'],
                defaults={
                    'category': category,
                    'name_ne': prod_data['name_ne'],
                    'description_en': prod_data['description_en'],
                    'description_ne': prod_data['description_ne'],
                    'price': prod_data['price'],
                    'discount_price': prod_data['discount_price'],
                    'unit': prod_data['unit'],
                    'stock': prod_data['stock'],
                    'is_available': prod_data['is_available'],
                },
            )
            products_by_name[product.name_en] = product

        linked_count = 0
        for festival_slug, puja_name_en, product_name_en in PUJA_ITEM_PRODUCT_LINKS:
            product = products_by_name.get(product_name_en)
            if product is None:
                continue
            updated = PujaItem.objects.filter(
                festival__slug=festival_slug,
                name_en=puja_name_en,
            ).update(product=product)
            linked_count += updated

        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded {len(categories_by_slug)} categories, '
                f'{len(shops_by_name)} shops, '
                f'{len(products_by_name)} products, '
                f'and linked {linked_count} puja items.'
            )
        )
