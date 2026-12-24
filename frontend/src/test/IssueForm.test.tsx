import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Issue } from '../api/hooks'
import { IssueForm } from '../components/IssueDrawer'

vi.mock('../auth', () => ({ useAuth: () => ({ user: { id: 1, name: 'Ada' } }) }))
afterEach(() => vi.unstubAllGlobals())

const base = {
  key: 'CORE-1',
  number: 1,
  title: 'Original',
  description: '',
  status: 'todo',
  priority: 'medium',
  version: 1,
  created_at: '2026-01-01T00:00:00Z',
} as Issue

test('a conflicting save keeps my text until I choose to load the latest', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, init: RequestInit) =>
      init.method === 'PATCH'
        ? new Response(JSON.stringify({ detail: 'Someone else changed this issue.' }), { status: 409 })
        : new Response('[]'),
    ),
  )
  const reload = async () => ({ ...base, title: 'Theirs', version: 2 })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IssueForm
        workspace="acme"
        project="CORE"
        number={1}
        role="member"
        onClose={() => {}}
        latest={base}
        reload={reload}
      />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Title'), ' and mine')
  await user.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this issue.')
  expect(screen.getByLabelText('Title')).toHaveValue('Original and mine')

  await user.click(screen.getByRole('button', { name: /load the latest/i }))
  expect(await screen.findByDisplayValue('Theirs')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
