import type { Issue, Status } from '../api/hooks'
import { hasRole, placeIssue, placementFor } from '../lib/board'

const issue = (number: number, status: Status) => ({ number, status }) as Issue
const issues = [issue(1, 'todo'), issue(2, 'todo'), issue(3, 'todo'), issue(4, 'done')]

function dropped(active: number, over: { status: Status } | { number: number }) {
  const placement = placementFor(issues, active, over)
  if (!placement) return null
  return placeIssue(issues, active, placement)
    .filter((item) => item.status === placement.status)
    .map((item) => item.number)
}

test.each([
  ['down onto a card lands below it', 1, { number: 2 }, [2, 1, 3]],
  ['down onto the last card lands at the end', 1, { number: 3 }, [2, 3, 1]],
  ['up onto a card lands above it', 3, { number: 1 }, [3, 1, 2]],
  ['into another column lands above the target', 2, { number: 4 }, [2, 4]],
  ['onto an empty part of a column goes last', 1, { status: 'done' as const }, [4, 1]],
  ['into an empty column', 1, { status: 'backlog' as const }, [1]],
])('dragging %s', (_name, active, over, expected) => {
  expect(dropped(active, over)).toEqual(expected)
})

test('drops that change nothing are ignored', () => {
  expect(dropped(1, { number: 1 })).toBeNull()
  expect(dropped(3, { status: 'todo' })).toBeNull()
  expect(dropped(99, { status: 'todo' })).toBeNull()
})

test('role checks follow the hierarchy', () => {
  expect(hasRole('admin', 'member')).toBe(true)
  expect(hasRole('viewer', 'member')).toBe(false)
  expect(hasRole(undefined, 'viewer')).toBe(false)
})
