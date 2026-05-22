"""
Django models that map 1:1 onto the SQLAlchemy schema in main.py.

Every model below mirrors a table the FastAPI side already creates,
with identical column names, types, defaults, and indexes. The
Django port reads/writes the SAME rows so both backends can serve
production traffic in parallel during cutover.

Mapping notes (kept tight so this file stays scannable):
  · String(N)                            → CharField(max_length=N)
  · Text                                 → TextField(default="")
  · Integer pkey                         → BigAutoField (Django default)
  · DateTime(server_default=func.now())  → DateTimeField(auto_now_add=True)
  · onupdate=func.now()                  → auto_now=True
  · nullable=True DateTime               → null=True, blank=True
  · cascade='all, delete-orphan'         → on_delete=CASCADE on the FK side
  · No cascade declared                  → on_delete=PROTECT (safer)

CASCADE choices (mirroring SQLAlchemy relationships in main.py):
  Post     → User          CASCADE
  Like     → User, Post    CASCADE (both sides)
  Sponsor  → User          CASCADE
  DMThread → User          CASCADE
  DMMessage→ DMThread      CASCADE
  Contact  → User          CASCADE
  ContactMessage  → Contact CASCADE
  ContactActivity → Contact CASCADE
  GigApplication  → Gig    PROTECT (FastAPI soft-deletes Gigs to
                                    keep application audit trail)
  LiveStream → User        PROTECT (active streams shouldn't vanish
                                    silently with the user)
"""
from django.db import models


# ════════════════════════════════════════════════════════════════
# USER + SOCIAL GRAPH
# ════════════════════════════════════════════════════════════════

class User(models.Model):
    """Mirror of main.py's User → syn_users table. Plain Model
    (NOT AbstractUser) so we don't pick up Django's extra columns
    that aren't in the existing schema. Auth flows through our
    custom JWTAuthentication class instead of contrib.auth."""

    email = models.CharField(max_length=255, unique=True, db_index=True)
    username = models.CharField(max_length=80, unique=True, db_index=True)
    display_name = models.CharField(max_length=120, default="", blank=True)
    hashed_pw = models.CharField(max_length=255)
    avatar_color = models.CharField(max_length=20, default="#FF3CAC")
    bio = models.TextField(default="", blank=True)
    age = models.IntegerField(default=0)
    interests = models.TextField(default="", blank=True)     # comma-separated tags
    following = models.TextField(default="", blank=True)     # comma-separated user IDs
    avatar_url = models.TextField(default="", blank=True)
    bio_links = models.TextField(default="", blank=True)
    tier = models.CharField(max_length=50, default="Scout")
    influence_score = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)
    is_admin = models.BooleanField(default=False)
    # JWT revocation: every JWT issued carries the user's
    # token_version at issue time as a `tv` claim; bumping this
    # field invalidates every outstanding JWT for the user.
    # See core/auth.py:bump_token_version + JWTAuthentication.
    token_version = models.IntegerField(default=0)
    # Email verification — soft state. New accounts default False
    # and stay usable, but a "verified" badge appears once the user
    # clicks the magic link emailed to them at registration. Closes
    # the residual admin-email-takeover attack where someone could
    # register `rimfinh@gmail.com` before the real owner — the real
    # owner can still register but the imposter never gets verified.
    # See core/auth.py:make_email_verify_token + views.py:verify_email_*.
    email_verified = models.BooleanField(default=False)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_users"

    # ── DRF compatibility shims ──
    # JWTAuthentication needs these properties to look like a Django
    # AbstractUser without us actually extending it.
    @property
    def is_authenticated(self):
        return True

    @property
    def is_anonymous(self):
        return False

    def __str__(self):
        return self.username or self.email


