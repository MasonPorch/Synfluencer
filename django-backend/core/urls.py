"""Route map for the core app — all under /api/ in project urls,
except the unlisted /event/{code} and /legal/{slug} which mount
at the project root via synbackend/urls.py."""
from django.urls import path
from . import views
from . import public_views as pv
from . import gigs_views as gv

urlpatterns = [
    # ── Auth (Phase 1) ──────────────────────────
    path("auth/register", views.register,        name="register"),
    path("auth/login",    views.login,           name="login"),
    path("auth/me",       views.me,              name="me"),
    path("auth/logout",   views.logout,          name="logout"),
    path("auth/disable",  views.disable_account, name="disable"),
    path("auth/delete",   views.delete_account,  name="delete_account"),

    # ── Public endpoint groups (Phase 2a) ───────
    path("region",          pv.region,             name="region"),
    path("contact",         pv.contact,            name="contact"),
    path("contests/enter",  pv.contest_enter,      name="contest_enter"),
    path("event-drops",     pv.event_drop_create,  name="event_drop_create"),
    path("waitlist",        pv.waitlist_signup,    name="waitlist"),
    path("waitlist/stats",  pv.waitlist_stats,     name="waitlist_stats"),

    # ── Brand verification (Phase 2b) ───────────
    path("brand-verification",         gv.brand_verification_submit,
         name="brand_verify_submit"),
    path("brand-verification/status",  gv.brand_verification_status,
         name="brand_verify_status"),
    path("admin/brand-verifications",  gv.admin_list_brand_verifications,
         name="brand_verify_admin_list"),
    path("admin/brand-verifications/<int:vid>/approve",
         gv.admin_approve_brand, name="brand_verify_approve"),
    path("admin/brand-verifications/<int:vid>/reject",
         gv.admin_reject_brand,  name="brand_verify_reject"),

    # ── Direct offers (Phase 2b) ────────────────
    path("direct-offers",                 gv.direct_offer_create,   name="offer_create"),
    path("direct-offers/inbox",           gv.direct_offer_inbox,    name="offer_inbox"),
    path("direct-offers/sent",            gv.direct_offer_sent,     name="offer_sent"),
    path("direct-offers/<int:oid>/accept", gv.direct_offer_accept,   name="offer_accept"),
    path("direct-offers/<int:oid>/decline",gv.direct_offer_decline,  name="offer_decline"),
    path("direct-offers/<int:oid>/withdraw",gv.direct_offer_withdraw, name="offer_withdraw"),

    # ── Gigs marketplace (Phase 2b) ─────────────
    # GET → public list ; POST → verified-brand create.
    path("gigs",                  gv.gigs_list_or_create, name="gigs_list_or_create"),
    path("gigs/<int:gid>",        gv.gigs_delete,         name="gigs_delete"),
    path("gigs/<int:gid>/apply",  gv.gigs_apply,          name="gigs_apply"),
    path("gigs/<int:gid>/applicants", gv.gigs_applicants, name="gigs_applicants"),
]

