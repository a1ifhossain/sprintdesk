"""Every write to an issue goes through here, so locking and history cannot be skipped."""

from django.db import transaction
from django.db.models import F, Max
from rest_framework.exceptions import APIException, ValidationError

from .models import Activity, Issue, Project

POSITION_GAP = 1 << 16


class VersionConflict(APIException):
    status_code = 409
    default_code = "version_conflict"
    default_detail = "Someone else changed this issue. Reload it and try again."


def _display(value):
    if value is None or isinstance(value, str | int):
        return value
    return getattr(value, "name", None) or str(value)


def _lock_project(project: Project) -> Project:
    # One lock per project keeps numbering and ordering consistent and gives every
    # writer the same lock order (project, then issue), which rules out deadlocks.
    return Project.objects.select_for_update().get(pk=project.pk)


def _lock_issue(issue: Issue, version: int) -> Issue:
    locked = Issue.objects.select_for_update().get(pk=issue.pk)
    if locked.version != version:
        raise VersionConflict()
    return locked


def _end_of_column(project: Project, status: str) -> int:
    last = project.issues.filter(status=status).aggregate(last=Max("position"))["last"]
    return POSITION_GAP if last is None else last + POSITION_GAP


@transaction.atomic
def create_issue(*, project: Project, reporter, **fields) -> Issue:
    project = _lock_project(project)
    project.issue_counter = F("issue_counter") + 1
    project.save(update_fields=["issue_counter"])
    project.refresh_from_db(fields=["issue_counter"])
    issue = Issue(project=project, number=project.issue_counter, reporter=reporter, **fields)
    issue.position = _end_of_column(project, issue.status)
    issue.save()
    Activity.objects.create(issue=issue, actor=reporter, changes={"created": [None, issue.title]})
    return issue


@transaction.atomic
def update_issue(*, issue: Issue, actor, version: int, **fields) -> Issue:
    project = _lock_project(issue.project)
    issue = _lock_issue(issue, version)
    changes = {}
    for name, new in fields.items():
        old = getattr(issue, name)
        if old != new:
            # Descriptions are long; history records that they changed, not both copies.
            changes[name] = (
                [None, None] if name == "description" else [_display(old), _display(new)]
            )
            setattr(issue, name, new)
    if not changes:
        return issue
    if "status" in changes:
        issue.position = _end_of_column(project, issue.status)
    issue.version += 1
    issue.save()
    Activity.objects.create(issue=issue, actor=actor, changes=changes)
    return issue


@transaction.atomic
def move_issue(*, issue: Issue, actor, version: int, status: str, before: int | None) -> Issue:
    """Place an issue in a column, directly above issue number `before` (or at the end)."""
    project = _lock_project(issue.project)
    issue = _lock_issue(issue, version)
    column = project.issues.filter(status=status).exclude(pk=issue.pk)

    if before is None:
        position = _end_of_column(project, status)
    else:
        target = column.filter(number=before).first()
        if target is None:
            raise ValidationError({"before": "That issue is not in the target column."})
        position = _position_above(column, target)
        if position is None:
            _spread(column)
            target.refresh_from_db()
            position = _position_above(column, target)

    old_status = issue.status
    issue.status, issue.position = status, position
    issue.version += 1
    issue.save()
    if old_status != status:
        Activity.objects.create(issue=issue, actor=actor, changes={"status": [old_status, status]})
    return issue


def _position_above(column, target: Issue) -> int | None:
    previous = column.filter(position__lt=target.position).aggregate(p=Max("position"))["p"]
    if previous is None:
        return target.position - POSITION_GAP
    middle = (previous + target.position) // 2
    return middle if previous < middle < target.position else None


def _spread(column) -> None:
    """Restore even gaps once repeated drops into the same spot have used them up."""
    issues = list(column.order_by("position", "id"))
    for index, item in enumerate(issues, start=1):
        item.position = index * POSITION_GAP
    Issue.objects.bulk_update(issues, ["position"], batch_size=500)
