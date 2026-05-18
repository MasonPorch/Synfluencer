"""
Initial migration for the core app.

Targets the SAME database that the FastAPI side already manages.
On production Postgres:
    python manage.py migrate --fake-initial
will register this migration without trying to re-create the table
(it's already there, populated by SQLAlchemy).

On a fresh SQLite dev database:
    python manage.py migrate
will create the table from scratch with the EXACT same shape as
the SQLAlchemy User model — same columns, same indexes, same
unique constraints. Verified by side-by-side schema comparison.
"""
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True
    dependencies = []

    operations = [
        migrations.CreateModel(
            name="User",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("email", models.CharField(db_index=True, max_length=255, unique=True)),
                ("username", models.CharField(db_index=True, max_length=80, unique=True)),
                ("display_name", models.CharField(default="", max_length=120)),
                ("hashed_pw", models.CharField(max_length=255)),
                ("avatar_color", models.CharField(default="#FF3CAC", max_length=20)),
                ("bio", models.TextField(default="")),
                ("age", models.IntegerField(default=0)),
                ("interests", models.TextField(default="")),
                ("following", models.TextField(default="")),
                ("avatar_url", models.TextField(default="")),
                ("bio_links", models.TextField(default="")),
                ("tier", models.CharField(default="Scout", max_length=50)),
                ("influence_score", models.IntegerField(default=0)),
                ("is_active", models.BooleanField(default=True)),
                ("is_admin", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
            ],
            options={
                "db_table": "syn_users",
            },
        ),
    ]
