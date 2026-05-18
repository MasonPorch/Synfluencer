"""WebSocket URL routing for Channels.

Mounted by synbackend/asgi.py's ProtocolTypeRouter. /api/* + every
other HTTP path stays on the regular WSGI handler; only /ws/* lands
in here.
"""
from django.urls import path
from .consumers import LiveStreamConsumer


websocket_urlpatterns = [
    path("ws/live/<int:stream_id>", LiveStreamConsumer.as_asgi()),
]
