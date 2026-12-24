import type { Issue, Priority, Role, Status } from '../api/hooks'

export const STATUSES: { value: Status; label: string }[] = [
  { value: 'backlog', label: 'Backlog' },
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
]

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
]

const ROLES: Role[] = ['viewer', 'member', 'admin', 'owner']
export const hasRole = (role: Role | undefined, minimum: Role) =>
  role !== undefined && ROLES.indexOf(role) >= ROLES.indexOf(minimum)

/** Where a card goes: directly above issue `before`, or last in the column when null. */
export interface Placement {
  status: Status
  before: number | null
}

/**
 * Turn "card `active` was dropped on `over`" into a placement. `over` is a column or
 * another card. Returns null when the drop changes nothing.
 */
export function placementFor(
  issues: Issue[],
  active: number,
  over: { status: Status } | { number: number },
): Placement | null {
  const moving = issues.find((issue) => issue.number === active)
  const target = 'number' in over ? issues.find((issue) => issue.number === over.number) : null
  const status = 'status' in over ? over.status : target?.status
  if (!moving || !status || target === moving) return null

  const column = issues.filter((issue) => issue.status === status)
  const others = column.filter((issue) => issue !== moving)
  let index = others.length
  if (target) {
    index = others.indexOf(target)
    // Dragging down within a column pushes the target up, so land below it.
    const from = column.indexOf(moving)
    if (from !== -1 && from < column.indexOf(target)) index += 1
  }
  const before = others[index]?.number ?? null
  const following = column[column.indexOf(moving) + 1]?.number ?? null
  if (moving.status === status && before === following) return null
  return { status, before }
}

export function placeIssue(issues: Issue[], number: number, { status, before }: Placement) {
  const moving = issues.find((issue) => issue.number === number)
  if (!moving) return issues
  const rest = issues.filter((issue) => issue !== moving)
  const at = before === null ? rest.length : rest.findIndex((issue) => issue.number === before)
  return rest.toSpliced(at === -1 ? rest.length : at, 0, { ...moving, status })
}
