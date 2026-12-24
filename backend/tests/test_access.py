import pytest
from rest_framework.test import APIClient

from tracker.models import Membership, Role

pytestmark = pytest.mark.django_db
MEMBERS = "/api/workspaces/acme/members/"
ISSUES = "/api/workspaces/acme/projects/CORE/issues/"


@pytest.mark.parametrize(
    "path",
    [MEMBERS, "/api/workspaces/acme/projects/", ISSUES, ISSUES + "1/", ISSUES + "1/activity/"],
)
def test_outsiders_cannot_tell_a_workspace_exists(path, make_user, make_issue):
    make_issue()
    outsider = APIClient()
    outsider.force_authenticate(make_user("outsider"))
    assert outsider.get(path).status_code == 404


@pytest.mark.parametrize(
    ("role", "issue_status", "project_status"),
    [(Role.VIEWER, 403, 403), (Role.MEMBER, 201, 403), (Role.ADMIN, 201, 201)],
)
def test_roles_gate_writes(role, issue_status, project_status, join, project):
    client = join(role)
    assert client.get(ISSUES).status_code == 200
    assert client.post(ISSUES, {"title": "New"}, format="json").status_code == issue_status
    body = {"name": "Second", "key": "TWO"}
    response = client.post("/api/workspaces/acme/projects/", body, format="json")
    assert response.status_code == project_status


def test_admin_cannot_grant_or_remove_owner(join, make_user):
    owner, admin = join(Role.OWNER), join(Role.ADMIN)
    make_user("newbie")
    body = {"email": "newbie@example.com", "role": "owner"}
    assert admin.post(MEMBERS, body, format="json").status_code == 403
    owner_membership = Membership.objects.get(user=owner.user)
    assert admin.delete(f"{MEMBERS}{owner_membership.pk}/").status_code == 403


def test_last_owner_cannot_leave(join):
    owner = join(Role.OWNER)
    membership = Membership.objects.get(user=owner.user)
    url = f"{MEMBERS}{membership.pk}/"
    assert owner.delete(url).status_code == 400
    assert owner.patch(url, {"role": "member"}, format="json").status_code == 400


def test_removing_a_member_unassigns_their_issues(join, make_issue):
    owner, member = join(Role.OWNER), join(Role.MEMBER)
    issue = make_issue(assignee=member.user)
    membership = Membership.objects.get(user=member.user)
    assert owner.delete(f"{MEMBERS}{membership.pk}/").status_code == 204
    issue.refresh_from_db()
    assert issue.assignee is None
    assert member.get(ISSUES).status_code == 404


def test_assignee_must_be_a_member(join, project, make_user):
    outsider = make_user("outsider")
    body = {"title": "Leak", "assignee_id": outsider.pk}
    assert join(Role.MEMBER).post(ISSUES, body, format="json").status_code == 400


def test_projects_are_listed_by_name(join, project):
    client = join(Role.ADMIN)
    for name, key in (("Zebra", "ZED"), ("Apple", "APP")):
        client.post("/api/workspaces/acme/projects/", {"name": name, "key": key}, format="json")
    listed = client.get("/api/workspaces/acme/projects/").data
    assert [item["name"] for item in listed] == ["Apple", "Core", "Zebra"]


def test_same_workspace_name_gets_a_new_slug(join):
    client = join(Role.MEMBER)
    response = client.post("/api/workspaces/", {"name": "Acme"}, format="json")
    assert response.status_code == 201
    assert response.data["slug"] == "acme-2" and response.data["role"] == "owner"
