from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.authentication.models import DeliveryPartnerProfile
from apps.authentication.session_tokens import demo_seed_password, seed_demo_account

User = get_user_model()

SEED_RIDERS = [
    {
        'username': 'rider_damak',
        'email': 'rider_damak@chaadbaad.local',
        'first_name': 'Ramesh',
        'last_name': 'Tamang',
        'city': 'Damak',
        'phone': '9842011101',
        'vehicle_type': DeliveryPartnerProfile.VehicleType.MOTORBIKE,
        'vehicle_number': 'Pradesh 1-02-045 Pa 1234',
    },
    {
        'username': 'rider_birtamod',
        'email': 'rider_birtamod@chaadbaad.local',
        'first_name': 'Suman',
        'last_name': 'Limbu',
        'city': 'Birtamod',
        'phone': '9842011102',
        'vehicle_type': DeliveryPartnerProfile.VehicleType.SCOOTER,
        'vehicle_number': 'Pradesh 1-01-012 Pa 5678',
    },
    {
        'username': 'rider_itahari',
        'email': 'rider_itahari@chaadbaad.local',
        'first_name': 'Bikash',
        'last_name': 'Rai',
        'city': 'Itahari',
        'phone': '9842011103',
        'vehicle_type': DeliveryPartnerProfile.VehicleType.MOTORBIKE,
        'vehicle_number': 'Pradesh 1-02-078 Pa 9012',
    },
]


class Command(BaseCommand):
    help = 'Seed 3 demo Koshi Province delivery riders idempotently.'

    @transaction.atomic
    def handle(self, *args, **options):
        password = demo_seed_password()
        created_count = 0
        updated_count = 0

        for spec in SEED_RIDERS:
            user, created = seed_demo_account(
                username=spec['username'],
                defaults={
                    'email': spec['email'],
                    'first_name': spec['first_name'],
                    'last_name': spec['last_name'],
                    'role': User.Role.DELIVERY,
                    'city': spec['city'],
                    'phone_number': spec['phone'],
                    'is_active': True,
                },
                password=password,
            )

            DeliveryPartnerProfile.objects.update_or_create(
                user=user,
                defaults={
                    'city': spec['city'],
                    'phone': spec['phone'],
                    'vehicle_type': spec['vehicle_type'],
                    'vehicle_number': spec['vehicle_number'],
                    'is_available': True,
                },
            )

            if created:
                created_count += 1
                self.stdout.write(f"  Created rider: {spec['username']} ({spec['city']})")
            else:
                updated_count += 1
                self.stdout.write(f"  Updated rider: {spec['username']} ({spec['city']})")

        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded Koshi Province riders (created={created_count}, updated={updated_count}).'
            )
        )
