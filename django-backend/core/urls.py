"""Route map for the core app — all under /api/ in the project urls."""
from django.urls import path
from . import views

urlpatterns = [
    path("auth/register", views.register,        name="register"),
    path("auth/login",    views.login,           name="login"),
    path("auth/me",       views.me,              name="me"),
    path("auth/logout",   views.logout,          name="logout"),
    path("auth/disable",  views.disable_account, name="disable"),
    path("auth/delete",   views.delete_account,  name="delete_account"),
]
