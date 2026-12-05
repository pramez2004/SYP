import base64
import json
from datetime import timedelta
from decimal import Decimal
import io
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError, URLError

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.festivals.models import (
    Festival,
    LifeRitual,
    LifeRitualItem,
    LifeRitualStep,
    PujaItem,
    RitualStep,
)
from apps.marketplace.models import Category, Product, Shop

from PIL import Image

from .planner import classify_product_scaling
from .rag import _clean_mobile_reply

User = get_user_model()


def _make_test_image_b64(fmt='JPEG', include_exif=False):
    """Create valid real image bytes via Pillow (optionally embedding EXIF tags)."""
    buf = io.BytesIO()
    img = Image.new('RGB', (16, 16), color=(180, 40, 40))
    save_kwargs = {'format': fmt}
    if include_exif and fmt == 'JPEG':
        exif = Image.Exif()
        exif[0x010F] = 'TestCameraMake'
        exif[0x010E] = 'SecretLocationNote'
        save_kwargs['exif'] = exif.tobytes()
    img.save(buf, **save_kwargs)
    return base64.b64encode(buf.getvalue()).decode('ascii')


def _mock_groq_urlopen_response(content_obj):
    """Build a context-manager mock for urllib.request.urlopen returning Groq JSON."""
    payload = {
        'choices': [
            {
                'message': {
                    'content': json.dumps(content_obj, ensure_ascii=False),
                }
            }
        ]
    }
    mock_resp = MagicMock()
    mock_resp.__enter__.return_value = mock_resp
    mock_resp.__exit__.return_value = False
    mock_resp.read.return_value = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    return mock_resp


