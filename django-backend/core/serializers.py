"""
DRF serializers — input validation + output shaping.

Output shapes match the FastAPI side EXACTLY so the frontend doesn't
need any retargeting work during cutover. Specifically:
    /api/auth/register, /api/auth/login → user_dict + access_token
    /api/auth/me                        → user_dict (richer)
"""
from rest_framework import serializers
from .models import User


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    # username is optional; if omitted, we derive it from the email's
    # local-part on the view side and then re-validate.
    username = serializers.CharField(required=False, allow_blank=True, max_length=80)
    display_name = serializers.CharField(required=False, allow_blank=True, max_length=120)
    password = serializers.CharField(write_only=True, min_length=8, max_length=200)
    age = serializers.IntegerField(required=False, default=0)
    bio = serializers.CharField(required=False, allow_blank=True, max_length=280)
    interests = serializers.CharField(required=False, allow_blank=True, max_length=500)


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


class PasswordResetRequestSerializer(serializers.Serializer):
    """Body for POST /api/auth/password-reset/request."""
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    """Body for POST /api/auth/password-reset/confirm."""
    token = serializers.CharField(min_length=10, max_length=4096)
    # Mirror RegisterSerializer's password constraints — backend
    # enforces the same minimum so the reset doesn't downgrade an
    # account to a weaker password than register would accept.
    password = serializers.CharField(write_only=True, min_length=8, max_length=200)


class UserMinimalSerializer(serializers.ModelSerializer):
    """Compact shape used in auth responses (register + login)."""
    user_id = serializers.IntegerField(source="id", read_only=True)

    class Meta:
        model = User
        fields = (
            "user_id", "id",
            "username", "display_name",
            "avatar_color", "tier", "influence_score", "is_admin",
            "email_verified",
        )


class UserDetailSerializer(serializers.ModelSerializer):
    """Richer shape returned by /api/auth/me."""
    user_id = serializers.IntegerField(source="id", read_only=True)

    class Meta:
        model = User
        fields = (
            "user_id", "id",
            "username", "display_name",
            "avatar_color", "avatar_url",
            "tier", "influence_score",
            "bio", "age", "interests", "following",
            "is_admin", "bio_links",
            "email_verified", "email_verified_at",
        )


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """Partial update via PATCH /api/auth/me."""

    def validate_avatar_url(self, value):
        """Block `javascript:` / `data:text/html` / other dangerous
        schemes. Was unbounded — an attacker could PATCH their own
        avatar_url to a `javascript:alert(1)` URI and the frontend
        would render it in an `<a href="${avatar_url}">` or other
        context that executes the URI. Allow http(s) + the
        Cloudinary data-URL fallback only."""
        if not value:
            return ""
        v = str(value).strip()
        if len(v) > 2000:
            raise serializers.ValidationError("avatar_url too long (max 2000 chars)")
        lv = v.lower()
        # Allow standard web URLs + the inline base64 fallback the
        # avatar-upload endpoint emits when Cloudinary is offline.
        if lv.startswith("http://") or lv.startswith("https://"):
            return v
        if lv.startswith("data:image/"):
            return v
        raise serializers.ValidationError(
            "avatar_url must be http(s) or a data:image/* URL"
        )

    class Meta:
        model = User
        fields = (
            "display_name", "bio", "age", "interests", "avatar_url", "bio_links",
        )
        extra_kwargs = {
            "display_name": {"required": False, "max_length": 120},
            "bio":          {"required": False, "max_length": 4000},
            "interests":    {"required": False, "max_length": 500},
            "avatar_url":   {"required": False, "max_length": 2000},
            "bio_links":    {"required": False, "max_length": 4000},
        }
