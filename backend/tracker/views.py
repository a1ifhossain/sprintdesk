from django.contrib.postgres.search import SearchQuery, SearchRank
from django.db import IntegrityError, transaction
from django.db.models import Count, F, Q
from django.shortcuts import get_object_or_404
from django.utils.functional import cached_property
from django.utils.text import slugify
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import LimitOffsetPagination
from rest_framework.permissions import SAFE_METHODS
from rest_framework.response import Response

from . import services
from .models import Activity, Comment, Issue, Membership, Priority, Project, Role, Status, Workspace
from .serializers import (
    ActivitySerializer,
    CommentSerializer,
    IssueMoveSerializer,
    IssueSerializer,
    IssueUpdateSerializer,
    MembershipRoleSerializer,
    MembershipSerializer,
    ProjectSerializer,
    WorkspaceSerializer,
)


class WorkspaceListView(generics.ListCreateAPIView):
    serializer_class = WorkspaceSerializer

    def get_queryset(self):
        return (
            Workspace.objects.filter(memberships__user=self.request.user)
            .annotate(role=F("memberships__role"))
            .order_by("name")
        )

    def perform_create(self, serializer):
        base = slugify(serializer.validated_data["name"])[:40]
        for attempt in range(1, 50):
            slug = base if attempt == 1 else f"{base}-{attempt}"
            try:
                with transaction.atomic():
                    workspace = serializer.save(slug=slug)
                    Membership.objects.create(
                        workspace=workspace, user=self.request.user, role=Role.OWNER
                    )
            except IntegrityError:
                continue
            workspace.role = Role.OWNER
            return
        raise ValidationError({"name": "Choose a different workspace name."})


class WorkspaceScopedView(generics.GenericAPIView):
    """Resolves the tenant from the URL.

    Non-members get 404 rather than 403, so workspace names cannot be probed. All
    lookups below start from `self.workspace`, never from an unscoped manager.
    """

    write_role = Role.MEMBER

    @cached_property
    def membership(self) -> Membership:
        return get_object_or_404(
            Membership.objects.select_related("workspace"),
            workspace__slug=self.kwargs["workspace"],
            user=self.request.user,
        )

    @property
    def workspace(self) -> Workspace:
        return self.membership.workspace

    @cached_property
    def project(self) -> Project:
        return get_object_or_404(self.workspace.projects, key=self.kwargs["project"])

    @cached_property
    def issue(self) -> Issue:
        return get_object_or_404(
            self.project.issues.select_related("project", "assignee", "reporter").annotate(
                comment_count=Count("comments")
            ),
            number=self.kwargs["number"],
        )

    def check_permissions(self, request):
        super().check_permissions(request)
        needed = Role.VIEWER if request.method in SAFE_METHODS else self.write_role
        if not self.membership.has_role(needed):
            raise PermissionDenied(f"This action needs the {needed.value} role.")

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if not getattr(self, "swagger_fake_view", False):
            context["workspace"] = self.workspace
            if "project" in self.kwargs:
                context["project"] = self.project
        return context


class MemberListView(WorkspaceScopedView, generics.ListCreateAPIView):
    serializer_class = MembershipSerializer
    queryset = Membership.objects.none()
    write_role = Role.ADMIN

    def get_queryset(self):
        return self.workspace.memberships.select_related("user").order_by("user__name")

    def perform_create(self, serializer):
        role = Role(serializer.validated_data.get("role", Role.MEMBER))
        if role.rank > Role(self.membership.role).rank:
            raise PermissionDenied("You cannot grant a role above your own.")
        serializer.validated_data.pop("email")
        try:
            with transaction.atomic():
                serializer.save(workspace=self.workspace, user=serializer.context["invitee"])
        except IntegrityError as error:
            raise ValidationError({"email": ["This person is already a member."]}) from error


