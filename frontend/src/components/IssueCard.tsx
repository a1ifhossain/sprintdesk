import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

import type { Issue } from '../api/hooks'
import { formatDay, localDate } from '../lib/dates'
import { Avatar } from './ui'

export function IssueCard(props: { issue: Issue; canDrag: boolean; onOpen: () => void }) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: props.issue.number,
    disabled: !props.canDrag,
  })
  // Dragging is a mouse and touch shortcut. From the keyboard, the same change is made
  // with the status field in the issue panel, so the card itself stays a plain button.
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? 'placeholder' : undefined}
    >
      <CardFace issue={props.issue} onOpen={props.onOpen} />
    </li>
  )
}

export function CardFace(props: { issue: Issue; lifted?: boolean; onOpen?: () => void }) {
  const { issue } = props
  const overdue = issue.due_date && issue.status !== 'done' && issue.due_date < localDate()
  return (
    <button className={`card ${props.lifted ? 'lifted' : ''}`} onClick={props.onOpen}>
      <span className="card-title">{issue.title}</span>
      <span className="card-meta">
        <span className="key">{issue.key}</span>
        <span className={`priority ${issue.priority}`}>{issue.priority}</span>
        {issue.due_date && (
          <span className={overdue ? 'overdue' : undefined}>
            {overdue ? 'Overdue ' : 'Due '}
            {formatDay(issue.due_date)}
          </span>
        )}
        {issue.comment_count > 0 && (
          <span>
            {issue.comment_count} {issue.comment_count === 1 ? 'comment' : 'comments'}
          </span>
        )}
        {issue.assignee && <Avatar name={issue.assignee.name} />}
      </span>
    </button>
  )
}
