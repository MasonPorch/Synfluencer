# Generated for JWT revocation — see core/auth.py:bump_token_version.
#
# Adds a small integer counter to every User row. Bumping this
# value invalidates every JWT outstanding for the user (each JWT
# embeds the token_version-at-issue-time as a `tv` claim, and the
# auth check refuses tokens whose `tv` no longer matches).
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0006_devicetoken"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="token_version",
            field=models.IntegerField(default=0),
        ),
    ]
