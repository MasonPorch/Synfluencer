"""
SecurityHeadersMiddleware — sets the headers that
django.middleware.security doesn't cover.

Stacks on top of Django's built-in SecurityMiddleware (which
handles HSTS, content-type-nosniff, referrer-policy, frame-options
via the XFrameOptionsMiddleware sibling). The remaining headers
worth setting:

  • Content-Security-Policy   defense-in-depth against XSS — even
                              with our `cssUrl()` + `escapeHtml()`
                              hardening, an injected `<script src>`
                              can't load from an untrusted origin.
  • Permissions-Policy        opts out of capabilities the site
                              doesn't use (mic, USB, FLoC, etc.)
                              so a future XSS can't trigger them.
  • Cross-Origin-Opener-Policy / Cross-Origin-Embedder-Policy
                              spectre / cross-window-leak defenses

CSP shape:
  default-src 'self'
  script-src  'self' 'unsafe-inline'     ← inline blocks in HTML
  style-src   'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com
  font-src    'self' https://fonts.gstatic.com data:
  img-src     'self' data: https: blob:  ← Cloudinary + avatar fallback + camera previews
  media-src   'self' https: blob:        ← bg music + Reels-style video
  connect-src 'self' https:              ← API + future analytics
  frame-ancestors 'none'                 ← belt + suspenders w/ X-Frame-Options
  base-uri 'self'
  form-action 'self'
  upgrade-insecure-requests              ← any straggling http: requests upgraded

`unsafe-inline` on script/style is unavoidable today — the SPA's
bootstrap relies on inline <script> blocks + inline onclick
handlers in places. Migrating to nonces or hashes is a separate
refactor; for now CSP-with-unsafe-inline still blocks external-
origin script injection (the biggest XSS escalation path).
"""

# Skip CSP on these path prefixes — they don't render HTML so
# wasting bytes on a CSP header is silly, and Django admin
# would break under our policy without manual exception lists.
_HTML_SKIP_PREFIXES = (
    "/api/",
    "/admin/",
    "/legal/",   # legal pages render minimal inline-styled HTML; CSP needs adjustment per-page
)

_CSP_VALUE = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline' "
        "https://fonts.googleapis.com "
        "https://cdnjs.cloudflare.com; "
    "font-src 'self' "
        "https://fonts.gstatic.com "
        "https://cdnjs.cloudflare.com "
        "data:; "
    "img-src 'self' data: https: blob:; "
    "media-src 'self' https: blob:; "
    "connect-src 'self' https: wss:; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "object-src 'none'; "
    "upgrade-insecure-requests"
)

_PERMISSIONS_POLICY = (
    # Capabilities the site doesn't use today. If we add any of
    # these features later (e.g. accelerometer for a phone shake
    # easter-egg) flip the value from () to (self).
    "accelerometer=(), "
    "ambient-light-sensor=(), "
    "autoplay=(self), "          # bg music needs self
    "battery=(), "
    "camera=(self), "            # listing photo upload
    "display-capture=(), "
    "document-domain=(), "
    "encrypted-media=(), "
    "fullscreen=(self), "
    "geolocation=(self), "       # marketplace map "use my location"
    "gyroscope=(), "
    "magnetometer=(), "
    "microphone=(), "            # no voice input yet
    "midi=(), "
    "payment=(), "
    "picture-in-picture=(), "
    "publickey-credentials-get=(), "
    "screen-wake-lock=(), "
    "sync-xhr=(), "
    "usb=(), "
    "web-share=(self), "
    "xr-spatial-tracking=()"
)


class SecurityHeadersMiddleware:
    """Set CSP + Permissions-Policy + COOP/COEP-lite on HTML
    responses. Skips API + admin paths (those don't render HTML,
    and admin has its own template needs)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        path = request.path or ""
        skip = any(path.startswith(p) for p in _HTML_SKIP_PREFIXES)
        if skip:
            return response

        # Only set CSP on HTML responses — JSON / CSS / etc. don't
        # need it and Content-Type sniffing wouldn't catch it
        # anyway.
        ctype = (response.get("Content-Type") or "").lower()
        if "html" in ctype:
            # Use the report-only header in DEBUG so dev sees the
            # violations in console without breaking the page,
            # enforce in production.
            from django.conf import settings
            header = "Content-Security-Policy-Report-Only" if settings.DEBUG \
                     else "Content-Security-Policy"
            response[header] = _CSP_VALUE

        response["Permissions-Policy"] = _PERMISSIONS_POLICY
        # COOP: isolate from popups opened by other origins. COEP
        # left off — would block third-party imgs (Cloudinary,
        # Instagram thumbnails) without an explicit CORP header
        # from those origins.
        response.setdefault("Cross-Origin-Opener-Policy", "same-origin-allow-popups")

        return response
