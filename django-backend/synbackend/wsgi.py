"""WSGI entry — gunicorn synbackend.wsgi:application."""
import os
from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "synbackend.settings")
application = get_wsgi_application()
