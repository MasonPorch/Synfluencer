# Invalidate every JWT issued BEFORE the token_version revocation
# system landed (migration 0007). 0007 added the column with default
# 0; the issuance code (auth.py:make_token) reads the user's current
# token_version and stamps it into every new JWT.
#
# Without this migration: any JWT from BEFORE 0007 carries no `tv`
# claim, decode_token defaults it to 0, the user row also has tv=0,
# so revocation is a no-op for pre-0007 tokens. Effective JWT
# lifetime for compromised pre-0007 tokens = full 7-day TTL, with
# zero revocation. logout() bumps the version for future tokens but
# can't reach already-cached JWTs.
#
# Fix: bump every existing user's token_version by 1. The next
# auth check on any cached JWT sees `tv=0` in the token vs
# `token_version=1` on the row, mismatch → 401 → user re-logs in
# and gets a fresh JWT with tv=1.
#
# This is a one-shot cleanup. Subsequent revocation via logout /
# password-reset / disable-account works normally afterwards.
from django.db import migrations
from django.db.models import F


def bump_all_users(apps, schema_editor):
    User = apps.get_model("core", "User")
    User.objects.update(token_version=F("token_version") + 1)


def noop_reverse(apps, schema_editor):
    # Reverse can't tell which users had been bumped vs reset;
    # safest reverse is no-op. The forward bump can be re-applied
    # at any time without data loss.
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0008_user_email_verified"),
    ]

    operations = [
        migrations.RunPython(bump_all_users, noop_reverse),
    ]
