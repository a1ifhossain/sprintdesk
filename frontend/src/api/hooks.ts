import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { placeIssue, type Placement } from '../lib/board'
import { request } from './client'
import type { components } from './schema'

type Schemas = components['schemas']
export type User = Schemas['User']
export type Workspace = Schemas['Workspace']
export type Project = Schemas['Project']
export type Member = Schemas['Membership']
export type Issue = Schemas['Issue']
export type Comment = Schemas['Comment']
export type Activity = Schemas['Activity']
export type Role = Schemas['RoleEnum']
export type Status = Schemas['StatusEnum']
export type Priority = Schemas['PriorityEnum']
export type NewIssue = Schemas['IssueRequest']
export type IssueEdit = Omit<Schemas['PatchedIssueUpdateRequest'], 'version'> & { version: number }
export type IssuePage = Schemas['PaginatedIssueList']

export interface Filters {
  q: string
  assignee: string
  priority: string
}

const workspacePath = (workspace: string) => `/workspaces/${workspace}`
const issuesPath = (workspace: string, project: string) =>
  `${workspacePath(workspace)}/projects/${project}/issues/`

export function useWorkspaces() {
  return useQuery({
    queryKey: ['workspaces'],
    queryFn: () => request<Workspace[]>('/workspaces/'),
  })
}

export function useProjects(workspace: string) {
  return useQuery({
    queryKey: ['projects', workspace],
    queryFn: () => request<Project[]>(`${workspacePath(workspace)}/projects/`),
  })
}

export function useMembers(workspace: string) {
  return useQuery({
    queryKey: ['members', workspace],
    queryFn: () => request<Member[]>(`${workspacePath(workspace)}/members/`),
  })
}

export function useIssues(workspace: string, project: string, filters: Filters, paused: boolean) {
  const active = Object.entries(filters).filter(([, value]) => value)
  const query = new URLSearchParams(active)
  return useQuery({
    queryKey: ['issues', workspace, project, filters],
    queryFn: () => request<IssuePage>(`${issuesPath(workspace, project)}?${query}`),
    placeholderData: (previous, query) =>
      query?.queryKey[2] === project && query.queryKey[1] === workspace ? previous : undefined,
    // Picks up teammates' changes. Paused mid-drag so cards do not jump.
    refetchInterval: paused ? false : 15_000,
  })
}

export function useIssue(workspace: string, project: string, number: number) {
  return useQuery({
    queryKey: ['issue', workspace, project, number],
    queryFn: () => request<Issue>(`${issuesPath(workspace, project)}${number}/`),
  })
}

export function useComments(workspace: string, project: string, number: number) {
  return useQuery({
    queryKey: ['issue', workspace, project, number, 'comments'],
    queryFn: () => request<Comment[]>(`${issuesPath(workspace, project)}${number}/comments/`),
  })
}

export function useActivity(workspace: string, project: string, number: number) {
  return useQuery({
    queryKey: ['issue', workspace, project, number, 'activity'],
    queryFn: () => request<Activity[]>(`${issuesPath(workspace, project)}${number}/activity/`),
  })
}

export function useIssueMutations(workspace: string, project: string) {
  const client = useQueryClient()
  const path = issuesPath(workspace, project)
  const issuesKey = ['issues', workspace, project]
  const refreshLists = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: issuesKey }),
      client.invalidateQueries({ queryKey: ['projects', workspace] }),
    ])
  const refreshIssue = (number: number) =>
    client.invalidateQueries({ queryKey: ['issue', workspace, project, number] })

  const create = useMutation({
    mutationFn: (issue: NewIssue) => request<Issue>(path, 'POST', issue),
    onSuccess: refreshLists,
  })
  const edit = useMutation({
    mutationFn: ({ number, ...changes }: IssueEdit & { number: number }) =>
      request<Issue>(`${path}${number}/`, 'PATCH', changes),
    onSuccess: (issue) => Promise.all([refreshLists(), refreshIssue(issue.number)]),
  })
  const remove = useMutation({
    mutationFn: (number: number) => request<void>(`${path}${number}/`, 'DELETE'),
    onSuccess: refreshLists,
  })
  const comment = useMutation({
    mutationFn: ({ number, body }: { number: number; body: string }) =>
      request<Comment>(`${path}${number}/comments/`, 'POST', { body }),
    onSuccess: (_, { number }) => Promise.all([refreshLists(), refreshIssue(number)]),
  })
  const move = useMutation({
    mutationFn: ({ issue, placement }: { issue: Issue; placement: Placement }) =>
      request<Issue>(`${path}${issue.number}/move/`, 'POST', {
        ...placement,
        version: issue.version,
      }),
    // Show the card in its new place at once and put it back if the server refuses.
    onMutate: async ({ issue, placement }) => {
      await client.cancelQueries({ queryKey: issuesKey })
      const before = client.getQueriesData<IssuePage>({ queryKey: issuesKey })
      client.setQueriesData<IssuePage>(
        { queryKey: issuesKey },
        (page) => page && { ...page, results: placeIssue(page.results, issue.number, placement) },
      )
      return { before }
    },
    onError: (_error, _variables, context) => {
      context?.before.forEach(([key, page]) => client.setQueryData(key, page))
    },
    onSettled: (_data, _error, { issue }) =>
      Promise.all([refreshLists(), refreshIssue(issue.number)]),
  })
  return { create, edit, remove, comment, move }
}

export function useWorkspaceMutations(workspace: string) {
  const client = useQueryClient()
  const path = workspacePath(workspace)
  const refresh = (...key: string[]) => client.invalidateQueries({ queryKey: key })
  return {
    createWorkspace: useMutation({
      mutationFn: (name: string) => request<Workspace>('/workspaces/', 'POST', { name }),
      onSuccess: () => refresh('workspaces'),
    }),
    createProject: useMutation({
      mutationFn: (project: { name: string; key: string }) =>
        request<Project>(`${path}/projects/`, 'POST', project),
      onSuccess: () => refresh('projects', workspace),
    }),
    addMember: useMutation({
      mutationFn: (member: { email: string; role: Role }) =>
        request<Member>(`${path}/members/`, 'POST', member),
      onSuccess: () => refresh('members', workspace),
    }),
    changeRole: useMutation({
      mutationFn: ({ id, role }: { id: number; role: Role }) =>
        request<Member>(`${path}/members/${id}/`, 'PATCH', { role }),
      onSuccess: () => Promise.all([refresh('members', workspace), refresh('workspaces')]),
    }),
    removeMember: useMutation({
      mutationFn: (id: number) => request<void>(`${path}/members/${id}/`, 'DELETE'),
      onSuccess: () =>
        Promise.all([
          refresh('members', workspace),
          refresh('workspaces'),
          refresh('issues', workspace),
        ]),
    }),
  }
}
