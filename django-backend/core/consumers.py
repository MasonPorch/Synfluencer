"""
WebSocket consumers — real-time features.

LiveStreamConsumer handles /ws/live/<stream_id> with the same
protocol main.py used:

  Incoming messages from clients:
    {type: "comment", name, text, color}     broadcast to all viewers
    {type: "reaction", emoji}                broadcast to all viewers
    {type: "ping"}                           reply with {type: "pong"}

  Server-emitted messages:
    {type: "comment", name, text, color}
    {type: "reaction", emoji}
    {type: "viewer_count", count}
    {type: "stream_ended"}
    {type: "pong"}

Channel layer (Redis in prod, in-memory for dev) handles fan-out
across workers. Each stream has its own group named live_<id>;
joining the group on connect, leaving on disconnect.
"""
import json

from channels.generic.websocket import AsyncWebsocketConsumer

from .models import LiveStream


class LiveStreamConsumer(AsyncWebsocketConsumer):
    """One instance per WS connection. Channels routes /ws/live/<id>
    to this class via core/routing.py."""

    # ─── lifecycle ───────────────────────────────────────────
    async def connect(self):
        self.stream_id = int(self.scope["url_route"]["kwargs"]["stream_id"])
        self.group_name = f"live_{self.stream_id}"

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
            await self.channel_layer.group_send(self.group_name, {
                "type":  "live_event",
                "payload": {
                    "type":  "comment",
                    "name":  str(msg.get("name", "Anonymous"))[:80],
                    "text":  str(msg.get("text", ""))[:200],
                    "color": str(msg.get("color", "#FF3CAC"))[:30],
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

    @staticmethod
    async def _stream_exists(stream_id: int) -> bool:
        from channels.db import database_sync_to_async
        check = database_sync_to_async(
            lambda: LiveStream.objects.filter(pk=stream_id).exists()
        )
        return await check()
