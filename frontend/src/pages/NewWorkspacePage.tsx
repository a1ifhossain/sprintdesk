import { Link, useNavigate } from 'react-router'

import { useWorkspaceMutations, useWorkspaces } from '../api/hooks'
import { ErrorNote, Field } from '../components/ui'

export function NewWorkspacePage() {
  const navigate = useNavigate()
  const { data: workspaces } = useWorkspaces()
  const { createWorkspace } = useWorkspaceMutations('')
  return (
    <main className="center">
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault()
          const name = String(new FormData(event.currentTarget).get('name'))
          createWorkspace.mutate(name, {
            onSuccess: (workspace) => navigate(`/w/${workspace.slug}`),
          })
        }}
      >
        <h1>Create a workspace</h1>
        <p>A workspace holds one team’s projects and members. You will be its owner.</p>
        <Field label="Workspace name">
          <input name="name" required maxLength={80} autoFocus />
        </Field>
        <ErrorNote error={createWorkspace.error} />
        <button className="primary" disabled={createWorkspace.isPending}>
          Create workspace
        </button>
        {workspaces?.length ? <Link to="/">Back to {workspaces[0]?.name}</Link> : null}
      </form>
    </main>
  )
}
