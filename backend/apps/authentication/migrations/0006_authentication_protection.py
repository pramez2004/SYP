import django.db.models.deletion
import django.db.models.functions.text
import uuid
from django.conf import settings
from django.db import migrations, models
from django.db.migrations.exceptions import IrreversibleError


def reject_identity_collisions(apps, schema_editor):
    users = apps.get_model('authentication', 'User').objects.using(schema_editor.connection.alias)
    for field in ('username', 'email'):
        collisions = users.annotate(
            normalized=django.db.models.functions.text.Lower(field),
        ).values('normalized').annotate(total=models.Count('pk')).filter(total__gt=1)
        if collisions.exists():
            raise RuntimeError(f'Case-insensitive {field} collisions must be resolved before migration.')


def protect_auth_state(apps, schema_editor):
    db = schema_editor.connection.alias
    if any(apps.get_model('authentication', name).objects.using(db).exists() for name in (
        'AuthRateBucket', 'RecoveryIdentity', 'PasswordResetChallenge',
    )) or apps.get_model('authentication', 'User').objects.using(db).exclude(auth_revision=1).exists():
        raise IrreversibleError('Authentication security state must be preserved.')


class Migration(migrations.Migration):

    dependencies = [
        ('auth', '0012_alter_user_first_name_max_length'),
        ('authentication', '0005_location_access_revision'),
    ]

    operations = [
        migrations.CreateModel(
            name='AuthRateBucket',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('scope', models.CharField(max_length=24)),
                ('key', models.CharField(max_length=64)),
                ('window_start', models.DateTimeField()),
                ('touched_at', models.DateTimeField(db_index=True)),
                ('count', models.PositiveSmallIntegerField(default=0)),
            ],
        ),
        migrations.CreateModel(
            name='PasswordResetChallenge',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('purpose', models.CharField(default='password_reset', editable=False, max_length=24)),
                ('revision', models.PositiveBigIntegerField(null=True)),
                ('issued_at', models.DateTimeField()),
                ('expires_at', models.DateTimeField(db_index=True)),
                ('next_issue_at', models.DateTimeField()),
                ('active', models.BooleanField(default=True)),
                ('failures', models.PositiveSmallIntegerField(default=0)),
                ('consumed_at', models.DateTimeField(null=True)),
                ('verifier', models.CharField(blank=True, editable=False, max_length=64)),
                ('dispatch_state', models.CharField(choices=[('decoy', 'Decoy'), ('pending', 'Pending'), ('sending', 'Sending'), ('retry_wait', 'Retry wait'), ('sent', 'Sent'), ('failed', 'Failed'), ('uncertain', 'Uncertain'), ('cancelled', 'Cancelled'), ('expired', 'Expired')], max_length=12)),
                ('claim', models.UUIDField(editable=False, null=True)),
                ('delivery_attempts', models.PositiveSmallIntegerField(default=0)),
                ('retry_at', models.DateTimeField(null=True)),
            ],
        ),
        migrations.CreateModel(
            name='RecoveryIdentity',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('key', models.CharField(max_length=64, unique=True)),
                ('touched_at', models.DateTimeField(db_index=True)),
                ('issue_window_start', models.DateTimeField(null=True)),
                ('issue_count', models.PositiveSmallIntegerField(default=0)),
                ('failure_times', models.JSONField(default=list)),
            ],
        ),
        migrations.AddField(
            model_name='user',
            name='auth_revision',
            field=models.PositiveBigIntegerField(default=1, db_default=1, editable=False),
        ),
        migrations.RunPython(reject_identity_collisions, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name='user',
            constraint=models.UniqueConstraint(django.db.models.functions.text.Lower('username'), name='auth_username_ci_unique'),
        ),
        migrations.AddConstraint(
            model_name='user',
            constraint=models.UniqueConstraint(django.db.models.functions.text.Lower('email'), name='auth_email_ci_unique'),
        ),
        migrations.AddConstraint(
            model_name='authratebucket',
            constraint=models.UniqueConstraint(fields=('scope', 'key'), name='auth_rate_scope_key_unique'),
        ),
        migrations.AddField(
            model_name='passwordresetchallenge',
            name='user',
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name='passwordresetchallenge',
            name='identity',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='challenges', to='authentication.recoveryidentity'),
        ),
        migrations.AddIndex(
            model_name='passwordresetchallenge',
            index=models.Index(fields=['dispatch_state', 'issued_at'], name='auth_reset_dispatch_idx'),
        ),
        migrations.AddConstraint(
            model_name='passwordresetchallenge',
            constraint=models.UniqueConstraint(condition=models.Q(('active', True)), fields=('identity', 'purpose'), name='auth_reset_current_identity'),
        ),
        migrations.AddConstraint(
            model_name='passwordresetchallenge',
            constraint=models.CheckConstraint(condition=models.Q(('delivery_attempts__lte', 2), ('failures__lte', 5)), name='auth_reset_attempts_bounded'),
        ),
        migrations.RunPython(migrations.RunPython.noop, protect_auth_state),
    ]
