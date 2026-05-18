"""
Django models that map 1:1 onto the existing SQLAlchemy schema in
main.py. Same table names (syn_users etc.), same columns, same
types, same indexes. This lets Django read/write the SAME Postgres
rows that the FastAPI side already serves.

Important nuances:
  * id columns are explicitly BigIntegerField with auto so they match
    SQLAlchemy's Integer primary_key — Django's default BigAutoField
    yields an identical schema.
  * `created_at = DateTimeField(auto_now_add=True)` matches
    `server_default=func.now()` for new rows. For existing rows
    Django doesn't touch the value.
  * NO Django auth integration on the User model — it's a plain
    model, not AbstractUser. We don't want Django to add columns
    like last_login / date_joined that the syn_users table doesn't
    have. Auth happens via our custom JWTAuthentication class.
"""
from django.db import models


class User(models.Model):
    """Mirror of main.py's User → syn_users table."""

    email = models.CharField(max_length=255, unique=True, db_index=True)
    username = models.CharField(max_length=80, unique=True, db_index=True)
    display_name = models.CharField(max_length=120, default="")
    hashed_pw = models.CharField(max_length=255)
    avatar_color = models.CharField(max_length=20, default="#FF3CAC")
    bio = models.TextField(default="")
    age = models.IntegerField(default=0)
    interests = models.TextField(default="")        # comma-separated tags
    following = models.TextField(default="")        # comma-separated user IDs
    avatar_url = models.TextField(default="")
    bio_links = models.TextField(default="")
    tier = models.CharField(max_length=50, default="Scout")
    influence_score = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)
    is_admin = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_users"
        managed = True   # We DO want migrations to manage this for SQLite dev.
                         # On production Postgres, run `migrate --fake-initial`
                         # so Django recognises the existing FastAPI-created
                         # table without trying to re-create it.

    # ── DRF compatibility shims ────────────────────────────────
    # Our custom auth class needs `is_authenticated` to behave like
    # Django's AbstractUser. Since we're NOT extending AbstractUser
    # we synthesise these attributes manually.
    @property
    def is_authenticated(self):
        return True

    @property
    def is_anonymous(self):
        return False

    def __str__(self):
        return self.username or self.email
