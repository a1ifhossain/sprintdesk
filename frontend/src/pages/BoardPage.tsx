import {
  closestCorners,
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useDeferredValue, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'

import { useIssueMutations, useIssues, useMembers, type Issue, type Status } from '../api/hooks'
import { BoardColumn } from '../components/BoardColumn'
import { CardFace } from '../components/IssueCard'
import { IssueDrawer } from '../components/IssueDrawer'
import { NewIssueDialog } from '../components/NewIssueDialog'
import { ErrorNote } from '../components/ui'
import { hasRole, placementFor, PRIORITIES, STATUSES } from '../lib/board'
import { useWorkspace } from './WorkspaceLayout'

// Prefer what is under the pointer; fall back to the nearest card between columns.
const collisions: CollisionDetection = (args) => {
  const under = pointerWithin(args)
  const cards = under.filter(({ id }) => typeof id === 'number')
  return cards.length ? cards : under.length ? under : closestCorners(args)
}

export function BoardPage() {
  const { workspace } = useWorkspace()
  const project = useParams().project!
  return <Board key={`${workspace}/${project}`} project={project} />
}

function Board({ project }: { project: string }) {
  const { workspace, role } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [assignee, setAssignee] = useState('')
  const [priority, setPriority] = useState('')
  const [creatingIn, setCreatingIn] = useState<Status | null>(null)
  const [dragging, setDragging] = useState<Issue | null>(null)

  const q = useDeferredValue(search.trim())
  const { data, error } = useIssues(workspace, project, { q, assignee, priority }, !!dragging)
  const { data: members } = useMembers(workspace)
  const { move } = useIssueMutations(workspace, project)
  const issues = data?.results ?? []
  const canEdit = hasRole(role, 'member')
  const openNumber = Number(params.get('issue')) || null

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )
  const drop = ({ over }: DragEndEvent) => {
    setDragging(null)
    if (!dragging || !over) return
    const target = typeof over.id === 'number' ? { number: over.id } : { status: over.id as Status }
    const placement = placementFor(issues, dragging.number, target)
    // Use the freshest copy: a refetch may have finished as the drag began.
    const issue = issues.find((item) => item.number === dragging.number)
    if (placement && issue) move.mutate({ issue, placement })
  }

  return (
    <div className="board-page">
      <header className="board-header">
        <h1>{project}</h1>
        <input
          type="search"
          aria-label="Search issues"
          placeholder="Search titles and descriptions"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="Filter by assignee"
          value={assignee}
          onChange={(event) => setAssignee(event.target.value)}
        >
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="none">Unassigned</option>
          {members?.map(({ user }) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priority}
          onChange={(event) => setPriority(event.target.value)}
        >
          <option value="">Any priority</option>
          {PRIORITIES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {canEdit && (
          <button className="primary" onClick={() => setCreatingIn('backlog')}>
            New issue
          </button>
        )}
      </header>
      <ErrorNote error={error ?? move.error} />
      {data && data.count > issues.length && (
        <p className="muted">
          Showing the first {issues.length} of {data.count} issues. Filter to narrow the board.
        </p>
      )}
      {!data && !error && <p className="muted">Loading issues…</p>}
      {data && (
        <DndContext
          sensors={sensors}
          collisionDetection={collisions}
          onDragStart={({ active }) =>
            setDragging(issues.find((issue) => issue.number === active.id) ?? null)
          }
          onDragCancel={() => setDragging(null)}
          onDragEnd={drop}
        >
          <div className="board">
            {STATUSES.map(({ value, label }) => (
              <BoardColumn
                key={value}
                status={value}
                label={label}
                issues={issues.filter((issue) => issue.status === value)}
                // Search results are ordered by relevance, so dropping there has no meaning.
                // While a move is saving, this page still holds the old version numbers.
                canDrag={canEdit && !q && !move.isPending}
                onOpen={(number) => setParams({ issue: String(number) })}
                onAdd={canEdit ? () => setCreatingIn(value) : undefined}
              />
            ))}
          </div>
          <DragOverlay dropAnimation={null}>{dragging && <CardFace issue={dragging} lifted />}</DragOverlay>
        </DndContext>
      )}
      {creatingIn && (
        <NewIssueDialog
          workspace={workspace}
          project={project}
          status={creatingIn}
          onClose={() => setCreatingIn(null)}
        />
      )}
      {openNumber && (
        <IssueDrawer
          key={openNumber}
          workspace={workspace}
          project={project}
          number={openNumber}
          role={role}
          onClose={() => setParams({})}
        />
      )}
    </div>
  )
}
