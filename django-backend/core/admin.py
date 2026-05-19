"""
Django admin registration — free CRUD UI at /admin for every
table once we wire DJANGO admin auth in. For now (Phase 1/2),
the admin app isn't mounted in urls.py because we're not using
Django's contrib.auth user model. When we eventually flip to
session-auth, mount it with one line in synbackend/urls.py:
    path("admin/", admin.site.urls),

The list_display / list_filter / search_fields below are tuned
to match the columns most often filtered/sorted in the FastAPI
admin endpoints — verbatim use of the same query patterns.
"""
from django.contrib import admin
from . import models


# ── User + social ─────────────────────────────────────────────
@admin.register(models.User)
class UserAdmin(admin.ModelAdmin):
    list_display  = ("id", "email", "username", "display_name", "tier",
                     "influence_score", "is_active", "is_admin", "created_at")
    list_filter   = ("is_active", "is_admin", "tier")
    search_fields = ("email", "username", "display_name")
    readonly_fields = ("created_at",)
    ordering = ("-created_at",)


@admin.register(models.Post)
class PostAdmin(admin.ModelAdmin):
    list_display  = ("id", "author", "caption", "tag", "pts", "created_at")
    list_filter   = ("tag",)
    search_fields = ("caption", "author__username", "author__email")
    readonly_fields = ("created_at",)
    ordering = ("-created_at",)
    raw_id_fields = ("author",)


@admin.register(models.Like)
class LikeAdmin(admin.ModelAdmin):
    list_display  = ("id", "user", "post", "created_at")
    raw_id_fields = ("user", "post")
    ordering = ("-created_at",)


@admin.register(models.Sponsor)
class SponsorAdmin(admin.ModelAdmin):
    list_display  = ("id", "owner", "company", "status", "deal_summary", "created_at")
    list_filter   = ("status",)
    search_fields = ("company", "deal_summary", "owner__username")
    raw_id_fields = ("owner",)
    ordering = ("-created_at",)


# ── DM messaging ──────────────────────────────────────────────
@admin.register(models.DMThread)
class DMThreadAdmin(admin.ModelAdmin):
    list_display  = ("id", "owner", "contact_name", "platform", "unread", "updated_at")
    list_filter   = ("platform", "unread")
    search_fields = ("contact_name", "owner__username")
    raw_id_fields = ("owner",)


@admin.register(models.DMMessage)
class DMMessageAdmin(admin.ModelAdmin):
    list_display  = ("id", "thread", "from_me", "body", "created_at")
    list_filter   = ("from_me",)
    raw_id_fields = ("thread",)


# ── CRM ───────────────────────────────────────────────────────
@admin.register(models.Contact)
class ContactAdmin(admin.ModelAdmin):
    list_display  = ("id", "owner", "name", "company", "stage",
                     "priority", "deal_value", "updated_at")
    list_filter   = ("stage", "priority", "platform")
    search_fields = ("name", "company", "email", "owner__username")
    raw_id_fields = ("owner",)


@admin.register(models.ContactMessage)
class ContactMessageAdmin(admin.ModelAdmin):
    list_display  = ("id", "contact", "from_me", "body", "created_at")
    raw_id_fields = ("contact",)


@admin.register(models.ContactActivity)
class ContactActivityAdmin(admin.ModelAdmin):
    list_display  = ("id", "contact", "type", "body", "created_at")
    list_filter   = ("type",)
    raw_id_fields = ("contact",)


# ── Marketing ─────────────────────────────────────────────────
@admin.register(models.WaitlistSignup)
class WaitlistSignupAdmin(admin.ModelAdmin):
    list_display  = ("id", "email", "name", "handle", "source",
                     "confirmed", "notified", "created_at")
    list_filter   = ("source", "confirmed", "notified")
    search_fields = ("email", "name", "handle", "ip")
    readonly_fields = ("created_at", "ip", "user_agent", "referrer")
    ordering = ("-created_at",)


# ── Brand verification + marketplace ──────────────────────────
@admin.register(models.BrandVerification)
class BrandVerificationAdmin(admin.ModelAdmin):
    list_display  = ("id", "legal_name", "business_email", "website",
                     "industry", "status", "created_at", "reviewed_at")
    list_filter   = ("status", "industry", "country")
    search_fields = ("legal_name", "business_email", "website", "contact_name")
    readonly_fields = ("created_at", "submitted_ip", "submitted_ua")
    ordering = ("-created_at",)

    # Real admin actions — approve / reject right from the list view
    actions = ["approve_selected", "reject_selected"]

    def approve_selected(self, request, queryset):
        from django.utils import timezone
        updated = queryset.update(status="verified", reviewed_at=timezone.now())
        self.message_user(request, f"Approved {updated} brand(s).")
    approve_selected.short_description = "Mark selected brands as verified"

    def reject_selected(self, request, queryset):
        from django.utils import timezone
        updated = queryset.update(status="rejected", reviewed_at=timezone.now())
        self.message_user(request, f"Rejected {updated} brand(s).")
    reject_selected.short_description = "Mark selected brands as rejected"