class AIAssistantTests(APITestCase):
    def setUp(self):
        self.customer = User.objects.create_user(
            username='cust1',
            email='cust1@example.com',
            password='Password123!',
            role=User.Role.CUSTOMER,
            city='Damak',
        )
        self.seller = User.objects.create_user(
            username='seller1',
            email='seller1@example.com',
            password='Password123!',
            role=User.Role.SELLER,
            city='Damak',
        )
        self.other_seller = User.objects.create_user(
            username='seller2',
            email='seller2@example.com',
            password='Password123!',
            role=User.Role.SELLER,
            city='Itahari',
        )

        self.cat_lamps = Category.objects.create(
            name_en='Oil Lamps & Diyas',
            name_ne='दियो र बत्ती',
            slug='oil-lamps',
            order=1,
        )
        self.cat_incense = Category.objects.create(
            name_en='Incense & Dhoop',
            name_ne='धूप र अगरबत्ती',
            slug='incense',
            order=2,
        )
        self.cat_tika = Category.objects.create(
            name_en='Tika & Sindoor',
            name_ne='टीका र सिन्दूर',
            slug='tika-sindoor',
            order=3,
        )

        self.damak_shop = Shop.objects.create(
            owner=self.seller,
            name='Damak Puja Bhandar',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        self.itahari_shop = Shop.objects.create(
            owner=self.other_seller,
            name='Itahari Samagri Store',
            city='Itahari',
            is_verified=True,
            is_active=True,
        )
        self.unverified_shop = Shop.objects.create(
            owner=self.other_seller,
            name='Unverified Stall',
            city='Damak',
            is_verified=False,
            is_active=True,
        )

        # Verified in-stock Damak products
        self.diyo_product = Product.objects.create(
            shop=self.damak_shop,
            category=self.cat_lamps,
            name_en='Clay Diyo Set (12 pcs)',
            name_ne='माटोको दियो सेट',
            description_en='Handmade clay oil lamps for Laxmi Puja and Tihar',
            price=Decimal('120.00'),
            unit='per set',
            stock=25,
            is_available=True,
        )
        self.dhoop_product = Product.objects.create(
            shop=self.damak_shop,
            category=self.cat_incense,
            name_en='Pure Sandalwood Incense',
            name_ne='चन्दन धूप',
            description_en='Natural dhoop sticks for daily puja',
            price=Decimal('180.00'),
            unit='per pack',
            stock=3,  # Low stock for demand alerts
            is_available=True,
        )
        self.sindoor_product = Product.objects.create(
            shop=self.damak_shop,
            category=self.cat_tika,
            name_en='Abir & Tika Powder Pack',
            name_ne='अबीर र टीका प्याक',
            description_en='Sacred red tika and sindoor powder',
            price=Decimal('90.00'),
            unit='per pack',
            stock=30,
            is_available=True,
        )
        self.kalash_product = Product.objects.create(
            shop=self.damak_shop,
            category=self.cat_lamps,
            name_en='Copper Kalash Vessel',
            name_ne='तामाको कलश',
            description_en='Traditional copper kalash for festivals',
            price=Decimal('950.00'),
            unit='per piece',
            stock=12,
            is_available=True,
        )
        # Itahari verified product (for city filter & cross-shop fallback checks)
        self.itahari_diyo = Product.objects.create(
            shop=self.itahari_shop,
            category=self.cat_lamps,
            name_en='Brass Diyo Stand',
            name_ne='पित्तलको दियो',
            description_en='Brass diya lamp',
            price=Decimal('450.00'),
            unit='per piece',
            stock=10,
            is_available=True,
        )
        # Excluded products (out-of-stock, unavailable, unverified shop)
        self.zero_stock_product = Product.objects.create(
            shop=self.damak_shop,
            category=self.cat_incense,
            name_en='Out of Stock Diyo',
            name_ne='सकिएको दियो',
            price=Decimal('50.00'),
            stock=0,
            is_available=True,
        )
        self.unavailable_product = Product.objects.create(
            shop=self.damak_shop,
            category=self.cat_incense,
            name_en='Hidden Diyo',
            name_ne='लुकेको दियो',
            price=Decimal('60.00'),
            stock=10,
            is_available=False,
        )
        self.unverified_product = Product.objects.create(
            shop=self.unverified_shop,
            category=self.cat_lamps,
            name_en='Unverified Diyo',
            name_ne='अप्रमाणित दियो',
            price=Decimal('40.00'),
            stock=20,
            is_available=True,
        )

        today = timezone.localdate()
        self.upcoming_festival = Festival.objects.create(
            name_en='Laxmi Puja',
            name_ne='लक्ष्मी पूजा',
            slug='laxmi-puja',
            tradition='hinduism',
            description_en='Festival of lights and prosperity',
            description_ne='दिपावली र समृद्धिको पर्व',
            date_start=today + timedelta(days=10),
            bs_year=2083,
            bs_month=7,
            bs_day=20,
        )
        RitualStep.objects.create(
            festival=self.upcoming_festival,
            order=1,
            title_en='Light Clay Diyos at Dusk',
            title_ne='साँझमा दियो बाल्ने',
        )
        PujaItem.objects.create(
            festival=self.upcoming_festival,
            name_en='Clay Diyo Lamps',
            name_ne='माटोको दियो',
            quantity='12 pieces',
            is_essential=True,
            product=self.diyo_product,
        )
        PujaItem.objects.create(
            festival=self.upcoming_festival,
            name_en='Sandalwood Incense',
            name_ne='चन्दन धूप',
            quantity='1 pack',
            is_essential=True,
            product=self.dhoop_product,
        )
        PujaItem.objects.create(
            festival=self.upcoming_festival,
            name_en='Abir Tika',
            name_ne='अबीर टीका',
            quantity='1 pack',
            is_essential=False,
            product=self.sindoor_product,
        )

        # Far-future festival (> 45 days away) and past festival — should not trigger alerts
        self.far_festival = Festival.objects.create(
            name_en='Far Future Parva',
            name_ne='टाढाको पर्व',
            slug='far-future-parva',
            tradition='hinduism',
            date_start=today + timedelta(days=90),
            bs_year=2083,
            bs_month=11,
            bs_day=5,
        )
        PujaItem.objects.create(
            festival=self.far_festival,
            name_en='Special Conch Shell',
            name_ne='शङ्ख',
            quantity='1 piece',
            is_essential=True,
        )
        self.past_festival = Festival.objects.create(
            name_en='Past Parva',
            name_ne='बितेको पर्व',
            slug='past-parva',
            tradition='hinduism',
            date_start=today - timedelta(days=5),
            bs_year=2083,
            bs_month=6,
            bs_day=10,
        )
        # Past Dashain + unrelated Festival of Ridván to ensure exact matching beats stopwords
        self.dashain_festival = Festival.objects.create(
            name_en='Dashain',
            name_ne='दशैँ',
            slug='dashain',
            tradition='hinduism',
            date_start=today - timedelta(days=30),
            bs_year=2083,
            bs_month=6,
            bs_day=25,
        )
        RitualStep.objects.create(
            festival=self.dashain_festival,
            order=1,
            title_en='Sow Jamara on Ghatasthapana',
            title_ne='घटस्थापनामा जमरा राख्ने',
        )
        PujaItem.objects.create(
            festival=self.dashain_festival,
            name_en='Abir Tika for Dashain',
            name_ne='दशैँ टीका',
            quantity='1 pack',
            is_essential=True,
            product=self.sindoor_product,
        )
        self.ridvan_festival = Festival.objects.create(
            name_en='Festival of Ridván',
            name_ne='रिदवान पर्व',
            slug='festival-of-ridvan',
            tradition='bahai',
            date_start=today + timedelta(days=35),
            bs_year=2083,
            bs_month=8,
            bs_day=15,
        )

    # ------------------------------------------------------------------
    # 1. POST /api/ai/chat/
    # ------------------------------------------------------------------
    def test_chat_requires_authentication(self):
        url = reverse('ai_assistant:ai-chat')
        res = self.client.post(url, {'message': 'What do I need for Laxmi Puja?'})
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_chat_rejects_blank_message(self):
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')
        res = self.client.post(url, {'message': '   '})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(GROQ_API_KEY='test-groq-key', GROQ_TEXT_MODEL='openai/gpt-oss-120b')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_chat_groq_filters_hallucinated_product_ids_and_respects_budget(self, mock_urlopen):
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'reply': 'For Laxmi Puja in Damak under Rs. 200, try Clay Diyo Set and Abir Tika.',
                'product_ids': [
                    self.diyo_product.id,
                    999999,  # hallucinated ID must be stripped
                    self.unverified_product.id,  # unverified must be stripped
                    self.kalash_product.id,  # over budget (950 > 200) must be stripped
                    self.sindoor_product.id,
                ],
            }
        )
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')
        res = self.client.post(
            url,
            {
                'message': 'What do I need for Laxmi Puja?',
                'city': 'Damak',
                'festival_slug': 'laxmi-puja',
                'budget': '200.00',
                'language': 'en',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'groq')
        self.assertIn('Laxmi Puja', res.data['reply'])
        returned_ids = [p['id'] for p in res.data['suggested_products']]
        self.assertEqual(returned_ids, [self.diyo_product.id, self.sindoor_product.id])

    @override_settings(GROQ_API_KEY='')
    def test_chat_offline_fallback_in_english_and_nepali(self):
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')

        res_en = self.client.post(
            url,
            {'message': 'Laxmi Puja items', 'city': 'Damak', 'budget': '250', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res_en.status_code, status.HTTP_200_OK)
        self.assertEqual(res_en.data['source'], 'local_fallback')
        self.assertIn('Laxmi Puja', res_en.data['reply'])
        returned_ids = {p['id'] for p in res_en.data['suggested_products']}
        self.assertIn(self.diyo_product.id, returned_ids)
        self.assertNotIn(self.kalash_product.id, returned_ids)

        res_ne = self.client.post(
            url,
            {'message': 'लक्ष्मी पूजा सामग्री', 'city': 'Damak', 'language': 'ne'},
            format='json',
        )
        self.assertEqual(res_ne.status_code, status.HTTP_200_OK)
        self.assertEqual(res_ne.data['source'], 'local_fallback')
        self.assertIn('लक्ष्मी पूजा', res_ne.data['reply'])

    @override_settings(GROQ_API_KEY='')
    def test_chat_hello_returns_friendly_greeting_without_products(self):
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')

        for greeting in ('Hello', 'namaste', 'नमस्ते'):
            res = self.client.post(
                url,
                {'message': greeting, 'language': 'en'},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertIn('Namaste', res.data['reply'])
            self.assertNotIn('Laxmi Puja', res.data['reply'])
            self.assertEqual(res.data['suggested_products'], [])

    @override_settings(GROQ_API_KEY='')
    def test_chat_what_are_needed_for_dashain_matches_dashain_not_ridvan(self):
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')

        res = self.client.post(
            url,
            {'message': 'What are needed for dashain', 'city': 'Damak', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('Dashain', res.data['reply'])
        self.assertNotIn('Ridván', res.data['reply'])
        returned_ids = [p['id'] for p in res.data['suggested_products']]
        self.assertIn(self.sindoor_product.id, returned_ids)

    @override_settings(GROQ_API_KEY='test-groq-key', GROQ_TEXT_MODEL='openai/gpt-oss-120b')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_groq_client_headers_plain_text_and_400_retry(self, mock_urlopen):
        plain_resp = MagicMock()
        plain_resp.__enter__.return_value = plain_resp
        plain_resp.__exit__.return_value = False
        plain_resp.read.return_value = json.dumps(
            {'choices': [{'message': {'content': 'Namaste! Dashain needs tika and jamara.'}}]}
        ).encode('utf-8')

        http_400 = HTTPError(
            url='https://api.groq.com/openai/v1/chat/completions',
            code=400,
            msg='Bad Request',
            hdrs=None,
            fp=io.BytesIO(b'{"error":{"message":"json_object unsupported"}}'),
        )
        mock_urlopen.side_effect = [http_400, plain_resp]

        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')
        res = self.client.post(
            url,
            {'message': 'What are needed for dashain', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'groq')
        self.assertIn('Dashain needs tika and jamara', res.data['reply'])

        self.assertEqual(mock_urlopen.call_count, 2)
        first_req = mock_urlopen.call_args_list[0][0][0]
        second_req = mock_urlopen.call_args_list[1][0][0]
        user_agent = first_req.get_header('User-agent') or ''
        self.assertNotIn('Python-urllib', user_agent)
        self.assertEqual(user_agent, 'ChaadBaad/1.0')
        self.assertEqual(first_req.get_header('Accept'), 'application/json')
        self.assertIn('response_format', json.loads(first_req.data.decode('utf-8')))
        self.assertNotIn('response_format', json.loads(second_req.data.decode('utf-8')))

    @override_settings(GROQ_API_KEY='')
    def test_chat_answers_life_ritual_nwaran_and_pasni_grounded(self):
        nwaran = LifeRitual.objects.create(
            slug='nwaran',
            name_en='Nwaran (Naming Ceremony)',
            name_ne='न्वारन (नामकरण संस्कार)',
            category='sanskar',
            tradition='hinduism',
            timing_note_en='9th or 11th day after birth',
            timing_note_ne='९ औं वा ११ औं दिन',
            needs_pandit=True,
        )
        LifeRitualStep.objects.create(
            ritual=nwaran,
            order=1,
            title_en='Surya Darshan & Gahat Purification',
            title_ne='सूर्य दर्शन र गहुँत शुद्धीकरण',
        )
        LifeRitualItem.objects.create(
            ritual=nwaran,
            name_en='Clay Diyo Lamps',
            name_ne='माटोको दियो',
            quantity='1 set',
            is_essential=True,
            product=self.diyo_product,
        )

        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')
        res = self.client.post(
            url,
            {'message': 'What do I need for Nwaran?', 'city': 'Damak', 'language': 'en'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('Nwaran', res.data['reply'])
        self.assertIn('9th or 11th day after birth', res.data['reply'])
        returned_ids = [p['id'] for p in res.data['suggested_products']]
        self.assertIn(self.diyo_product.id, returned_ids)

    @override_settings(GROQ_API_KEY='test-groq-key', GROQ_TEXT_MODEL='openai/gpt-oss-120b')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_chat_forwards_history_and_user_name_to_groq(self, mock_urlopen):
        self.customer.first_name = 'Pramesh'
        self.customer.save()

        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'reply': 'Hey Pramesh! Doing great—yes, Damak Puja Bhandar is ready whenever you need Dashain items.',
                'product_ids': [],
            }
        )
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')
        history = [
            {'role': 'user', 'content': '  Hi Saathi, k cha?  '},
            {'role': 'assistant', 'content': 'Thik cha! How can I help?'},
        ]
        res = self.client.post(
            url,
            {
                'message': 'How are you doing today?',
                'city': 'Damak',
                'language': 'en',
                'history': history,
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'groq')
        self.assertIn('Pramesh', res.data['reply'])
        self.assertEqual(res.data['suggested_products'], [])

        sent_payload = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))
        sent_messages = sent_payload['messages']
        self.assertEqual(len(sent_messages), 4)
        self.assertEqual(sent_messages[0]['role'], 'system')
        self.assertIn('Pramesh', sent_messages[0]['content'])
        self.assertIn('Damak', sent_messages[0]['content'])
        self.assertEqual(
            sent_messages[1], {'role': 'user', 'content': 'Hi Saathi, k cha?'}
        )
        self.assertEqual(
            sent_messages[2], {'role': 'assistant', 'content': 'Thik cha! How can I help?'}
        )
        self.assertEqual(sent_messages[3]['role'], 'user')
        self.assertIn('How are you doing today?', sent_messages[3]['content'])

    @override_settings(GROQ_API_KEY='test-groq-key')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_chat_history_validation_and_long_content_cap(self, mock_urlopen):
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')

        # > 20 items -> 400
        too_many = [
            {'role': 'user' if i % 2 == 0 else 'assistant', 'content': f'turn {i}'}
            for i in range(21)
        ]
        res_many = self.client.post(
            url, {'message': 'Hello', 'history': too_many}, format='json'
        )
        self.assertEqual(res_many.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid role -> 400
        res_role = self.client.post(
            url,
            {'message': 'Hello', 'history': [{'role': 'system', 'content': 'hijack'}]},
            format='json',
        )
        self.assertEqual(res_role.status_code, status.HTTP_400_BAD_REQUEST)

        # Long content (> 1000 chars) accepted and capped at 1000 chars cleanly
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {'reply': 'Got it!', 'product_ids': []}
        )
        long_text = 'A' * 1500
        res_long = self.client.post(
            url,
            {
                'message': 'Remember that?',
                'history': [{'role': 'user', 'content': long_text}],
            },
            format='json',
        )
        self.assertEqual(res_long.status_code, status.HTTP_200_OK)
        sent_messages = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))['messages']
        self.assertEqual(len(sent_messages[1]['content']), 1000)

    @override_settings(GROQ_API_KEY='test-groq-key')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_chat_full_catalog_retrieval_and_followup_budget(self, mock_urlopen):
        extra_products = []
        for idx in range(1, 9):
            extra_products.append(
                Product.objects.create(
                    shop=self.damak_shop,
                    category=self.cat_lamps,
                    name_en=f'Puja Catalog Item {idx}',
                    name_ne=f'पूजा सामग्री {idx}',
                    description_en=f'Authentic Nepali puja item {idx}',
                    price=Decimal(str(80 + idx * 40)),
                    unit='per pack',
                    stock=5,
                    is_available=True,
                )
            )

        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')

        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'reply': 'Here are our puja items available across verified shops.',
                'product_ids': [self.diyo_product.id, extra_products[0].id],
            }
        )
        res_list = self.client.post(
            url,
            {'message': 'List all the puja items that you have'},
            format='json',
        )
        self.assertEqual(res_list.status_code, status.HTTP_200_OK)
        self.assertEqual(res_list.data['source'], 'groq')

        sent_messages = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))['messages']
        user_payload = json.loads(sent_messages[-1]['content'])
        retrieved_ids = {item['id'] for item in user_payload['retrieved_products']}
        self.assertGreaterEqual(len(retrieved_ids), 12)
        for p in extra_products:
            self.assertIn(p.id, retrieved_ids)
        self.assertIn(self.diyo_product.id, retrieved_ids)
        self.assertNotIn(self.unverified_product.id, retrieved_ids)
        self.assertNotIn(self.zero_stock_product.id, retrieved_ids)
        self.assertNotIn(self.unavailable_product.id, retrieved_ids)

        # Follow-up narrowing request ("Just 2 puja items?" + budget follow-up)
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'reply': 'Here are 2 puja items under Rs. 200.',
                'product_ids': [self.diyo_product.id, extra_products[0].id],
            }
        )
        res_followup = self.client.post(
            url,
            {
                'message': 'Just 2 puja items under Rs. 200?',
                'history': [
                    {'role': 'user', 'content': 'List all the puja items that you have'},
                    {'role': 'assistant', 'content': 'We carry clay diyo sets and puja items.'},
                ],
            },
            format='json',
        )
        self.assertEqual(res_followup.status_code, status.HTTP_200_OK)
        followup_messages = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))['messages']
        followup_payload = json.loads(followup_messages[-1]['content'])
        followup_products = followup_payload['retrieved_products']
        self.assertGreater(len(followup_products), 0)
        for item in followup_products:
            self.assertLessEqual(Decimal(item['price']), Decimal('200.00'))

    @override_settings(GROQ_API_KEY='test-groq-key')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_clean_mobile_reply_strips_markdown_tables_and_ids(self, mock_urlopen):
        raw_table = (
            '### Recommended **Puja Items**\n\n'
            '| ID | Item | Price | Shop |\n'
            '| --- | --- | --- | --- |\n'
            '| 5 | **Fresh Marigold Garland** | Rs. 150 | Birtamod Sanskar Samagri |\n'
            '| 19 | __Brass Puja Bell__ (ID: 19) | Rs. 595 | Itahari Utsav Emporium |\n\n'
            'Let me know which ones you want to add!'
        )
        cleaned = _clean_mobile_reply(raw_table)
        self.assertNotIn('|', cleaned)
        self.assertNotIn('---', cleaned)
        self.assertNotIn('**', cleaned)
        self.assertNotIn('__', cleaned)
        self.assertNotIn('###', cleaned)
        self.assertNotIn('(ID: 19)', cleaned)
        self.assertIn('Recommended Puja Items', cleaned)
        self.assertIn('1. Fresh Marigold Garland — Rs. 150 (Birtamod Sanskar Samagri)', cleaned)
        self.assertIn('2. Brass Puja Bell — Rs. 595 (Itahari Utsav Emporium)', cleaned)

        # Also verify POST /api/ai/chat/ sanitizes Groq output and passes prompt rules
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'reply': (
                    '5 | **Clay Diyo Set (12 pcs)** | Rs. 120 | Damak Puja Bhandar\n'
                    '12 | Copper Kalash Vessel | Rs. 450 | Damak Puja Bhandar'
                ),
                'product_ids': [self.diyo_product.id, self.kalash_product.id],
            }
        )
        res = self.client.post(url, {'message': 'List puja items', 'language': 'ne'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res.data['reply'],
            '1. Clay Diyo Set (12 pcs) — Rs. 120 (Damak Puja Bhandar)\n'
            '2. Copper Kalash Vessel — Rs. 450 (Damak Puja Bhandar)',
        )
        sent_messages = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))['messages']
        system_prompt = sent_messages[0]['content']
        self.assertIn('NEVER use Markdown pipe tables', system_prompt)
        self.assertIn('रू.', system_prompt)

    @override_settings(GROQ_API_KEY='test-groq-key')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_chat_domain_guardrails_prompt_and_offline_refusal(self, mock_urlopen):
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')

        # 1. Groq mode passes explicit domain guardrails and omits products for off-topic query
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'reply': (
                    "Namaste! I'm Chaad Baad Saathi, focused on Nepali festivals, rituals, and puja "
                    "shopping, so I can't help with GitHub. Ask me about Dashain, Tihar, or puja items!"
                ),
                'product_ids': [],
            }
        )
        res_groq = self.client.post(url, {'message': 'What is GitHub?', 'language': 'en'}, format='json')
        self.assertEqual(res_groq.status_code, status.HTTP_200_OK)
        self.assertEqual(res_groq.data['source'], 'groq')
        self.assertEqual(res_groq.data['suggested_products'], [])

        sent_messages = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))['messages']
        system_prompt = sent_messages[0]['content']
        user_payload = json.loads(sent_messages[-1]['content'])
        self.assertIn('ALLOWED SCOPE', system_prompt)
        self.assertIn('OFF-TOPIC', system_prompt)
        self.assertIn('GitHub', system_prompt)
        self.assertIn('"product_ids": []', system_prompt)
        self.assertEqual(user_payload['retrieved_products'], [])

        # 2. Offline fallback returns polite scope refusal with zero suggested products
        with override_settings(GROQ_API_KEY=''):
            res_offline_en = self.client.post(
                url,
                {'message': 'What is GitHub?', 'language': 'en'},
                format='json',
            )
            self.assertEqual(res_offline_en.status_code, status.HTTP_200_OK)
            self.assertEqual(res_offline_en.data['source'], 'local_fallback')
            self.assertEqual(res_offline_en.data['suggested_products'], [])
            self.assertIn('Chaad Baad Saathi', res_offline_en.data['reply'])

            res_offline_ne = self.client.post(
                url,
                {'message': 'पाइथन कोडिङ के हो?', 'language': 'ne'},
                format='json',
            )
            self.assertEqual(res_offline_ne.status_code, status.HTTP_200_OK)
            self.assertEqual(res_offline_ne.data['source'], 'local_fallback')
            self.assertEqual(res_offline_ne.data['suggested_products'], [])
            self.assertIn('चाडबाड साथी', res_offline_ne.data['reply'])

    # ------------------------------------------------------------------
    # 2. POST /api/ai/seller-helper/
    # ------------------------------------------------------------------
    def test_seller_helper_permissions_and_validation(self):
        url = reverse('ai_assistant:ai-seller-helper')

        # Anonymous -> 401
        res_anon = self.client.post(url, {'name_en': 'Brass Bell'})
        self.assertEqual(res_anon.status_code, status.HTTP_401_UNAUTHORIZED)

        # Customer -> 403
        self.client.force_authenticate(user=self.customer)
        res_cust = self.client.post(url, {'name_en': 'Brass Bell'})
        self.assertEqual(res_cust.status_code, status.HTTP_403_FORBIDDEN)

        # Seller with blank name -> 400
        self.client.force_authenticate(user=self.seller)
        res_blank = self.client.post(url, {'name_en': '   '})
        self.assertEqual(res_blank.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(GROQ_API_KEY='test-groq-key')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_seller_helper_groq_success(self, mock_urlopen):
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'name_ne': 'पित्तलको दियो बत्ती',
                'description_en': 'Handcrafted brass oil lamp ideal for Laxmi Puja.',
                'description_ne': 'लक्ष्मी पूजाको लागि हस्तनिर्मित पित्तलको दियो।',
                'suggested_category_id': self.cat_lamps.id,
            }
        )
        self.client.force_authenticate(user=self.seller)
        url = reverse('ai_assistant:ai-seller-helper')
        res = self.client.post(
            url,
            {'name_en': 'Handcrafted Brass Diyo', 'notes': 'Pure brass, medium size'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'groq')
        self.assertEqual(res.data['name_ne'], 'पित्तलको दियो बत्ती')
        self.assertEqual(res.data['suggested_category_id'], self.cat_lamps.id)
        self.assertEqual(res.data['suggested_category_name'], self.cat_lamps.name_en)

    @override_settings(GROQ_API_KEY='')
    def test_seller_helper_offline_fallback(self):
        self.client.force_authenticate(user=self.seller)
        url = reverse('ai_assistant:ai-seller-helper')
        res = self.client.post(
            url,
            {'name_en': 'Rose Dhoop Incense Cones', 'notes': '40 cones per box'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'local_fallback')
        self.assertTrue(res.data['description_en'])
        self.assertTrue(res.data['description_ne'])
        self.assertEqual(res.data['suggested_category_id'], self.cat_incense.id)

    # ------------------------------------------------------------------
    # 3. GET /api/ai/recommendations/?product_id=<id>
    # ------------------------------------------------------------------
    def test_recommendations_validation_and_priority(self):
        url = reverse('ai_assistant:ai-recommendations')

        # Missing product_id -> 400
        self.assertEqual(self.client.get(url).status_code, status.HTTP_400_BAD_REQUEST)
        # Non-integer -> 400
        self.assertEqual(
            self.client.get(url, {'product_id': 'abc'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        # Missing DB row -> 404
        self.assertEqual(
            self.client.get(url, {'product_id': 999999}).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        res = self.client.get(url, {'product_id': self.diyo_product.id})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['product_id'], self.diyo_product.id)
        recs = res.data['recommendations']
        self.assertLessEqual(len(recs), 5)
        rec_ids = [r['id'] for r in recs]

        # Excludes source product, zero-stock, unavailable, unverified
        self.assertNotIn(self.diyo_product.id, rec_ids)
        self.assertNotIn(self.zero_stock_product.id, rec_ids)
        self.assertNotIn(self.unavailable_product.id, rec_ids)
        self.assertNotIn(self.unverified_product.id, rec_ids)

        # Same-shop co-occurring festival items (dhoop / sindoor) rank above cross-shop
        self.assertIn(self.dhoop_product.id, rec_ids[:2])
        self.assertIn(self.sindoor_product.id, rec_ids[:2])

    # ------------------------------------------------------------------
    # 4. GET /api/ai/search/?q=<query>&city=<city>
    # ------------------------------------------------------------------
    def test_fuzzy_search_variants_city_and_visibility(self):
        url = reverse('ai_assistant:ai-search')

        empty_res = self.client.get(url, {'q': ''})
        self.assertEqual(empty_res.status_code, status.HTTP_200_OK)
        self.assertEqual(empty_res.data['products'], [])
        self.assertEqual(empty_res.data['festivals'], [])

        # Spelling variant "diya" matches "Clay Diyo Set" in Damak and excludes Itahari & bad stock
        diya_res = self.client.get(url, {'q': 'diya', 'city': 'Damak'})
        self.assertEqual(diya_res.status_code, status.HTTP_200_OK)
        prod_ids = [p['id'] for p in diya_res.data['products']]
        self.assertIn(self.diyo_product.id, prod_ids)
        self.assertNotIn(self.itahari_diyo.id, prod_ids)
        self.assertNotIn(self.zero_stock_product.id, prod_ids)
        self.assertNotIn(self.unavailable_product.id, prod_ids)
        self.assertNotIn(self.unverified_product.id, prod_ids)

        # Spelling variant "lakshmi" matches "Laxmi Puja"
        lakshmi_res = self.client.get(url, {'q': 'lakshmi'})
        self.assertEqual(lakshmi_res.status_code, status.HTTP_200_OK)
        fest_slugs = [f['slug'] for f in lakshmi_res.data['festivals']]
        self.assertIn('laxmi-puja', fest_slugs)

    # ------------------------------------------------------------------
    # 5. GET /api/ai/seller-demand/
    # ------------------------------------------------------------------
    def test_seller_demand_permissions_and_45_day_window(self):
        url = reverse('ai_assistant:ai-seller-demand')

        self.assertEqual(self.client.get(url).status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.customer)
        self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.seller)
        res = self.client.get(url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['window_days'], 45)
        self.assertTrue(res.data['has_shop'])

        alert_slugs = [a['festival_slug'] for a in res.data['alerts']]
        self.assertIn('laxmi-puja', alert_slugs)
        self.assertNotIn('far-future-parva', alert_slugs)
        self.assertNotIn('past-parva', alert_slugs)

        laxmi_alert = next(a for a in res.data['alerts'] if a['festival_slug'] == 'laxmi-puja')
        self.assertGreaterEqual(len(laxmi_alert['high_demand_items']), 3)
        low_stock_ids = {p['id'] for p in laxmi_alert['low_stock_products']}
        self.assertIn(self.dhoop_product.id, low_stock_ids)

    # ------------------------------------------------------------------
    # 6. POST /api/ai/scan-list/
    # ------------------------------------------------------------------
    def test_scan_list_auth_and_validation(self):
        url = reverse('ai_assistant:ai-scan-list')

        self.assertEqual(
            self.client.post(url, {'image_base64': 'aGVsbG8='}).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.client.force_authenticate(user=self.customer)

        # Invalid base64 -> 400
        res_bad = self.client.post(url, {'image_base64': 'not-valid-base64!!!'}, format='json')
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid mime_type -> 400
        valid_b64 = _make_test_image_b64('JPEG')
        res_mime = self.client.post(
            url,
            {'image_base64': valid_b64, 'mime_type': 'application/pdf'},
            format='json',
        )
        self.assertEqual(res_mime.status_code, status.HTTP_400_BAD_REQUEST)

        # Spoofed non-image bytes -> 400
        spoofed_b64 = base64.b64encode(b'not a real image payload').decode('ascii')
        res_spoof = self.client.post(
            url,
            {'image_base64': spoofed_b64, 'mime_type': 'image/jpeg'},
            format='json',
        )
        self.assertEqual(res_spoof.status_code, status.HTTP_400_BAD_REQUEST)

        # Oversized payload (> 5 MB) -> 400
        oversized = base64.b64encode(b'x' * (5 * 1024 * 1024 + 10)).decode('ascii')
        res_big = self.client.post(url, {'image_base64': oversized}, format='json')
        self.assertEqual(res_big.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(
        GROQ_API_KEY='test-groq-key',
        GROQ_VISION_MODEL='meta-llama/llama-4-scout-17b-16e-instruct',
    )
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_scan_list_groq_vision_matching(self, mock_urlopen):
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'items': [
                    {'raw_text': 'Clay diya set', 'quantity': '12 pcs'},
                    {'raw_text': 'Rare Himalayan Yak Butter', 'quantity': '500g'},
                ]
            }
        )
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-scan-list')
        valid_b64 = _make_test_image_b64('JPEG', include_exif=True)

        res = self.client.post(
            url,
            {
                'image_base64': f'data:image/jpeg;base64,{valid_b64}',
                'mime_type': 'image/jpeg',
                'city': 'Damak',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'groq')
        self.assertEqual(res.data['unmatched_count'], 1)
        self.assertEqual(len(res.data['extracted_items']), 2)
        self.assertEqual(
            res.data['extracted_items'][0]['matched_product']['id'],
            self.diyo_product.id,
        )
        self.assertIsNone(res.data['extracted_items'][1]['matched_product'])

        # Confirm EXIF metadata was completely stripped before sending to Groq Vision
        sent_req = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))
        sent_url = sent_req['messages'][1]['content'][1]['image_url']['url']
        sent_b64 = sent_url.split(';base64,', 1)[1]
        sent_bytes = base64.b64decode(sent_b64)
        self.assertNotIn(b'TestCameraMake', sent_bytes)
        self.assertNotIn(b'SecretLocationNote', sent_bytes)
        with Image.open(io.BytesIO(sent_bytes)) as clean_img:
            self.assertEqual(clean_img.format, 'JPEG')
            self.assertEqual(len(clean_img.getexif()), 0)

    @override_settings(GROQ_API_KEY='')
    def test_scan_list_missing_key_graceful_fallback(self):
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-scan-list')
        valid_b64 = _make_test_image_b64('PNG')

        res = self.client.post(
            url,
            {'image_base64': valid_b64, 'mime_type': 'image/png'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'local_fallback')
        self.assertEqual(res.data['extracted_items'], [])
        self.assertEqual(res.data['unmatched_count'], 0)

    @override_settings(GROQ_API_KEY='test-groq-key')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_scan_list_network_error_graceful_fallback(self, mock_urlopen):
        mock_urlopen.side_effect = URLError('Network unreachable')
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-scan-list')
        valid_b64 = _make_test_image_b64('JPEG')

        res = self.client.post(
            url,
            {'image_base64': valid_b64, 'mime_type': 'image/jpeg'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'local_fallback')


    # ------------------------------------------------------------------
    # 7. POST /api/ai/celebration-packages/ & Guest-Scaled RAG Chat
    # ------------------------------------------------------------------
    def _seed_scaling_catalog_for_festival(self):
        cat_food = Category.objects.create(
            name_en='Prasad & Sweets',
            name_ne='प्रसाद र मिठाई',
            slug='prasad-sweets-scale-test',
            order=10,
        )
        cat_brass = Category.objects.create(
            name_en='Brassware & Vessels',
            name_ne='पित्तलका भाँडा',
            slug='brassware-scale-test',
            order=11,
        )
        self.sagun_product = Product.objects.create(
            shop=self.damak_shop,
            category=cat_food,
            name_en='Dry Fruits Sagun Pack',
            name_ne='सगुन ड्राइ फ्रुट्स प्याक',
            description_en='Assorted almonds, cashews, walnuts and prasad sweets for guests.',
            price=Decimal('220.00'),
            unit='per pack',
            stock=50,
            is_available=True,
        )
        self.bell_product = Product.objects.create(
            shop=self.damak_shop,
            category=cat_brass,
            name_en='Brass Puja Bell (Ghanti)',
            name_ne='पित्तलको घण्टी',
            description_en='Traditional hand bell for daily puja.',
            price=Decimal('380.00'),
            unit='per piece',
            stock=15,
            is_available=True,
        )
        self.sakela_fest = Festival.objects.create(
            slug='sakela-udhauli-ai-test',
            name_en='Sakela Udhauli',
            name_ne='साकेला उधौली',
            tradition='kirat',
            date_start=timezone.localdate() + timedelta(days=19),
            bs_year=2083,
            bs_month=9,
            bs_day=9,
        )
        PujaItem.objects.create(
            festival=self.sakela_fest,
            name_en='Brass Kalash',
            name_ne='कलश',
            quantity='1 piece',
            is_essential=True,
            product=self.kalash_product,
        )
        PujaItem.objects.create(
            festival=self.sakela_fest,
            name_en='Clay Diyo Set',
            name_ne='दियो',
            quantity='1 set',
            is_essential=True,
            product=self.diyo_product,
        )
        PujaItem.objects.create(
            festival=self.sakela_fest,
            name_en='Dry Fruits Sagun',
            name_ne='सगुन',
            quantity='2 packs',
            is_essential=True,
            product=self.sagun_product,
        )

    def test_classify_product_scaling_categories(self):
        self._seed_scaling_catalog_for_festival()
        self.assertEqual(classify_product_scaling(self.kalash_product), 'fixed_sacred')
        self.assertEqual(classify_product_scaling(self.bell_product), 'fixed_sacred')
        self.assertEqual(classify_product_scaling(self.diyo_product), 'decor_lighting')
        self.assertEqual(classify_product_scaling(self.sagun_product), 'consumable_food')

    @override_settings(GROQ_API_KEY='')
    def test_celebration_packages_scaling_invariants_and_offline_resilience(self):
        self._seed_scaling_catalog_for_festival()
        url = reverse('ai_assistant:ai-celebration-packages')

        # Anonymous request allowed (AllowAny)
        res_5_puja = self.client.post(
            url,
            {
                'festival_id': self.sakela_fest.id,
                'guest_count': 5,
                'space_size': 'puja_room',
                'city': 'Damak',
                'budget_npr': 2500,
                'language': 'en',
            },
            format='json',
        )
        self.assertEqual(res_5_puja.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_5_puja.data['packages']), 3)
        self.assertEqual(res_5_puja.data['event']['slug'], 'sakela-udhauli-ai-test')
        self.assertTrue(res_5_puja.data['ai_advice']['en'])
        self.assertTrue(res_5_puja.data['ai_advice']['ne'])

        res_30_full = self.client.post(
            url,
            {
                'festival_id': self.sakela_fest.id,
                'guest_count': 30,
                'space_size': 'full_home',
                'city': 'Damak',
            },
            format='json',
        )
        self.assertEqual(res_30_full.status_code, status.HTTP_200_OK)

        res_40_courtyard = self.client.post(
            url,
            {
                'festival_id': self.sakela_fest.id,
                'guest_count': 40,
                'space_size': 'courtyard',
                'city': 'Damak',
            },
            format='json',
        )
        self.assertEqual(res_40_courtyard.status_code, status.HTTP_200_OK)

        def _by_tier(resp_data):
            return {pkg['tier']: pkg for pkg in resp_data['packages']}

        def _item_qty(pkg, product_id):
            return next(
                it['quantity'] for it in pkg['items'] if it['product_id'] == product_id
            )

        for resp_data in (res_5_puja.data, res_30_full.data, res_40_courtyard.data):
            tiers = _by_tier(resp_data)
            self.assertTrue(tiers['standard']['recommended'])
            # Invariant: essential <= standard <= grand
            self.assertLessEqual(
                tiers['essential']['total_amount'], tiers['standard']['total_amount']
            )
            self.assertLessEqual(
                tiers['standard']['total_amount'], tiers['grand']['total_amount']
            )

        std_5_puja = _by_tier(res_5_puja.data)['standard']
        std_30_full = _by_tier(res_30_full.data)['standard']
        std_40_court = _by_tier(res_40_courtyard.data)['standard']

        # Invariant 1: fixed_sacred stays 1 at both 5 and 40 guests
        self.assertEqual(_item_qty(std_5_puja, self.kalash_product.id), 1)
        self.assertEqual(_item_qty(std_40_court, self.kalash_product.id), 1)

        # Invariant 2: consumable_food strictly increases from 5 to 30 guests
        self.assertLess(
            _item_qty(std_5_puja, self.sagun_product.id),
            _item_qty(std_30_full, self.sagun_product.id),
        )

        # Invariant 3: decor_lighting strictly increases puja_room -> full_home -> courtyard
        diyo_puja = _item_qty(std_5_puja, self.diyo_product.id)
        diyo_full = _item_qty(std_30_full, self.diyo_product.id)
        diyo_court = _item_qty(std_40_court, self.diyo_product.id)
        self.assertLess(diyo_puja, diyo_full)
        self.assertLess(diyo_full, diyo_court)

        # Verify within_budget boolean when budget supplied
        ess_5 = _by_tier(res_5_puja.data)['essential']
        self.assertIsNotNone(ess_5['within_budget'])

    @override_settings(GROQ_API_KEY='test-groq-key')
    @patch('apps.ai_assistant.groq_client.urllib.request.urlopen')
    def test_chat_detects_guest_count_and_injects_scaling_guidance(self, mock_urlopen):
        self._seed_scaling_catalog_for_festival()
        mock_urlopen.return_value = _mock_groq_urlopen_response(
            {
                'reply': 'For 25 people at Sakela Udhauli, keep 1 Brass Kalash and scale Sagun packs to 4.',
                'product_ids': [self.kalash_product.id, self.sagun_product.id],
            }
        )
        self.client.force_authenticate(user=self.customer)
        url = reverse('ai_assistant:ai-chat')
        res = self.client.post(
            url,
            {
                'message': 'What do I need for 25 people for Sakela Udhauli?',
                'city': 'Damak',
                'language': 'en',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'groq')

        sent_messages = json.loads(mock_urlopen.call_args[0][0].data.decode('utf-8'))['messages']
        system_prompt = sent_messages[0]['content']
        user_payload = json.loads(sent_messages[-1]['content'])
        self.assertIn('guest_scaling_guidance', system_prompt)
        guidance = user_payload.get('guest_scaling_guidance')
        self.assertIsNotNone(guidance)
        self.assertEqual(guidance['guest_count'], 25)
        self.assertIn('25 guests', guidance['rules_en'])

        # Offline fallback also includes guest scaling guidance automatically
        with override_settings(GROQ_API_KEY=''):
            offline_res = self.client.post(
                url,
                {
                    'message': 'What do I need for 25 people for Sakela Udhauli?',
                    'city': 'Damak',
                    'language': 'en',
                },
                format='json',
            )
            self.assertEqual(offline_res.status_code, status.HTTP_200_OK)
            self.assertEqual(offline_res.data['source'], 'local_fallback')
            self.assertIn('25 guests', offline_res.data['reply'])