class Post(models.Model):
    """syn_posts. Belongs to a User; cascade-deletes with them."""
    author = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="posts",
        db_column="author_id",
    )
    caption = models.TextField()
    emoji = models.CharField(max_length=10, default="✨")
    tag = models.CharField(max_length=80, default="", blank=True)
    pts = models.IntegerField(default=50)
    media_url = models.TextField(default="", blank=True)
    media_type = models.CharField(max_length=20, default="", blank=True)
    media_public_id = models.TextField(default="", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_posts"
        indexes = [models.Index(fields=["-created_at"])]

    def __str__(self):
        return f"Post#{self.pk}"


class Like(models.Model):
    """syn_likes. Per-user-per-post like row. Cascades on both sides."""
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="likes",
        db_column="user_id",
    )
    post = models.ForeignKey(
        Post, on_delete=models.CASCADE, related_name="likes",
        db_column="post_id",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_likes"
        # The original "parity with FastAPI" note has been overtaken
        # by reality — the FastAPI cutover completed, this model is
        # the only writer. Without a unique constraint, two parallel
        # workers handling rapid-tap likes both pass the existence
        # check and create duplicate rows + double-award influence.
        # See migration 0010 for the schema change + the
        # IntegrityError handler in posts_views.post_toggle_like
        # for the catch path.
        constraints = [
            models.UniqueConstraint(
                fields=["user", "post"], name="syn_likes_user_post_uniq"
            ),
        ]


class Sponsor(models.Model):
    """syn_sponsors. A brand-deal entry owned by a creator."""
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="sponsors",
        db_column="owner_id",
    )
    company = models.CharField(max_length=120)
    category = models.CharField(max_length=80, default="", blank=True)
    initials = models.CharField(max_length=4, default="", blank=True)
    logo_color = models.CharField(max_length=60, default="rgba(255,60,172,.1)")
    logo_text_color = models.CharField(max_length=30, default="var(--hot)")
    deal_summary = models.CharField(max_length=200, default="", blank=True)
    status = models.CharField(max_length=20, default="new")   # new | open | pend | done
    platform = models.CharField(max_length=80, default="", blank=True)
    notes = models.TextField(default="", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_sponsors"


# ════════════════════════════════════════════════════════════════
# DM / MESSAGING
# ════════════════════════════════════════════════════════════════

class DMThread(models.Model):
    """syn_dm_threads. One row per conversation thread."""
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="threads",
        db_column="owner_id",
    )
    contact_name = models.CharField(max_length=120)
    platform = models.CharField(max_length=20, default="SF")
    platform_color = models.CharField(
        max_length=60, default="linear-gradient(135deg,var(--hot),#B721FF)",
    )
    avatar_color = models.CharField(max_length=60, default="rgba(255,60,172,.15)")
    avatar_text_color = models.CharField(max_length=30, default="var(--hot)")
    initials = models.CharField(max_length=4, default="", blank=True)
    last_preview = models.CharField(max_length=200, default="", blank=True)
    unread = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "syn_dm_threads"


class DMMessage(models.Model):
    """syn_dm_messages. A single message inside a thread."""
    thread = models.ForeignKey(
        DMThread, on_delete=models.CASCADE, related_name="messages",
        db_column="thread_id",
    )
    body = models.TextField()
    from_me = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_dm_messages"
        ordering = ["created_at"]


# ════════════════════════════════════════════════════════════════
# CRM (Contacts)
# ════════════════════════════════════════════════════════════════

class Contact(models.Model):
    """syn_contacts. Brand / agent / person the creator manages."""
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="contacts",
        db_column="owner_id",
    )
    name = models.CharField(max_length=120)
    company = models.CharField(max_length=120, default="", blank=True)
    role = models.CharField(max_length=80, default="", blank=True)
    email = models.CharField(max_length=200, default="", blank=True)
    phone = models.CharField(max_length=50, default="", blank=True)
    platform = models.CharField(max_length=20, default="SF")
    platform_color = models.CharField(
        max_length=60, default="linear-gradient(135deg,var(--hot),#B721FF)",
    )
    avatar_color = models.CharField(max_length=60, default="rgba(255,60,172,.15)")
    avatar_text = models.CharField(max_length=30, default="var(--hot)")
    initials = models.CharField(max_length=4, default="", blank=True)
    stage = models.CharField(max_length=30, default="lead")   # lead/contacted/...
    deal_value = models.CharField(max_length=40, default="", blank=True)
    deal_type = models.CharField(max_length=80, default="", blank=True)
    follow_up_date = models.CharField(max_length=20, default="", blank=True)
    priority = models.CharField(max_length=10, default="medium")
    tags = models.CharField(max_length=200, default="", blank=True)
    notes = models.TextField(default="", blank=True)
    last_contact = models.CharField(max_length=50, default="", blank=True)
    unread = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "syn_contacts"


