import { useMembers, useWorkspaceMutations, type Role } from '../api/hooks'
import { useAuth } from '../auth'
import { Avatar, ErrorNote, Field } from '../components/ui'
import { hasRole } from '../lib/board'
import { useWorkspace } from './WorkspaceLayout'

const ROLES: { value: Role; label: string }[] = [
  { value: 'viewer', label: 'Viewer: read only' },
  { value: 'member', label: 'Member: works on issues' },
  { value: 'admin', label: 'Admin: manages people and projects' },
  { value: 'owner', label: 'Owner: full control' },
]

export function MembersPage() {
  const { workspace, role } = useWorkspace()
  const { user } = useAuth()
  const { data: members, error } = useMembers(workspace)
  const { addMember, changeRole, removeMember } = useWorkspaceMutations(workspace)
  const canManage = hasRole(role, 'admin')
  const grantable = ROLES.filter((option) => hasRole(role, option.value))
  return (
    <div className="page">
      <h1>Members</h1>
      <ErrorNote error={error ?? changeRole.error ?? removeMember.error} />
      <ul className="member-list">
        {members?.map((member) => {
          const editable = canManage && hasRole(role, member.role ?? 'member')
          return (
            <li key={member.id}>
              <Avatar name={member.user.name} />
              <div>
                <strong>{member.user.name}</strong>
                <span className="muted">{member.user.email}</span>
              </div>
              {editable ? (
                <>
                  <select
                    aria-label={`Role for ${member.user.name}`}
                    value={member.role}
                    onChange={(event) =>
                      changeRole.mutate({ id: member.id, role: event.target.value as Role })
                    }
                  >
                    {grantable.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      const who = member.user.id === user?.id ? 'yourself' : member.user.name
                      if (confirm(`Remove ${who} from this workspace?`)) {
                        removeMember.mutate(member.id)
                      }
                    }}
                  >
                    Remove
                  </button>
                </>
              ) : (
                <span className="muted">{member.role}</span>
              )}
            </li>
          )
        })}
      </ul>
      {canManage && (
        <form
          className="panel inline-form"
          onSubmit={(event) => {
            event.preventDefault()
            const form = event.currentTarget
            const data = new FormData(form)
            addMember.mutate(
              { email: String(data.get('email')), role: data.get('role') as Role },
              { onSuccess: () => form.reset() },
            )
          }}
        >
          <h2>Add someone</h2>
          <Field label="Email they registered with">
            <input name="email" type="email" required />
          </Field>
          <Field label="Role">
            <select name="role" defaultValue="member">
              {grantable.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <button className="primary" disabled={addMember.isPending}>
            Add member
          </button>
          <ErrorNote error={addMember.error} />
        </form>
      )}
    </div>
  )
}
