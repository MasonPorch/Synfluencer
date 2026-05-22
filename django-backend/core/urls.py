"""Route map for the core app — all under /api/ in project urls,
except the unlisted /event/{code} and /legal/{slug} which mount
at the project root via synbackend/urls.py."""
from django.urls import path
from . import views
from . import public_views as pv
from . import gigs_views as gv
from . import posts_views as posts
from . import crm_views as crm
from . import media_views as media
from . import live_views as live
from . import listings_views as listings
from . import device_token_views as devtok
from . import geocode_views as geo

urlpatterns = [
    # ── Auth (Phase 1) ──────────────────────────
    path("auth/register", views.register,        name="register"),
    path("auth/login",    views.login,           name="login"),
    path("auth/me",       views.me,              name="me"),
    path("auth/logout",   views.logout,          name="logout"),
    path("auth/disable",  views.disable_account, name="disable"),
    path("auth/delete",   views.delete_account,  name="delete_account"),
    path("auth/password-reset/request", views.password_reset_request,
         name="password_reset_request"),
    path("auth/password-reset/confirm", views.password_reset_confirm,
         name="password_reset_confirm"),
    path("auth/verify-email/request", views.verify_email_request,
         name="verify_email_request"),
    path("auth/verify-email/confirm", views.verify_email_confirm,
         name="verify_email_confirm"),

    # ── Geocode proxy (backend bot-fronts nominatim) ─
    path("geocode/search",  geo.geocode_search,  name="geocode_search"),
    path("geocode/reverse", geo.geocode_reverse, name="geocode_reverse"),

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

    # ── Posts + likes + feed (Phase 3.5) ────────
    path("posts",                  posts.posts_list_or_create, name="posts_list_or_create"),
    path("posts/following",        posts.posts_following,      name="posts_following"),
    path("posts/<int:post_id>",    posts.post_delete,          name="post_delete"),
    path("posts/<int:post_id>/like", posts.post_toggle_like,   name="post_toggle_like"),

    # ── CRM (Phase 3.5) ─────────────────────────
    path("crm/contacts",                       crm.contacts_list_or_create,
         name="crm_contacts"),
    path("crm/contacts/<int:contact_id>",      crm.contact_detail,
         name="crm_contact_detail"),
    path("crm/contacts/<int:contact_id>/messages",
         crm.contact_message_create, name="crm_contact_message"),
    path("crm/contacts/<int:contact_id>/activities",
         crm.contact_activity_create, name="crm_contact_activity"),
    path("crm/stats",                          crm.crm_stats,
         name="crm_stats"),

    # ── Media uploads (Phase 3.5) ───────────────
    path("upload",        media.upload_media,  name="upload_media"),
    path("me/avatar",     media.upload_avatar, name="upload_avatar"),

    # ── Live streaming (Phase 3.5, HTTP-only) ───
    path("live/start",                    live.live_start,   name="live_start"),
    path("live/active",                   live.live_active,  name="live_active"),
    path("live/<int:stream_id>",          live.live_detail,  name="live_detail"),
    path("live/<int:stream_id>/end",      live.live_end,     name="live_end"),

    # ── Services marketplace (Phase 5 — Fiverr-style creator→buyer) ──
    path("listings",                       listings.listings_list_or_create,
         name="listings_list_or_create"),
    path("listings/categories",            listings.listing_categories,
         name="listing_categories"),
    path("listings/<int:listing_id>",      listings.listing_detail,
         name="listing_detail"),
    path("listings/<int:listing_id>/inquire", listings.listing_inquire,
         name="listing_inquire"),
    path("me/listings",                    listings.my_listings,
         name="my_listings"),
    path("me/inquiries/inbox",             listings.my_inquiries_inbox,
         name="my_inquiries_inbox"),
    path("me/inquiries/sent",              listings.my_inquiries_sent,
         name="my_inquiries_sent"),

    # ── Push notifications (device tokens) ──────
    path("me/device-tokens",               devtok.register_device_token,
         name="device_token_register"),
    path("me/device-tokens/<str:token>",   devtok.unregister_device_token,
         name="device_token_unregister"),
]