class ContactMessage(models.Model):
    """syn_contact_messages. A DM inside a Contact thread."""
    contact = models.ForeignKey(
        Contact, on_delete=models.CASCADE, related_name="messages",
        db_column="contact_id",
    )
    body = models.TextField()
    from_me = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_contact_messages"
        ordering = ["created_at"]


class ContactActivity(models.Model):
    """syn_contact_activities. Activity log entry."""
    contact = models.ForeignKey(
        Contact, on_delete=models.CASCADE, related_name="activities",
        db_column="contact_id",
    )
    type = models.CharField(max_length=30, default="note")   # note/message/stage_change/...
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_contact_activities"
        ordering = ["created_at"]


# ════════════════════════════════════════════════════════════════
# MARKETING + WAITLIST
# ════════════════════════════════════════════════════════════════

class WaitlistSignup(models.Model):
    """syn_waitlist. Early-access signup from the landing page.
    Heavily indexed because the admin export endpoints filter on
    most columns — query stays constant-time as the table grows."""
    email = models.CharField(max_length=255, unique=True, db_index=True)
    name = models.CharField(max_length=120, default="", blank=True)
    handle = models.CharField(max_length=120, default="", blank=True)
    interests = models.TextField(default="", blank=True)
    source = models.CharField(
        max_length=40, default="hero", db_index=True,
    )   # hero | modal | final | login | register
    referrer = models.TextField(default="", blank=True)
    user_agent = models.TextField(default="", blank=True)
    ip = models.CharField(max_length=64, default="", db_index=True)
    notified = models.BooleanField(default=False, db_index=True)
    confirmed = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "syn_waitlist"


# ════════════════════════════════════════════════════════════════
# BRAND VERIFICATION + MARKETPLACE (Gigs + DirectOffers)
# ════════════════════════════════════════════════════════════════

