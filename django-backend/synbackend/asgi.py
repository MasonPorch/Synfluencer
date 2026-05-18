"""
ASGI entry — speaks HTTP + WebSocket via Channels' ProtocolTypeRouter.

Production:  gunicorn synbackend.asgi:application -k uvicorn.workers.UvicornWorker
Dev:         python manage.py runserver  (daphne auto-attaches via INSTALLED_APPS)
"""
import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "synbackend.settings")

# IMPORTANT: get_asgi_application() MUST be called before importing
# anything that touches Django models. The settings need to be fully
# loaded first; importing routing pulls in consumers which pull in
# models.
from django.core.asgi import get_asgi_application
django_asgi_app = get_asgi_application()

# Now safe to import routing
from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import AllowedHostsOriginValidator
from core import routing as ws_routing


application = ProtocolTypeRouter({
    "http":      django_asgi_app,
    "websocket": AllowedHostsOriginValidator(
        URLRouter(ws_routing.websocket_urlpatterns)
    ),
})