class MemberDetailView(WorkspaceScopedView):
    serializer_class = MembershipRoleSerializer
    queryset = Membership.objects.none()
    write_role = Role.ADMIN

    def _change(self, apply, new_role: Role | None):
        with transaction.atomic():
            # Locking the workspace serialises role changes, so two owners cannot
            # demote each other at the same moment and leave nobody in charge.
            Workspace.objects.select_for_update().get(pk=self.workspace.pk)
            member = get_object_or_404(self.workspace.memberships, pk=self.kwargs["pk"])
            own_rank = Role(self.membership.role).rank
            if max(Role(member.role).rank, new_role.rank if new_role else 0) > own_rank:
                raise PermissionDenied("You cannot manage a role above your own.")
            owners = self.workspace.memberships.filter(role=Role.OWNER)
            if member.role == Role.OWNER and new_role != Role.OWNER and owners.count() == 1:
                raise ValidationError({"role": ["A workspace needs at least one owner."]})
            apply(member)
            return member

    @extend_schema(responses=MembershipSerializer)
    def patch(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        role = Role(serializer.validated_data.get("role", Role.MEMBER))

        def apply(member):
            member.role = role
            member.save(update_fields=["role"])

        return Response(MembershipSerializer(self._change(apply, role)).data)

    @extend_schema(responses={204: None})
    def delete(self, request, *args, **kwargs):
        def apply(member):
            Issue.objects.filter(project__workspace=self.workspace, assignee=member.user_id).update(
                assignee=None, version=F("version") + 1
            )
            member.delete()

        self._change(apply, None)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectListView(WorkspaceScopedView, generics.ListCreateAPIView):
    serializer_class = ProjectSerializer
    queryset = Project.objects.none()
    write_role = Role.ADMIN

    def get_queryset(self):
        return self.workspace.projects.annotate(
            open_issues=Count("issues", filter=~Q(issues__status=Status.DONE))
        ).order_by("name", "id")

    def perform_create(self, serializer):
        serializer.save(workspace=self.workspace)


class IssuePagination(LimitOffsetPagination):
    default_limit = 300
    max_limit = 500


@extend_schema(
    parameters=[
        OpenApiParameter("q", str, description="Full-text search, best match first."),
        OpenApiParameter("assignee", str, description="A user id, `me` or `none`."),
        OpenApiParameter("priority", str, enum=Priority.values),
        OpenApiParameter("status", str, enum=Status.values),
    ]
)
class IssueListView(WorkspaceScopedView, generics.ListCreateAPIView):
    serializer_class = IssueSerializer
    queryset = Issue.objects.none()
    pagination_class = IssuePagination

    def get_queryset(self):
        params = self.request.query_params
        issues = (
            self.project.issues.select_related("assignee", "reporter")
            .defer("search")
            .annotate(comment_count=Count("comments"))
            # Explicit, because Django drops Meta.ordering from GROUP BY queries.
            .order_by("position", "id")
        )
        for name, allowed in (("priority", Priority.values), ("status", Status.values)):
            if value := params.get(name):
                if value not in allowed:
                    raise ValidationError({name: [f"Choose one of: {', '.join(allowed)}."]})
                issues = issues.filter(**{name: value})
        if assignee := params.get("assignee"):
            if assignee == "me":
                issues = issues.filter(assignee=self.request.user)
            elif assignee == "none":
                issues = issues.filter(assignee=None)
            elif assignee.isdecimal() and len(assignee) < 19:
                issues = issues.filter(assignee=int(assignee))
            else:
                raise ValidationError({"assignee": ["Use a user id, `me` or `none`."]})
        if text := params.get("q", "").replace("\x00", "").strip():
            query = SearchQuery(text, search_type="websearch", config="english")
            issues = (
                issues.filter(search=query)
                .annotate(relevance=SearchRank(F("search"), query))
                .order_by("-relevance", "position", "id")
            )
        return issues

    def perform_create(self, serializer):
        serializer.instance = services.create_issue(
            project=self.project, reporter=self.request.user, **serializer.validated_data
        )


class IssueDetailView(WorkspaceScopedView):
    serializer_class = IssueSerializer
    queryset = Issue.objects.none()

    def get(self, request, *args, **kwargs):
        return Response(self.get_serializer(self.issue).data)

    @extend_schema(request=IssueUpdateSerializer)
    def patch(self, request, *args, **kwargs):
        if "version" not in request.data:
            raise ValidationError({"version": ["Send the version you are editing."]})
        serializer = IssueUpdateSerializer(
            self.issue, data=request.data, partial=True, context=self.get_serializer_context()
        )
        serializer.is_valid(raise_exception=True)
        updated = services.update_issue(
            issue=self.issue, actor=request.user, **serializer.validated_data
        )
        updated.comment_count = self.issue.comment_count
        return Response(self.get_serializer(updated).data)

    @extend_schema(responses={204: None})
    def delete(self, request, *args, **kwargs):
        if not self.membership.has_role(Role.ADMIN) and self.issue.reporter_id != request.user.pk:
            raise PermissionDenied("Only the reporter or an admin can delete an issue.")
        self.issue.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class IssueMoveView(WorkspaceScopedView):
    serializer_class = IssueMoveSerializer
    queryset = Issue.objects.none()

    @extend_schema(responses=IssueSerializer)
    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        moved = services.move_issue(
            issue=self.issue, actor=request.user, **serializer.validated_data
        )
        moved.comment_count = self.issue.comment_count
        return Response(IssueSerializer(moved, context=self.get_serializer_context()).data)


class CommentListView(WorkspaceScopedView, generics.ListCreateAPIView):
    serializer_class = CommentSerializer
    queryset = Comment.objects.none()

    def get_queryset(self):
        return self.issue.comments.select_related("author")

    def perform_create(self, serializer):
        serializer.save(issue=self.issue, author=self.request.user)


class ActivityListView(WorkspaceScopedView, generics.ListAPIView):
    serializer_class = ActivitySerializer
    queryset = Activity.objects.none()

    def get_queryset(self):
        return self.issue.activity.select_related("actor")[:50]
