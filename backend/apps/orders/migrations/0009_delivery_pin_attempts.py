from django.db import migrations, models
from django.db.migrations.exceptions import IrreversibleError


def protect_pin_failures(apps, schema_editor):
    orders = apps.get_model('orders', 'Order').objects.using(schema_editor.connection.alias)
    if orders.exclude(delivery_pin_failures=[]).exists():
        raise IrreversibleError('Order delivery PIN failure history must be preserved.')


class Migration(migrations.Migration):

    dependencies = [
        ('orders', '0008_order_rider_location'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='delivery_pin_failures',
            field=models.JSONField(
                default=list, db_default=models.Value([], output_field=models.JSONField()), editable=False,
            ),
        ),
        migrations.RunPython(migrations.RunPython.noop, protect_pin_failures),
    ]
