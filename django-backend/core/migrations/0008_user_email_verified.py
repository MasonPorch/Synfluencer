# Generated for email-verification flow.
# Adds `email_verified` (bool, default False) and `email_verified_at`
# (datetime, nullable) to User. Backfills nothing — existing accounts
# stay unverified until they explicitly verify (or an admin sets it
# manually via Django admin).
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0007_user_token_version"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="email_verified",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="user",
            name="email_verified_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
