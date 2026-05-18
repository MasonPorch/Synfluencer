"""Route map for the core app — all under /api/ in project urls,
except the unlisted /event/{code} and /legal/{slug} which mount
at the project root via synbackend/urls.py."""
from django.urls import path
from . import views
from . import public_views as pv

urlpatterns = [
    # ── Auth (Phase 1) ──────────────────────────
    path("auth/register", views.register,        name="register"),
    path("auth/login",    views.login,           name="login"),
    path("auth/me",       views.me,              name="me"),
    path("auth/logout",   views.logout,          name="logout"),
    path("auth/disable",  views.disable_account, name="disable"),
    path("auth/delete",   views.delete_account,  name="delete_account"),

    # ── Public endpoint groups (Phase 2) ────────
    path("region",          pv.region,             name="region"),
    path("contact",         pv.contact,            name="contact"),
    path("contests/enter",  pv.contest_enter,      name="contest_enter"),
    path("event-drops",     pv.event_drop_create,  name="event_drop_create"),
    path("waitlist",        pv.waitlist_signup,    name="waitlist"),
    path("waitlist/stats",  pv.waitlist_stats,     name="waitlist_stats"),
]

