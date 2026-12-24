from concurrent.futures import ThreadPoolExecutor

import pytest
from django.db import connection

from tracker import services
from tracker.models import Issue, Role

ISSUES = "/api/workspaces/acme/projects/CORE/issues/"


def column(status="todo"):
    return list(Issue.objects.filter(status=status).values_list("title", flat=True))


@pytest.mark.django_db
def test_stale_update_is_rejected_and_nothing_is_lost(join, make_issue):
    make_issue("Original")
    client = join(Role.MEMBER)
    first = client.patch(ISSUES + "1/", {"title": "First", "version": 1}, format="json")
    assert first.status_code == 200 and first.data["version"] == 2
    stale = client.patch(ISSUES + "1/", {"title": "Second", "version": 1}, format="json")
    assert stale.status_code == 409
    assert client.get(ISSUES + "1/").data["title"] == "First"
    assert client.patch(ISSUES + "1/", {"title": "No version"}, format="json").status_code == 400


@pytest.mark.django_db
def test_history_records_old_and_new_values(join, make_issue):
    make_issue("Bug")
    client = join(Role.MEMBER)
    body = {"priority": "urgent", "assignee_id": client.user.pk, "version": 1}
    client.patch(ISSUES + "1/", body, format="json")
    latest = client.get(ISSUES + "1/activity/").data[0]
    assert latest["changes"] == {"priority": ["medium", "urgent"], "assignee": [None, "Member"]}


@pytest.mark.django_db
def test_move_places_issue_above_target(join, make_issue):
    for title in "ABC":
        make_issue(title, status="todo")
    make_issue("D")
    client = join(Role.MEMBER)
    body = {"status": "todo", "before": 2, "version": 1}
    assert client.post(ISSUES + "4/move/", body, format="json").status_code == 200
    assert column() == ["A", "D", "B", "C"]
    body = {"status": "todo", "before": None, "version": 1}
    client.post(ISSUES + "1/move/", body, format="json")
    assert column() == ["D", "B", "C", "A"]
    listed = client.get(ISSUES, {"status": "todo"}).data["results"]
    assert [issue["title"] for issue in listed] == ["D", "B", "C", "A"]


@pytest.mark.django_db
def test_order_survives_exhausting_the_gaps(make_issue, monkeypatch):
    monkeypatch.setattr(services, "POSITION_GAP", 4)
    first, last = make_issue("first", status="todo"), make_issue("last", status="todo")
    for index in range(12):
        issue = make_issue(str(index))
        services.move_issue(issue=issue, actor=None, version=1, status="todo", before=last.number)
    assert column() == [first.title, *map(str, range(12)), last.title]


@pytest.mark.django_db
def test_move_rejects_target_in_another_column(join, make_issue):
    make_issue("A", status="done")
    make_issue("B")
    body = {"status": "todo", "before": 1, "version": 1}
    assert join(Role.MEMBER).post(ISSUES + "2/move/", body, format="json").status_code == 400


@pytest.mark.django_db
def test_search_stems_words_and_ranks_titles_first(join, make_issue):
    make_issue("Unrelated", description="The export button crashes")
    make_issue("Exporting orders times out")
    make_issue("Something else")
    results = join(Role.VIEWER).get(ISSUES, {"q": "exports"}).data["results"]
    assert [issue["number"] for issue in results] == [2, 1]


@pytest.mark.django_db
def test_filters(join, make_issue):
    client = join(Role.MEMBER)
    make_issue("Mine", assignee=client.user, priority="high")
    make_issue("Nobody's")

    def titles(**params):
        return [issue["title"] for issue in client.get(ISSUES, params).data["results"]]

    assert titles(assignee="me") == ["Mine"]
    assert titles(assignee="none") == ["Nobody's"]
    assert titles(priority="high") == ["Mine"]
    assert client.get(ISSUES, {"priority": "bogus"}).status_code == 400
    assert client.get(ISSUES, {"assignee": "bogus"}).status_code == 400


@pytest.mark.django_db
def test_list_query_count_does_not_grow(join, make_issue, django_assert_num_queries):
    client = join(Role.MEMBER)
    for _ in range(10):
        make_issue(assignee=client.user)
    with django_assert_num_queries(4):  # membership, project, count, issues
        client.get(ISSUES)


@pytest.mark.django_db
def test_only_reporter_or_admin_deletes(join, make_issue):
    make_issue()
    assert join(Role.MEMBER).delete(ISSUES + "1/").status_code == 403
    assert join(Role.ADMIN).delete(ISSUES + "1/").status_code == 204


def run_in_threads(function, arguments):
    def call(argument):
        try:
            return function(argument)
        finally:
            connection.close()

    with ThreadPoolExecutor(len(arguments)) as pool:
        return list(pool.map(call, arguments))


@pytest.mark.django_db(transaction=True)
def test_concurrent_creates_get_distinct_numbers(make_issue):
    run_in_threads(lambda n: make_issue(str(n)), range(8))
    assert sorted(Issue.objects.values_list("number", flat=True)) == list(range(1, 9))


@pytest.mark.django_db(transaction=True)
def test_only_one_of_many_concurrent_edits_wins(make_issue):
    issue = make_issue()

    def edit(title):
        try:
            services.update_issue(issue=issue, actor=None, version=1, title=title)
        except services.VersionConflict:
            return False
        return True

    assert sum(run_in_threads(edit, [str(n) for n in range(6)])) == 1
