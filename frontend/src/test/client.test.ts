import { ApiError, request, setSession, whenSignedOut } from '../api/client'

const user = { id: 1, email: 'ada@example.com', name: 'Ada' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** A server where only the token "new" works and /refresh/ hands it out. */
function serve({ refreshWorks }: { refreshWorks: boolean }) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      calls.push(path)
      if (path.endsWith('/refresh/')) {
        return refreshWorks ? json({ access: 'new', user }) : json({ detail: 'Expired' }, 401)
      }
      const token = (init.headers as Record<string, string>).Authorization
      return token === 'Bearer new' ? json({ path }) : json({ detail: 'Token expired' }, 401)
    }),
  )
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  setSession(null)
})

test('parallel requests with an expired token share one refresh', async () => {
  const calls = serve({ refreshWorks: true })
  setSession({ access: 'old', user })
  const results = await Promise.all([request('/a/'), request('/b/'), request('/c/')])
  expect(results).toEqual([{ path: '/api/a/' }, { path: '/api/b/' }, { path: '/api/c/' }])
  expect(calls.filter((path) => path.endsWith('/refresh/'))).toHaveLength(1)
})

test('a failed refresh signs the user out', async () => {
  serve({ refreshWorks: false })
  setSession({ access: 'old', user })
  const signedOut = vi.fn()
  whenSignedOut(signedOut)
  await expect(request('/a/')).rejects.toBeInstanceOf(ApiError)
  expect(signedOut).toHaveBeenCalledOnce()
})

test('field errors become one readable message', () => {
  const error = new ApiError(400, { email: ['Already used.'], password: ['Too short.', 'Too common.'] })
  expect(error.message).toBe('Already used. Too short. Too common.')
  expect(new ApiError(502, null).message).toContain('502')
})
