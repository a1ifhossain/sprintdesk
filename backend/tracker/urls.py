from django.urls import path

from . import views

W = "workspaces/<slug:workspace>/"
P = W + "projects/<str:project>/"
I = P + "issues/<int:number>/"  # noqa: E741

urlpatterns = [
    path("workspaces/", views.WorkspaceListView.as_view()),
    path(W + "members/", views.MemberListView.as_view()),
    path(W + "members/<int:pk>/", views.MemberDetailView.as_view()),
    path(W + "projects/", views.ProjectListView.as_view()),
    path(P + "issues/", views.IssueListView.as_view()),
    path(I, views.IssueDetailView.as_view()),
    path(I + "move/", views.IssueMoveView.as_view()),
    path(I + "comments/", views.CommentListView.as_view()),
    path(I + "activity/", views.ActivityListView.as_view()),
]
