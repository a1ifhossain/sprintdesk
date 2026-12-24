import { Link } from 'react-router'

import { useProjects, useWorkspaceMutations } from '../api/hooks'
import { ErrorNote, Field } from '../components/ui'
import { hasRole } from '../lib/board'
import { useWorkspace } from './WorkspaceLayout'

export function ProjectsPage() {
  const { workspace, role } = useWorkspace()
  const { data: projects, error } = useProjects(workspace)
  const { createProject } = useWorkspaceMutations(workspace)
  return (
    <div className="page">
      <h1>Projects</h1>
      <ErrorNote error={error} />
      <ul className="project-list">
        {projects?.map((project) => (
          <li key={project.id}>
            <Link to={`p/${project.key}`}>
              <strong>{project.name}</strong>
              <code>{project.key}</code>
              <span>
                {project.open_issues} open {project.open_issues === 1 ? 'issue' : 'issues'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {projects?.length === 0 && <p className="muted">No projects yet.</p>}
      {hasRole(role, 'admin') && (
        <form
          className="panel inline-form"
          onSubmit={(event) => {
            event.preventDefault()
            const form = event.currentTarget
            const data = new FormData(form)
            createProject.mutate(
              { name: String(data.get('name')), key: String(data.get('key')).toUpperCase() },
              { onSuccess: () => form.reset() },
            )
          }}
        >
          <h2>New project</h2>
          <Field label="Name">
            <input name="name" required maxLength={80} />
          </Field>
          <Field label="Key, used in issue numbers">
            <input
              name="key"
              className="key-input"
              required
              pattern="[A-Za-z][A-Za-z0-9]{1,5}"
              title="2 to 6 letters or digits, starting with a letter"
              placeholder="WEB"
            />
          </Field>
          <button className="primary" disabled={createProject.isPending}>
            Create project
          </button>
          <ErrorNote error={createProject.error} />
        </form>
      )}
    </div>
  )
}
