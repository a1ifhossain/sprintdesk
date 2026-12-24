import type { Issue, NewIssue, Priority, Status } from '../api/hooks'
import { useMembers } from '../api/hooks'
import { PRIORITIES, STATUSES } from '../lib/board'
import { Field } from './ui'

/** The inputs shared by the new-issue dialog and the issue panel. */
export function IssueFields(props: { workspace: string; initial: Partial<Issue> }) {
  const { data: members } = useMembers(props.workspace)
  const { initial } = props
  const assignee = initial.assignee
  const people = members?.map((member) => member.user) ?? (assignee ? [assignee] : [])
  return (
    <>
      <Field label="Title">
        <input name="title" required maxLength={200} defaultValue={initial.title} />
      </Field>
      <Field label="Description">
        <textarea name="description" rows={6} defaultValue={initial.description} />
      </Field>
      <div className="field-grid">
        <Field label="Status">
          <select name="status" defaultValue={initial.status}>
            {STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority">
          <select name="priority" defaultValue={initial.priority ?? 'medium'}>
            {PRIORITIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Assignee">
          {/* Remounts once members load, so the default can match an option. */}
          <select
            key={members ? 'ready' : 'loading'}
            name="assignee"
            defaultValue={assignee?.id ?? ''}
          >
            <option value="">Unassigned</option>
            {people.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due date">
          <input name="due_date" type="date" defaultValue={initial.due_date ?? ''} />
        </Field>
      </div>
    </>
  )
}

export function readIssueForm(form: HTMLFormElement): NewIssue {
  const data = new FormData(form)
  const text = (name: string) => String(data.get(name) ?? '')
  return {
    title: text('title'),
    description: text('description'),
    status: text('status') as Status,
    priority: text('priority') as Priority,
    assignee_id: Number(text('assignee')) || null,
    due_date: text('due_date') || null,
  }
}
