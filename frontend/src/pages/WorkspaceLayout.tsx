import { NavLink, Outlet, useNavigate, useOutletContext, useParams } from 'react-router'

import { useProjects, useWorkspaces, type Role } from '../api/hooks'
import { useAuth } from '../auth'

interface WorkspaceContext {
  workspace: string
  role: Role
}
export const useWorkspace = () => useOutletContext<WorkspaceContext>()

export function WorkspaceLayout() {
  const slug = useParams().workspace!
  const navigate = useNavigate()
  const { user, leave } = useAuth()
  const { data: workspaces, error } = useWorkspaces()
  const current = workspaces?.find((workspace) => workspace.slug === slug)
  const { data: projects } = useProjects(slug)

  if (error) return <main className="center">{error.message}</main>
  if (!workspaces) return <main className="center">Loading…</main>
  if (!current) {
    return (
      <main className="center">
        <h1>Workspace not found</h1>
        <p>It may have been removed, or you may not be a member.</p>
        <NavLink to="/">Go to your workspaces</NavLink>
      </main>
    )
  }
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Workspace">
        <p className="wordmark">SprintDesk</p>
        <select
          aria-label="Workspace"
          value={slug}
          onChange={(event) =>
            navigate(event.target.value === '+' ? '/new' : `/w/${event.target.value}`)
          }
        >
          {workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.slug}>
              {workspace.name}
            </option>
          ))}
          <option value="+">New workspace…</option>
        </select>
        <div className="nav-links">
          <NavLink to={`/w/${slug}`} end>
            Projects
          </NavLink>
          {projects?.map((project) => (
            <NavLink key={project.id} to={`/w/${slug}/p/${project.key}`} className="nested">
              <span>{project.name}</span>
              <span className="count">{project.open_issues}</span>
            </NavLink>
          ))}
          <NavLink to={`/w/${slug}/members`}>Members</NavLink>
        </div>
        <div className="account">
          <span>{user?.name}</span>
          <button className="link" onClick={() => void leave()}>
            Sign out
          </button>
        </div>
      </nav>
      <main className="content">
        <Outlet context={{ workspace: slug, role: current.role } satisfies WorkspaceContext} />
      </main>
    </div>
  )
}
