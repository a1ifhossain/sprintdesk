"""Token flow: a short-lived access token in memory, a rotating refresh token in a cookie.

The refresh cookie is HttpOnly (scripts cannot read it) and SameSite=Strict (other sites
cannot send it), and every use blacklists the token that was presented.
"""

from contextlib import suppress

from django.conf import settings
from django.contrib.auth import authenticate
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User
from .serializers import LoginSerializer, RegisterSerializer, SessionSerializer, UserSerializer

COOKIE_PATH = "/api/auth/"


def session_response(user, status_code=status.HTTP_200_OK):
    refresh = RefreshToken.for_user(user)
    response = Response(
        {"access": str(refresh.access_token), "user": UserSerializer(user).data},
        status=status_code,
    )
    response.set_cookie(
        settings.REFRESH_COOKIE,
        str(refresh),
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="Strict",
        path=COOKIE_PATH,
    )
    return response


class PublicAuthView(APIView):
    throttle_classes = [ScopedRateThrottle]
    authentication_classes = []
    permission_classes = [AllowAny]

    def get_authenticate_header(self, request):
        # Without this DRF turns AuthenticationFailed into a 403.
        return "Bearer"


class RegisterView(PublicAuthView):
    throttle_scope = "auth"

    @extend_schema(request=RegisterSerializer, responses={201: SessionSerializer})
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return session_response(serializer.save(), status.HTTP_201_CREATED)


class LoginView(PublicAuthView):
    throttle_scope = "auth"

    @extend_schema(request=LoginSerializer, responses=SessionSerializer)
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(request, **serializer.validated_data)
        if user is None:
            raise AuthenticationFailed("Email or password is incorrect.")
        return session_response(user)


class RefreshView(PublicAuthView):
    @extend_schema(request=None, responses={200: SessionSerializer, 204: None})
    def post(self, request):
        if settings.REFRESH_COOKIE not in request.COOKIES:
            return Response(status=status.HTTP_204_NO_CONTENT)  # A visitor, not an error.
        try:
            token = RefreshToken(request.COOKIES[settings.REFRESH_COOKIE])
            user = User.objects.get(pk=token["user_id"], is_active=True)
            _, first_use = token.blacklist()
        except (TokenError, User.DoesNotExist) as error:
            raise AuthenticationFailed("Your session has expired. Sign in again.") from error
        if not first_use:  # Two requests raced with the same token; only one may win.
            raise AuthenticationFailed("Your session has expired. Sign in again.")
        return session_response(user)


class LogoutView(PublicAuthView):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        with suppress(TokenError):  # Already expired or revoked: the outcome is the same.
            RefreshToken(request.COOKIES.get(settings.REFRESH_COOKIE, "")).blacklist()
        response = Response(status=status.HTTP_204_NO_CONTENT)
        response.delete_cookie(settings.REFRESH_COOKIE, path=COOKIE_PATH, samesite="Strict")
        return response
