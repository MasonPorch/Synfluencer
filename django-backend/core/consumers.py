"""
WebSocket consumers — real-time features.

LiveStreamConsumer handles /ws/live/<stream_id> with the same
protocol main.py used:

  Incoming messages from clients:
    {type: "comment", text, color}           broadcast to all viewers
    {type: "reaction", emoji}                broadcast to all viewers
    {type: "ping"}                           reply with {type: "pong"}

  Server-emitted messages:
    {type: "comment", name, text, color}     name is server-derived
    {type: "reaction", emoji}
    {type: "viewer_count", count}
    {type: "stream_ended"}
    {type: "pong"}

Channel layer (Redis in prod, in-memory for dev) handles fan-out
across workers. Each stream has its own group named live_<id>;
joining the group on connect, leaving on disconnect.

Authentication:
  Clients must connect with ?token=<jwt> in the URL query string.
  We decode + validate the JWT before joining the channel group.
  Anonymous connections (no token, expired, revoked) get closed
  with WS 4401. The display `name` field on every outgoing
  comment is server-derived from the authenticated user — clients
  cannot forge "name" to impersonate other creators in chat.
"""
import json
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from .auth import decode_token
from .models import LiveStream, User


class LiveStreamConsumer(AsyncWebsocketConsumer):
    """One instance per WS connection. Channels routes /ws/live/<id>
    to this class via core/routing.py."""

    # ─── lifecycle ───────────────────────────────────────────
    async def connect(self):
        self.stream_id = int(self.scope["url_route"]["kwargs"]["stream_id"])
        self.group_name = f"live_{self.stream_id}"
        self.user = None
        self.display_name = "Anonymous"
        self.avatar_color = "#FF3CAC"

        # ── Auth gate ──
        # Used to be: accept every connection that named a real
        # stream_id, accept every `comment` payload with a
        # client-supplied `name`. Anyone could impersonate any
        # creator's display name in chat. Now:
        #   1. Connection requires ?token=<jwt> in the URL query
        #      string. Reject 4401 if missing / forged / revoked.
        #   2. Display name + avatar color come from the
        #      authenticated User row, not the message body.
        token = self._extract_token()
        if not token:
            await self.close(code=4401)   # unauthorized
            return
        user = await self._resolve_user(token)
        if not user:
            await self.close(code=4401)
            return
        self.user = user
        self.display_name = (user.display_name or user.username or "Anonymous")[:80]
        self.avatar_color = user.avatar_color or "#FF3CAC"

        # Reject the connection if the stream doesn't exist. Mirrors
        # main.py's `await ws.close(code=4004)` for the same case.
        exists = await self._stream_exists(self.stream_id)
        if not exists:
            await self.close(code=4004)
            return

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        # Broadcast updated viewer count to the whole group
        await self._broadcast_viewer_count()

    async def disconnect(self, code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)
            # Don't try to broadcast if the layer is already torn down
            try:
                await self._broadcast_viewer_count()
            except Exception:
                pass

    async def receive(self, text_data=None, bytes_data=None):
        """Inbound WS messages. JSON only. Drop malformed silently."""
        if not text_data:
            return
        try:
            msg = json.loads(text_data)
        except Exception:
            return
        msg_type = msg.get("type")

        if msg_type == "ping":
            # Per-connection reply — not a broadcast
            await self.send(text_data=json.dumps({"type": "pong"}))
            return

        if msg_type == "comment":
            # Display name is SERVER-DERIVED from the authenticated
            # user — clients cannot forge `name` to impersonate.
            await self.channel_layer.group_send(self.group_name, {
                "type":  "live_event",
                "payload": {
                    "type":  "comment",
                    "name":  self.display_name,
                    "text":  str(msg.get("text", ""))[:200],
                    "color": self.avatar_color,
                },
            })
            return

        if msg_type == "reaction":
            await self.channel_layer.group_send(self.group_name, {
                "type":  "live_event",
                "payload": {
                    "type":  "reaction",
                    "emoji": str(msg.get("emoji", "🔥"))[:10],
                },
            })
            return
        # Unknown message types are dropped silently

    # ─── group → connection ──────────────────────────────────
    # All channel-layer messages have a `type` field that names a
    # method on the consumer. live_event is our generic relay.
    async def live_event(self, event):
        await self.send(text_data=json.dumps(event["payload"]))

    # ─── helpers ─────────────────────────────────────────────
    async def _broadcast_viewer_count(self):
        # Channels stores per-group memberships in the channel layer.
        # The simplest portable count is len(group_channels) but the
        # channel layer doesn't expose that on all backends. Best
        # approximation that works on InMemory + Redis is to fan-out
        # a "viewer_count" event and let clients increment / decrement
        # their own local counter. Mirrors how main.py's live_manager
        # behaved.
        await self.channel_layer.group_send(self.group_name, {
            "type":  "live_event",
            "payload": {"type": "viewer_count_changed"},
        })

    def _extract_token(self) -> str:
        """Pull the JWT from `?token=...` in the WS URL. Returns
        empty string if not present — caller closes the socket."""
        raw_qs = self.scope.get("query_string", b"")
        if isinstance(raw_qs, (bytes, bytearray)):
            try:
                raw_qs = raw_qs.decode("utf-8", errors="ignore")
            except Exception:
                return ""
        try:
            parsed = parse_qs(raw_qs)
        except Exception:
            return ""
        return (parsed.get("token", [""])[0] or "").strip()

    @staticmethod
    @database_sync_to_async
    def _stream_exists(stream_id: int) -> bool:
        return LiveStream.objects.filter(pk=stream_id).exists()

    @staticmethod
    @database_sync_to_async
    def _resolve_user(token: str):
        """Decode the JWT + look up the User. Returns None on any
        failure (forged token, expired, revoked tv-mismatch, user
        disabled). Caller close()s on None."""
        from rest_framework.exceptions import AuthenticationFailed
        try:
            uid, tv = decode_token(token)
        except AuthenticationFailed:
            return None
        try:
            user = User.objects.get(pk=uid, is_active=True)
        except User.DoesNotExist:
            return None
        current_tv = getattr(user, "token_version", 0) or 0
        if int(tv) != int(current_tv):
            return None
        return user
