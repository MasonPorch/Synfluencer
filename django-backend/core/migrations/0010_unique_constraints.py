# Add unique constraints discovered by the race-condition audit:
#
#   1. Like(user, post) — the toggle-like endpoint used to do
#      `select_for_update().first()` then conditionally create. That
#      lock only attaches to rows that EXIST, so two parallel
#      workers could both see "no existing Like" and both
#      INSERT — double-awarding +5 influence per real like. Adding
#      this constraint makes the second INSERT raise IntegrityError
#      which posts_views.post_toggle_like now catches and treats as
#      "already liked" (no double-award).
#
#   2. DeviceToken(user, token) — same shape, different table. APNs /
#      FCM tokens can land twice if the iOS / Android client retries
#      register before the previous POST commits, leaving the user
#      with duplicate active tokens and getting every push twice.
#      Constraint forces register to become update_or_create.
#
# Both constraints are name-prefixed `syn_*_uniq` to match the
# existing db_table convention. PostgreSQL applies them as a
# UNIQUE INDEX which doubles as a query index for the common
# lookups (Like.objects.filter(user=u, post=p), DeviceToken lookup
# by (user, token) during register).
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0009_backfill_token_version"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="like",
            constraint=models.UniqueConstraint(
                fields=["user", "post"],
                name="syn_likes_user_post_uniq",
            ),
        ),
        migrations.AddConstraint(
            model_name="devicetoken",
            constraint=models.UniqueConstraint(
                fields=["user", "token"],
                name="syn_devicetokens_user_token_uniq",
            ),
        ),
    ]
