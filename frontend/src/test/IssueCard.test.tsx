import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Issue } from '../api/hooks'
import { CardFace } from '../components/IssueCard'
import { describeChanges } from '../components/IssueDrawer'

const issue = {
  key: 'CORE-7',
  number: 7,
  title: 'Fix the login page',
  status: 'todo',
  priority: 'urgent',
  due_date: '2020-01-31',
  comment_count: 1,
  assignee: { id: 1, name: 'Ada Lovelace', email: 'ada@example.com' },
} as Issue

test('shows the facts needed to scan a board and opens on click', async () => {
  const open = vi.fn()
  render(<CardFace issue={issue} onOpen={open} />)
  expect(screen.getByText('Overdue Jan 31')).toBeInTheDocument()
  expect(screen.getByText('1 comment')).toBeInTheDocument()
  expect(screen.getByTitle('Ada Lovelace')).toHaveTextContent('AL')
  await userEvent.click(screen.getByRole('button', { name: /fix the login page/i }))
  expect(open).toHaveBeenCalledOnce()
})

test('finished work is never overdue', () => {
  render(<CardFace issue={{ ...issue, status: 'done' }} />)
  expect(screen.getByText('Due Jan 31')).toBeInTheDocument()
})

test('history reads as a sentence', () => {
  const changes = { status: ['todo', 'in_progress'], assignee: [null, 'Ada'], description: [null, null] }
  expect(describeChanges({ changes })).toBe(
    'changed status from todo to in progress, changed assignee from none to Ada, edited the description',
  )
})
