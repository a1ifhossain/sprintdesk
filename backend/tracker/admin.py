from django.contrib import admin

from .models import Issue, Membership, Project, Workspace


class MembershipInline(admin.TabularInline):
    model = Membership
    extra = 0


@admin.register(Workspace)
class WorkspaceAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "created_at"]
    inlines = [MembershipInline]


admin.site.register(Project)


@admin.register(Issue)
class IssueAdmin(admin.ModelAdmin):
    """Read-only: edits must go through the API so locking and history apply."""

    list_display = ["__str__", "title", "status", "priority"]
    list_filter = ["status", "priority"]
    list_select_related = ["project"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
