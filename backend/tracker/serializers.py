from django.utils.text import slugify
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from accounts.models import User
from accounts.serializers import UserSerializer

from .models import Activity, Comment, Issue, Membership, Project, Role, Status, Workspace


class WorkspaceSerializer(serializers.ModelSerializer):
    role = serializers.ChoiceField(choices=Role.choices, read_only=True)

    class Meta:
        model = Workspace
        fields = ["id", "name", "slug", "role"]
        read_only_fields = ["slug"]

    def validate_name(self, value):
        if not slugify(value):
            raise serializers.ValidationError("Include at least one letter or number (a-z, 0-9).")
        return value


class MembershipSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    email = serializers.EmailField(write_only=True)

    class Meta:
        model = Membership
        fields = ["id", "user", "email", "role"]

    def validate_email(self, value):
        user = User.objects.filter(email__iexact=value, is_active=True).first()
        if user is None:
            raise serializers.ValidationError("Nobody has registered with this email yet.")
        if self.context["workspace"].memberships.filter(user=user).exists():
            raise serializers.ValidationError("This person is already a member.")
        self.context["invitee"] = user
        return value


class MembershipRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Membership
        fields = ["role"]


class ProjectSerializer(serializers.ModelSerializer):
    open_issues = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Project
        fields = ["id", "name", "key", "open_issues"]

    def validate_key(self, value):
        if self.context["workspace"].projects.filter(key=value).exists():
            raise serializers.ValidationError("Another project already uses this key.")
        return value


class IssueSerializer(serializers.ModelSerializer):
    key = serializers.SerializerMethodField()
    assignee = UserSerializer(read_only=True)
    reporter = UserSerializer(read_only=True, allow_null=True)
    assignee_id = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(),
        source="assignee",
        write_only=True,
        required=False,
        allow_null=True,
    )
    comment_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Issue
        fields = [
            "key",
            "number",
            "title",
            "description",
            "status",
            "priority",
            "assignee",
            "assignee_id",
            "reporter",
            "due_date",
            "version",
            "comment_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["number", "version"]
        extra_kwargs = {"assignee": {"allow_null": True}}

    @extend_schema_field(str)
    def get_key(self, issue):
        return f"{self.context['project'].key}-{issue.number}"

    def validate_assignee_id(self, user):
        if user and not self.context["workspace"].memberships.filter(user=user).exists():
            raise serializers.ValidationError("The assignee must be a workspace member.")
        return user


class IssueUpdateSerializer(IssueSerializer):
    """Updates must say which version they were based on."""

    version = serializers.IntegerField(min_value=1)

    class Meta(IssueSerializer.Meta):
        read_only_fields = ["number"]


class IssueMoveSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Status.choices)
    before = serializers.IntegerField(allow_null=True, default=None)
    version = serializers.IntegerField(min_value=1)


class CommentSerializer(serializers.ModelSerializer):
    author = UserSerializer(read_only=True, allow_null=True)

    class Meta:
        model = Comment
        fields = ["id", "author", "body", "created_at"]


class ActivitySerializer(serializers.ModelSerializer):
    actor = UserSerializer(read_only=True, allow_null=True)
    changes = serializers.DictField(child=serializers.ListField(child=serializers.JSONField()))

    class Meta:
        model = Activity
        fields = ["id", "actor", "changes", "created_at"]
