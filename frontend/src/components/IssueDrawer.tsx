import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError } from '../api/client'
import {
  useActivity,
  useComments,
  useIssue,
  useIssueMutations,
  type Activity,
  type Issue,
  type Role,
} from '../api/hooks'
import { useAuth } from '../auth'
import { hasRole } from '../lib/board'
import { formatMoment } from '../lib/dates'
import { IssueFields, readIssueForm } from './IssueFields'
import { ErrorNote, Field, Modal } from './ui'

interface Props {
  workspace: string
  project: string
  number: number
  role: Role
  onClose: () => void
}

export function IssueDrawer(props: Props) {
  const { data: issue, error, refetch } = useIssue(props.workspace, props.project, props.number)
  const label = `${props.project}-${props.number}`
  return (
    <Modal label={label} className="drawer" onClose={props.onClose}>
      <header className="drawer-header">
        <span className="key">{label}</span>
        <button onClick={props.onClose}>Close</button>
      </header>
      <ErrorNote error={error} />
      {!issue && !error && <p>Loading…</p>}
      {issue && (
        <>
          <IssueForm
            {...props}
            latest={issue}
            reload={async () => (await refetch({ throwOnError: true })).data!}
          />
          <Comments {...props} />
          <History {...props} />
        </>
      )}
    </Modal>
  )
}

type FormProps = Props & { latest: Issue; reload: () => Promise<Issue> }

export function IssueForm({ latest, reload, ...props }: FormProps) {
  const { user } = useAuth()
  const { edit, remove } = useIssueMutations(props.workspace, props.project)
  // The copy this form was filled from. Its version goes out with the save, so the server
  // can tell if someone else saved in the meantime.
  const [base, setBase] = useState(latest)
  const [dirty, setDirty] = useState(false)
  const discard = useMutation({
    mutationFn: reload,
    onSuccess: (fresh) => {
      setBase(fresh)
      setDirty(false)
      edit.reset()
    },
  })
  if (!dirty && latest.version > base.version) setBase(latest)

  const conflict = edit.error instanceof ApiError && edit.error.status === 409
  const canEdit = hasRole(props.role, 'member')
  const canDelete = hasRole(props.role, 'admin') || (canEdit && base.reporter?.id === user?.id)

  return (
    <form
      key={base.version}
      onChange={() => setDirty(true)}
      onSubmit={(event) => {
        event.preventDefault()
        edit.mutate(
          { number: base.number, version: base.version, ...readIssueForm(event.currentTarget) },
          {
            onSuccess: (saved) => {
              setBase(saved)
              setDirty(false)
            },
          },
        )
      }}
    >
      <fieldset disabled={!canEdit}>
        <IssueFields workspace={props.workspace} initial={base} />
      </fieldset>
      <p className="muted">
        Reported by {base.reporter?.name ?? 'a former user'} on {formatMoment(base.created_at)}
      </p>
      <ErrorNote error={discard.error ?? edit.error ?? remove.error} />
      {canEdit && (
        <div className="actions">
          {canDelete && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (confirm(`Delete ${base.key}? Its comments and history go too.`)) {
                  remove.mutate(base.number, { onSuccess: props.onClose })
                }
              }}
            >
              Delete
            </button>
          )}
          {conflict && (
            <button
              type="button"
              disabled={discard.isPending}
              onClick={() => discard.mutate()}
            >
              Discard my edits and load the latest
            </button>
          )}
          <button className="primary" disabled={!dirty || edit.isPending || conflict}>
            {edit.isPending ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      )}
    </form>
  )
}

function Comments(props: Props) {
  const { data: comments, error } = useComments(props.workspace, props.project, props.number)
  const { comment } = useIssueMutations(props.workspace, props.project)
  return (
    <section>
      <h3>Comments</h3>
      <ErrorNote error={error ?? comment.error} />
      {comments?.length === 0 && <p className="muted">No comments yet.</p>}
      <ul className="comments">
        {comments?.map((item) => (
          <li key={item.id}>
            <p className="byline">
              <strong>{item.author?.name ?? 'Former user'}</strong> {formatMoment(item.created_at)}
            </p>
            <p className="body">{item.body}</p>
          </li>
        ))}
      </ul>
      {hasRole(props.role, 'member') && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const form = event.currentTarget
            const body = String(new FormData(form).get('body'))
            comment.mutate({ number: props.number, body }, { onSuccess: () => form.reset() })
          }}
        >
          <Field label="Add a comment">
            <textarea name="body" rows={2} required maxLength={5000} />
          </Field>
          <div className="actions">
            <button disabled={comment.isPending}>Post comment</button>
          </div>
        </form>
      )}
    </section>
  )
}

function History(props: Props) {
  const { data: activity, error } = useActivity(props.workspace, props.project, props.number)
  return (
    <section>
      <h3>History</h3>
      <ErrorNote error={error} />
      <ul className="history">
        {activity?.map((entry) => (
          <li key={entry.id}>
            <strong>{entry.actor?.name ?? 'Former user'}</strong> {describeChanges(entry)}{' '}
            <time dateTime={entry.created_at}>{formatMoment(entry.created_at)}</time>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function describeChanges({ changes }: Pick<Activity, 'changes'>): string {
  const words = (value: unknown) =>
    value === null || value === undefined || value === '' ? 'none' : String(value).replaceAll('_', ' ')
  return Object.entries(changes)
    .map(([field, [from, to]]) => {
      if (field === 'created') return 'created this issue'
      if (field === 'description') return 'edited the description'
      return `changed ${words(field)} from ${words(from)} to ${words(to)}`
    })
    .join(', ')
}