class BrandVerification(models.Model):
    """syn_brand_verifications. Admin-reviewed brand-onboarding
    submissions. Status flips through pending → verified|rejected."""
    legal_name = models.CharField(max_length=120)
    country = models.CharField(max_length=60, default="", blank=True)
    tax_id = models.CharField(max_length=40, default="", blank=True)
    website = models.CharField(max_length=240, default="", blank=True, db_index=True)
    business_email = models.CharField(max_length=160, db_index=True)
    contact_name = models.CharField(max_length=80, default="", blank=True)
    contact_title = models.CharField(max_length=80, default="", blank=True)
    founded = models.CharField(max_length=8, default="", blank=True)
    industry = models.CharField(max_length=60, default="", blank=True)
    socials = models.CharField(max_length=240, default="", blank=True)
    notes = models.TextField(default="", blank=True)
    status = models.CharField(max_length=20, default="pending", db_index=True)
    review_notes = models.TextField(default="", blank=True)
    submitted_ip = models.CharField(max_length=64, default="", blank=True)
    submitted_ua = models.TextField(default="", blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "syn_brand_verifications"


class DirectOffer(models.Model):
    """syn_direct_offers. Verified-brand → specific-creator deal.
    Trust boundary lives in the view (re-checks BrandVerification
    on POST), not the schema."""
    from_brand_email = models.CharField(max_length=160, db_index=True)
    from_brand_name = models.CharField(max_length=120, default="", blank=True)
    to_handle = models.CharField(max_length=80, db_index=True)
    to_email = models.CharField(max_length=160, default="", blank=True, db_index=True)
    title = models.CharField(max_length=160)
    category = models.CharField(max_length=40, default="brand")
    pay_amount = models.IntegerField(default=0)
    pay_type = models.CharField(max_length=20, default="flat")        # flat/daily/hourly/commission
    pay_terms = models.CharField(max_length=20, default="on-completion")
    scope = models.TextField(default="", blank=True)
    deliverables = models.TextField(default="", blank=True)
    deadline = models.CharField(max_length=20, default="", blank=True)
    message = models.TextField(default="", blank=True)
    status = models.CharField(max_length=20, default="pending", db_index=True)
    response_notes = models.TextField(default="", blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "syn_direct_offers"


class Gig(models.Model):
    """syn_gigs. Public marketplace gig. Verified brands only — see
    the view layer for the BrandVerification check at POST time.
    Soft-deletes via status='deleted' (FK relationships intact)."""
    from_brand_email = models.CharField(max_length=160, db_index=True)
    from_brand_name = models.CharField(max_length=120, default="", blank=True)
    title = models.CharField(max_length=160)
    category = models.CharField(max_length=40, default="brand", db_index=True)
    duration = models.CharField(max_length=40, default="", blank=True)
    location = models.CharField(max_length=120, default="", blank=True)
    remote = models.BooleanField(default=False, db_index=True)
    pay_amount = models.IntegerField(default=0)
    pay_type = models.CharField(max_length=20, default="flat")
    pay_terms = models.CharField(max_length=20, default="on-completion")
    start_date = models.CharField(max_length=20, default="", blank=True)
    description = models.TextField(default="", blank=True)
    requirements = models.TextField(default="", blank=True)
    deliverables = models.TextField(default="", blank=True)
    status = models.CharField(max_length=20, default="open", db_index=True)   # open|closed|deleted
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "syn_gigs"


class GigApplication(models.Model):
    """syn_gig_applications. Application to a public gig. PROTECT
    instead of CASCADE because gigs only soft-delete on the FastAPI
    side — we keep the application audit trail even after a brand
    wipes the listing from the user-facing board."""
    gig = models.ForeignKey(
        Gig, on_delete=models.PROTECT, related_name="applications",
        db_column="gig_id", db_index=True,
    )
    handle = models.CharField(max_length=80, default="", blank=True, db_index=True)
    email = models.CharField(max_length=160, default="", blank=True, db_index=True)
    message = models.TextField(default="", blank=True)
    status = models.CharField(max_length=20, default="pending", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "syn_gig_applications"


# ════════════════════════════════════════════════════════════════
# CONTESTS + EVENT DROPS
# ════════════════════════════════════════════════════════════════

class ContestEntry(models.Model):
    """syn_contest_entries. Yacht-day giveaway etc. Server-checks
    18+ / T&Cs / photo-release booleans before insert (UI checkboxes
    are NOT the trust boundary)."""
    contest_id = models.CharField(max_length=40, default="yacht-day", db_index=True)
    name = models.CharField(max_length=120, default="", blank=True)
    email = models.CharField(max_length=160, db_index=True)
    age_confirmed = models.BooleanField(default=False)
    tcs_accepted = models.BooleanField(default=False)
    photo_release = models.BooleanField(default=False)
    preferred_host = models.CharField(max_length=80, default="", blank=True)
    plus_ones = models.IntegerField(default=0)
    region = models.CharField(max_length=8, default="", blank=True, db_index=True)
    ip = models.CharField(max_length=64, default="", blank=True)
    user_agent = models.TextField(default="", blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "syn_contest_entries"


class EventDrop(models.Model):
    """syn_event_drops. Unlisted /event/{code} content submissions.
    Nothing publishes automatically — every row requires admin
    review (approved=True) before going public."""
    event_code = models.CharField(max_length=40, db_index=True)
    submitter_name = models.CharField(max_length=120, default="", blank=True)
    submitter_handle = models.CharField(max_length=80, default="", blank=True)
    submitter_email = models.CharField(max_length=160, default="", blank=True)
    media_url = models.TextField(default="", blank=True)
    media_kind = models.CharField(max_length=20, default="link")   # link|image|video
    note = models.TextField(default="", blank=True)
    approved = models.BooleanField(default=False, db_index=True)
    ip = models.CharField(max_length=64, default="", blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "syn_event_drops"


# ════════════════════════════════════════════════════════════════
# AUDIT LOG
# ════════════════════════════════════════════════════════════════

class AuditLog(models.Model):
    """syn_audit_log. Single source of truth for sensitive actions.
    Every destructive / boundary-crossing operation writes a row
    here so we can replay history if anything looks off."""
    actor_email = models.CharField(max_length=160, default="", blank=True, db_index=True)
    actor_ip = models.CharField(max_length=64, default="", blank=True)
    action = models.CharField(max_length=60, db_index=True)
    resource = models.CharField(max_length=60, default="", blank=True)
    resource_id = models.IntegerField(default=0, db_index=True)
    detail = models.TextField(default="", blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "syn_audit_log"


# ════════════════════════════════════════════════════════════════
# LIVE STREAMING (Mux integration on FastAPI side)
# ════════════════════════════════════════════════════════════════

class LiveStream(models.Model):
    """syn_live_streams. Mux-backed live broadcast. PROTECT on
    owner — we don't want an active stream to silently disappear
    when an admin deletes the user. Better to surface the error."""
    owner = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name="live_streams",
        db_column="owner_id",
    )
    mux_stream_id = models.CharField(max_length=120)
    mux_playback_id = models.CharField(max_length=120, default="", blank=True)
    stream_key = models.CharField(max_length=200, default="", blank=True)
    rtmp_url = models.CharField(
        max_length=200, default="rtmps://global-live.mux.com:443/app",
    )
    title = models.CharField(max_length=200, default="", blank=True)
    is_live = models.BooleanField(default=False)
    viewer_count = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "syn_live_streams"


# ════════════════════════════════════════════════════════════════
# SERVICES MARKETPLACE (Fiverr-style — creator → buyer)
#
# Distinct from Gig + GigApplication (which model the inverse:
# brands posting jobs, creators applying). A Listing is something
# a creator productizes and offers ("$50 IG shoutout") and a buyer
# inquires about. v1 is contact-only (no payments), so buyer
# interest flows through ListingInquiry rows — the seller responds
# off-platform or via DM.
# ════════════════════════════════════════════════════════════════

class Listing(models.Model):
    """syn_listings — productized creator service offering.

    Owners can pause (is_active=False) without losing data. Hard
    delete is supported but cascades to inquiries so the buyer
    side of the conversation also disappears (intentional — if the
    listing's gone the conversation has no context).
    """

    # Category as a CharField with choices instead of an FK table
    # because the set is small + stable. Migration cost to add a
    # category later is trivial (just append to CATEGORY_CHOICES).
    CATEGORY_CHOICES = [
        ("shoutout",   "Social Media Shoutout"),
        ("photoshoot", "Photo Shoot"),
        ("videoshoot", "Video Shoot"),
        ("livestream", "Live Stream Appearance"),
        ("collab",     "Brand Collab"),
        ("event",      "Event Hosting"),
        ("modeling",   "Modeling"),
        ("music",      "Music / DJ / Performance"),
        ("coaching",   "Coaching / Mentoring"),
        ("other",      "Other"),
    ]

    seller = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="listings",
        db_column="seller_id",
    )
    title = models.CharField(max_length=120, db_index=True)
    description = models.TextField(default="", blank=True)
    category = models.CharField(
        max_length=20, choices=CATEGORY_CHOICES, default="other", db_index=True,
    )
    # Display price only — no payments processed in v1. Stored as
    # integer cents to dodge float-rounding bugs if we ever ship
    # Stripe Connect later.
    price_cents = models.IntegerField(default=0)
    currency = models.CharField(max_length=8, default="USD")
    # How long the seller estimates delivery. Buyers care a lot.
    delivery_days = models.IntegerField(default=7)
    # Up to ~5 Cloudinary URLs, newline-separated. Same pattern as
    # User.bio_links — keeps the DB schema simple and avoids a
    # join for the gallery render.
    photo_urls = models.TextField(default="", blank=True)
    # Optional location for the map view. lat=0.0 + lng=0.0 means
    # "unset" (a real listing at exactly the equator/prime meridian
    # would be a very strange edge case — accept the false negative).
    location_label = models.CharField(max_length=120, default="", blank=True)
    location_lat = models.FloatField(default=0.0)
    location_lng = models.FloatField(default=0.0)
    # Sellers can pause without deleting (paused listings hidden
    # from browse, still visible in /me/listings).
    is_active = models.BooleanField(default=True, db_index=True)
    view_count = models.IntegerField(default=0)
    inquiry_count = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "syn_listings"
        ordering = ["-created_at"]
        indexes = [
            # Browse queries hit (is_active, category, -created_at).
            # A composite index makes that path cheap even at scale.
            models.Index(fields=["is_active", "category", "-created_at"]),
        ]

    def __str__(self):
        return f"{self.title} (#{self.pk})"


class ListingInquiry(models.Model):
    """syn_listing_inquiries — buyer-to-seller message about a listing.

    v1 inquiry flow is one-shot: buyer hits "Request" with a message,
    seller sees it in their inbox + an email lands at their notify
    address. Threaded back-and-forth lives in the existing DM thread
    system (Phase 3) — the inquiry just kicks off the conversation.
    """
    STATUS_CHOICES = [
        ("new",     "New"),
        ("replied", "Replied"),
        ("closed",  "Closed"),
    ]

    listing = models.ForeignKey(
        Listing, on_delete=models.CASCADE, related_name="inquiries",
        db_column="listing_id",
    )
    buyer = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="sent_inquiries",
        db_column="buyer_id",
    )
    # Denormalized seller_id for cheap inbox queries (no join).
    seller = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="received_inquiries",
        db_column="seller_id",
    )
    message = models.TextField(default="", blank=True)
    # Buyer's preferred reach-out path. Free text — could be a
    # phone, IG handle, email, whatever. v1 keeps it loose.
    contact_hint = models.CharField(max_length=160, default="", blank=True)
    status = models.CharField(
        max_length=10, choices=STATUS_CHOICES, default="new", db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "syn_listing_inquiries"
        ordering = ["-created_at"]
        indexes = [
            # Seller's inbox is the hottest query — (seller, -created_at).
            models.Index(fields=["seller", "-created_at"]),
            # Buyer's sent box, less hot but still useful.
            models.Index(fields=["buyer", "-created_at"]),
        ]


# ════════════════════════════════════════════════════════════════
# PUSH NOTIFICATION TOKENS
#
# One row per (user, device). When the iOS / Android client signs
# in it POSTs its APNs / FCM token here; the backend sends a push
# to every active token a user has when something interesting
# happens (new inquiry on their listing, etc.).
#
# Originally landed in migration 0004, torn down in 0005 when we
# rolled mobile out of synfluencer-deploy. Now coming back via a
# fresh migration (0006) since the mobile-monorepo iOS + Android
# both need to register tokens with this endpoint.
# ════════════════════════════════════════════════════════════════

class DeviceToken(models.Model):
    PLATFORM_CHOICES = [
        ("ios",     "iOS (APNs)"),
        ("android", "Android (FCM)"),
        ("web",     "Web Push"),
    ]

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="device_tokens",
        db_column="user_id",
    )
    token = models.CharField(max_length=255, db_index=True)
    platform = models.CharField(
        max_length=10, choices=PLATFORM_CHOICES, default="ios",
    )
    # App build identifier — free-text so future platform-version
    # tagging fits without a migration. Clients send their
    # CFBundleShortVersionString / BuildConfig.VERSION_NAME here.
    app_build = models.CharField(max_length=64, default="", blank=True)
    # "sandbox" or "production" — driven by the iOS client. Determines
    # which APNs endpoint we deliver to. Default sandbox so unflagged
    # tokens never accidentally hit prod APNs servers.
    apns_env = models.CharField(max_length=20, default="sandbox", blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    last_seen_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "syn_device_tokens"
        ordering = ["-last_seen_at"]
        indexes = [
            models.Index(fields=["user", "is_active"]),
        ]
        # One row per (user, token). Was a documented "the same APNs
        # token can land twice if the client retries the register
        # call before the previous write committed" race — now
        # blocked at the schema level. Re-registration becomes an
        # update_or_create against this constraint.
        constraints = [
            models.UniqueConstraint(
                fields=["user", "token"],
                name="syn_devicetokens_user_token_uniq",
            ),
        ]
