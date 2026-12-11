from django.db import migrations
from django.db.migrations.exceptions import IrreversibleError


def retire_legacy_proofs(apps, schema_editor):
    records = apps.get_model('authentication', 'PasswordResetOTP').objects.using(schema_editor.connection.alias)
    records.update(code_hash='')


def protect_retired_history(apps, schema_editor):
    records = apps.get_model('authentication', 'PasswordResetOTP').objects.using(schema_editor.connection.alias)
    if records.exists():
        raise IrreversibleError('Retired password reset proof cannot be recreated.')


class Migration(migrations.Migration):
    dependencies = [
        ('authentication', '0006_authentication_protection'),
    ]

    operations = [
        migrations.RunPython(retire_legacy_proofs, protect_retired_history),
    ]
