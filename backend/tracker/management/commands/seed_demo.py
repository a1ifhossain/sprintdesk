from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from tracker import services
from tracker.models import Comment, Membership, Project, Role, Workspace

PASSWORD = "demo-pass-2026"  # noqa: S105
PEOPLE = [
    ("owner@demo.test", "Maya Karim", Role.OWNER),
    ("dev@demo.test", "Tom Okafor", Role.MEMBER),
    ("viewer@demo.test", "Lena Fischer", Role.VIEWER),
]
ISSUES = [
    ("Checkout fails when the cart holds an expired coupon", "in_progress", "urgent", 0, 1),
    ("Rate-limit password reset emails", "in_progress", "high", 1, 4),
    ("Add CSV export to the orders table", "todo", "medium", 1, 9),
    ("Order search ignores accents in customer names", "todo", "high", 0, 6),
    ("Document the refund webhook payload", "todo", "low", None, None),
    ("Show delivery estimates on the product page", "backlog", "medium", None, None),
    ("Support saved addresses for guest checkout", "backlog", "low", None, None),
    ("Audit slow queries on the reports page", "backlog", "high", 1, None),
    ("Upgrade payment SDK before the old version is retired", "done", "urgent", 0, None),
    ("Compress product images on upload", "done", "medium", 1, None),
]


class Command(BaseCommand):
    help = "Create a demo workspace. Safe to run repeatedly."

    @transaction.atomic
    def handle(self, *args, **options):
        if Workspace.objects.filter(slug="northwind").exists():
            self.stdout.write("Demo workspace already exists.")
            return
        workspace = Workspace.objects.create(name="Northwind", slug="northwind")
        people = []
        for email, name, role in PEOPLE:
            user = User.objects.filter(email=email).first() or User.objects.create_user(
                email, PASSWORD, name=name
            )
            Membership.objects.create(workspace=workspace, user=user, role=role)
            people.append(user)
        shop = Project.objects.create(workspace=workspace, name="Online shop", key="SHOP")
        Project.objects.create(workspace=workspace, name="Mobile app", key="APP")
        today = timezone.localdate()
        for title, status, priority, assignee, due in ISSUES:
            issue = services.create_issue(
                project=shop,
                reporter=people[0],
                title=title,
                status=status,
                priority=priority,
                assignee=None if assignee is None else people[assignee],
                due_date=due and today + timedelta(days=due),
            )
            if priority == "urgent":
                Comment.objects.create(
                    issue=issue, author=people[1], body="Reproduced on staging. Taking a look."
                )
        self.stdout.write(self.style.SUCCESS("Demo workspace created."))
