"""
Cloudinary upload + delete — same signed-API contract as main.py.

Sync version (Django views are sync by default). httpx replaced with
urllib so we don't add another dependency Django doesn't need.
"""
import hashlib
import hmac
import json
import logging
import os
import time
import urllib.request
import urllib.parse
from email.mime.multipart import MIMEMultipart
from email.mime.application import MIMEApplication

log = logging.getLogger("synfluencer.cloudinary")
if not log.handlers:
    h = logging.StreamHandler()
    h.setFormatter(logging.Formatter("%(asctime)s [%(name)s] %(levelname)s: %(message)s"))
    log.addHandler(h)
log.setLevel(logging.INFO)
log.propagate = False


def _env(name: str) -> str:
    return (os.environ.get(name, "") or "").strip()


class CloudinaryError(Exception):
    """Surface as 502 in the view layer."""


def _signed_params(extra: dict) -> dict:
    """Build the timestamp + signature for Cloudinary's signed-upload
    API. Same algorithm as main.py:upload_to_cloudinary."""
    secret = _env("CLOUDINARY_API_SECRET")
    if not secret:
        raise CloudinaryError("CLOUDINARY_API_SECRET not configured")
    timestamp = str(int(time.time()))
    # Sort keys alphabetically (Cloudinary requirement) and exclude
    # api_key / signature / file from the signing string.
    signing_keys = sorted(k for k in extra.keys() if k not in ("api_key", "signature", "file"))
    canonical = "&".join(f"{k}={extra[k]}" for k in signing_keys)
    canonical = canonical + (f"&{canonical}" if False else "")
    # Append timestamp to the canonical string for signing
    if "timestamp" not in extra:
        canonical = f"{canonical}{'&' if canonical else ''}timestamp={timestamp}"
    sig = hmac.new(secret.encode(), canonical.encode(), hashlib.sha1).hexdigest()
    return {"timestamp": timestamp, "signature": sig}


def _multipart_body(fields: dict, file_field: str, filename: str, file_bytes: bytes):
    """Build a multipart/form-data body manually (urllib doesn't ship a
    helper). Returns (body_bytes, content_type_header_value)."""
    boundary = "----SynfluencerBoundary" + hashlib.sha1(filename.encode() + str(time.time()).encode()).hexdigest()[:16]
    parts = []
    for k, v in fields.items():
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode())
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"{file_field}\"; "
        f"filename=\"{filename}\"\r\n"
        f"Content-Type: application/octet-stream\r\n\r\n".encode()
    )
    parts.append(file_bytes)
    parts.append(f"\r\n--{boundary}--\r\n".encode())
    body = b"".join(parts)
    return body, f"multipart/form-data; boundary={boundary}"


def upload(file_bytes: bytes, filename: str, resource_type: str) -> dict:
    """Upload bytes to Cloudinary. Returns {url, public_id} on success.
    Raises CloudinaryError on misconfiguration or upload failure."""
    cloud = _env("CLOUDINARY_CLOUD_NAME")
    key   = _env("CLOUDINARY_API_KEY")
    if not cloud or not key:
        raise CloudinaryError("CLOUDINARY_CLOUD_NAME or _API_KEY not configured")

    signed = _signed_params({})
    fields = {
        "api_key":   key,
        "timestamp": signed["timestamp"],
        "signature": signed["signature"],
    }
    body, ct = _multipart_body(fields, "file", filename or "upload", file_bytes)
    url = f"https://api.cloudinary.com/v1_1/{cloud}/{resource_type}/upload"
    req = urllib.request.Request(url, data=body, headers={"Content-Type": ct}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace") or "{}")
    except urllib.error.HTTPError as e:
        body_text = e.read().decode("utf-8", errors="replace")[:300]
        log.error("cloudinary upload http %s: %s", e.code, body_text)
        raise CloudinaryError(f"upload failed ({e.code})")
    except Exception as e:
        log.error("cloudinary upload error %s: %s", type(e).__name__, e)
        raise CloudinaryError(f"upload failed ({type(e).__name__})")
    return {
        "url":       data.get("secure_url", ""),
        "public_id": data.get("public_id", ""),
    }


def destroy(public_id: str, resource_type: str) -> None:
    """Fire-and-forget delete. Swallows errors (Cloudinary delete is
    best-effort — orphaned assets cost almost nothing)."""
    if not public_id:
        return
    cloud = _env("CLOUDINARY_CLOUD_NAME")
    key   = _env("CLOUDINARY_API_KEY")
    secret = _env("CLOUDINARY_API_SECRET")
    if not (cloud and key and secret):
        return
    timestamp = str(int(time.time()))
    canonical = f"public_id={public_id}&timestamp={timestamp}"
    sig = hmac.new(secret.encode(), canonical.encode(), hashlib.sha1).hexdigest()
    fields = urllib.parse.urlencode({
        "public_id": public_id, "api_key": key,
        "timestamp": timestamp, "signature": sig,
    }).encode()
    url = f"https://api.cloudinary.com/v1_1/{cloud}/{resource_type}/destroy"
    req = urllib.request.Request(
        url, data=fields,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        urllib.request.urlopen(req, timeout=10).read()
    except Exception:
        log.warning("cloudinary destroy failed for %s (non-fatal)", public_id)
