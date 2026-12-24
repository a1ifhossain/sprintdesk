import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { useAuth } from '../auth'
import { ErrorNote, Field } from '../components/ui'

export function AuthPage() {
  const { enter } = useAuth()
  const [registering, setRegistering] = useState(false)
  const submit = useMutation({
    mutationFn: (form: object) => enter(registering ? '/auth/register/' : '/auth/login/', form),
  })
  return (
    <main className="auth">
      <section className="auth-intro">
        <p className="wordmark">SprintDesk</p>
        <h1>Know what the team is working on.</h1>
        <p>Plan issues on a shared board, keep the discussion next to the work, and see who changed what.</p>
      </section>
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault()
          submit.mutate(Object.fromEntries(new FormData(event.currentTarget)))
        }}
      >
        <h2>{registering ? 'Create your account' : 'Sign in'}</h2>
        {registering && (
          <Field label="Name">
            <input name="name" autoComplete="name" required maxLength={120} />
          </Field>
        )}
        <Field label="Email">
          <input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password">
          <input
            name="password"
            type="password"
            autoComplete={registering ? 'new-password' : 'current-password'}
            required
            minLength={registering ? 8 : undefined}
          />
        </Field>
        <ErrorNote error={submit.error} />
        <button className="primary" disabled={submit.isPending}>
          {registering ? 'Create account' : 'Sign in'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setRegistering(!registering)
            submit.reset()
          }}
        >
          {registering ? 'I already have an account' : 'Create an account'}
        </button>
      </form>
    </main>
  )
}