@admin.register(models.DirectOffer)
class DirectOfferAdmin(admin.ModelAdmin):
    list_display  = ("id", "from_brand_email", "to_handle", "title",
                     "pay_amount", "pay_type", "status", "created_at")
    list_filter   = ("status", "pay_type", "category")
    search_fields = ("from_brand_email", "to_handle", "to_email", "title")
    readonly_fields = ("created_at", "decided_at")
    ordering = ("-created_at",)


@admin.register(models.Gig)
class GigAdmin(admin.ModelAdmin):
    list_display  = ("id", "from_brand_email", "title", "category",
                     "pay_amount", "remote", "status", "created_at")
    list_filter   = ("status", "category", "remote")
    search_fields = ("from_brand_email", "title", "description")
    readonly_fields = ("created_at", "deleted_at")
    ordering = ("-created_at",)


@admin.register(models.GigApplication)
class GigApplicationAdmin(admin.ModelAdmin):
    list_display  = ("id", "gig", "handle", "email", "status", "created_at")
    list_filter   = ("status",)
    search_fields = ("handle", "email", "message")
    raw_id_fields = ("gig",)


# ── Contests + event drops ────────────────────────────────────
@admin.register(models.ContestEntry)
class ContestEntryAdmin(admin.ModelAdmin):
    list_display  = ("id", "contest_id", "name", "email", "preferred_host",
                     "plus_ones", "region", "created_at")
    list_filter   = ("contest_id", "region")
    search_fields = ("name", "email", "preferred_host")
    readonly_fields = ("created_at", "ip", "user_agent")
    ordering = ("-created_at",)


@admin.register(models.EventDrop)
class EventDropAdmin(admin.ModelAdmin):
    list_display  = ("id", "event_code", "submitter_name", "submitter_handle",
                     "media_kind", "approved", "created_at")
    list_filter   = ("event_code", "media_kind", "approved")
    search_fields = ("submitter_name", "submitter_handle", "submitter_email")
    readonly_fields = ("created_at", "ip")
    ordering = ("-created_at",)

    actions = ["approve_selected"]

    def approve_selected(self, request, queryset):
        updated = queryset.update(approved=True)
        self.message_user(request, f"Approved {updated} drop(s).")
    approve_selected.short_description = "Approve selected drops"


# ── Audit log + live ──────────────────────────────────────────
@admin.register(models.AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display  = ("id", "actor_email", "actor_ip", "action",
                     "resource", "resource_id", "created_at")
    list_filter   = ("action", "resource")
    search_fields = ("actor_email", "actor_ip", "action", "resource")
    readonly_fields = tuple(f.name for f in models.AuditLog._meta.fields)  # immutable
    ordering = ("-created_at",)


@admin.register(models.LiveStream)
class LiveStreamAdmin(admin.ModelAdmin):
    list_display  = ("id", "owner", "title", "is_live",
                     "viewer_count", "created_at", "ended_at")
    list_filter   = ("is_live",)
    search_fields = ("title", "owner__username", "mux_stream_id")
    raw_id_fields = ("owner",)
    readonly_fields = ("created_at", "ended_at")


# ── Services marketplace ──────────────────────────────────────
@admin.register(models.Listing)
class ListingAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "seller", "category", "price_cents",
                    "delivery_days", "is_active", "view_count",
                    "inquiry_count", "created_at")
    list_filter  = ("is_active", "category", "currency")
    search_fields = ("title", "description", "seller__username",
                     "seller__email", "location_label")
    raw_id_fields = ("seller",)
    readonly_fields = ("view_count", "inquiry_count", "created_at", "updated_at")
    ordering = ("-created_at",)


@admin.register(models.ListingInquiry)
class ListingInquiryAdmin(admin.ModelAdmin):
    list_display = ("id", "listing", "buyer", "seller", "status",
                    "created_at")
    list_filter  = ("status",)
    search_fields = ("message", "contact_hint", "buyer__username",
                     "seller__username", "listing__title")
    raw_id_fields = ("listing", "buyer", "seller")
    readonly_fields = ("created_at",)
    ordering = ("-created_at",)


# ── Push notification tokens ──────────────────────────────────
@admin.register(models.DeviceToken)
class DeviceTokenAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "platform", "apns_env", "app_build",
                    "is_active", "last_seen_at", "created_at")
    list_filter  = ("platform", "apns_env", "is_active")
    search_fields = ("token", "user__username", "user__email")
    raw_id_fields = ("user",)
    readonly_fields = ("created_at", "last_seen_at")
    ordering = ("-last_seen_at",)
