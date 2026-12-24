import pytest
from django.conf import settings
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db
CREDENTIALS = {"email": "ada@example.com", "password": "s3cret-pass!"}


@pytest.fixture
def signed_in(make_user):
    make_user("ada")
    client = APIClient()
    assert client.post("/api/auth/login/", CREDENTIALS, format="json").status_code == 200
    return client


def test_register_signs_the_user_in():
    client = APIClient()
    response = client.post(
        "/api/auth/register/",
        CREDENTIALS | {"name": "Ada", "email": "Ada@Example.com"},
        format="json",
    )
    assert response.status_code == 201
    assert response.data["user"]["email"] == "ada@example.com"
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    assert client.get("/api/workspaces/").status_code == 200


def test_register_rejects_weak_passwords_and_duplicate_emails(make_user):
    make_user("ada")
    body = {"email": "ADA@example.com", "name": "Ada", "password": "12345"}
    assert "email" in APIClient().post("/api/auth/register/", body, format="json").data
    body["email"] = "new@example.com"
    assert "password" in APIClient().post("/api/auth/register/", body, format="json").data


def test_wrong_password_is_rejected(make_user):
    make_user("ada")
    body = CREDENTIALS | {"password": "nope"}
    assert APIClient().post("/api/auth/login/", body, format="json").status_code == 401


def test_refresh_cookie_is_locked_down(signed_in):
    cookie = signed_in.cookies[settings.REFRESH_COOKIE]
    assert cookie["httponly"] and cookie["samesite"] == "Strict"
    assert cookie["path"] == "/api/auth/"


def test_refresh_token_works_once(signed_in):
    old = signed_in.cookies[settings.REFRESH_COOKIE].value
    assert signed_in.post("/api/auth/refresh/").status_code == 200
    signed_in.cookies[settings.REFRESH_COOKIE] = old
    assert signed_in.post("/api/auth/refresh/").status_code == 401


def test_logout_revokes_the_refresh_token(signed_in):
    token = signed_in.cookies[settings.REFRESH_COOKIE].value
    assert signed_in.post("/api/auth/logout/").status_code == 204
    signed_in.cookies[settings.REFRESH_COOKIE] = token
    assert signed_in.post("/api/auth/refresh/").status_code == 401


def test_refresh_without_a_cookie_is_not_an_error(db):
    assert APIClient().post("/api/auth/refresh/").status_code == 204


def test_api_requires_a_token():
    assert APIClient().get("/api/workspaces/").status_code == 401
