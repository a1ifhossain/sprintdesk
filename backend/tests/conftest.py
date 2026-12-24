import pytest
from rest_framework.test import APIClient

from accounts.models import User
from tracker import services
from tracker.models import Membership, Project, Role, Workspace


@pytest.fixture(autouse=True)
def fast_and_unthrottled(settings, monkeypatch):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    monkeypatch.setattr(
        "rest_framework.throttling.ScopedRateThrottle.allow_request", lambda *a: True
    )


@pytest.fixture
def make_user(db):
    def make(name):
        return User.objects.create_user(f"{name}@example.com", "s3cret-pass!", name=name.title())

    return make


@pytest.fixture
def workspace(db):
    return Workspace.objects.create(name="Acme", slug="acme")


@pytest.fixture
def project(workspace):
    return Project.objects.create(workspace=workspace, name="Core", key="CORE")


@pytest.fixture
def join(workspace, make_user):
    """Add a user with the given role and return a signed-in API client."""

    def make(role: Role, name=None):
        user = make_user(name or role.value)
        Membership.objects.create(workspace=workspace, user=user, role=role)
        client = APIClient()
        client.force_authenticate(user)
        client.user = user
        return client

    return make


@pytest.fixture
def make_issue(project):
    def make(title="Issue", **fields):
        return services.create_issue(project=project, reporter=None, title=title, **fields)

    return make
