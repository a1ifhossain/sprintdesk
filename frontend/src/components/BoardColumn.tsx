import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'

import type { Issue, Status } from '../api/hooks'
import { IssueCard } from './IssueCard'

export function BoardColumn(props: {
  status: Status
  label: string
  issues: Issue[]
  canDrag: boolean
  onOpen: (number: number) => void
  onAdd?: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: props.status })
  return (
    <section
      ref={setNodeRef}
      className={`column ${props.status} ${isOver ? 'over' : ''}`}
      aria-label={props.label}
    >
      <header>
        <h2>{props.label}</h2>
        <span className="count">{props.issues.length}</span>
        {props.onAdd && (
          <button aria-label={`New issue in ${props.label}`} onClick={props.onAdd}>
            +
          </button>
        )}
      </header>
      <SortableContext
        items={props.issues.map((issue) => issue.number)}
        strategy={verticalListSortingStrategy}
      >
        <ul>
          {props.issues.map((issue) => (
            <IssueCard
              key={issue.number}
              issue={issue}
              canDrag={props.canDrag}
              onOpen={() => props.onOpen(issue.number)}
            />
          ))}
        </ul>
      </SortableContext>
      {props.issues.length === 0 && <p className="empty">No issues</p>}
    </section>
  )
}
