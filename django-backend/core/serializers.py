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
    class Meta:
        model = User
        fields = (
            "display_name", "bio", "age", "interests", "avatar_url", "bio_links",
        )
        extra_kwargs = {
            "display_name": {"required": False, "max_length": 120},
            "bio":          {"required": False, "max_length": 4000},
            "interests":    {"required": False, "max_length": 500},
            "avatar_url":   {"required": False},
            "bio_links":    {"required": False, "max_length": 4000},
        }
