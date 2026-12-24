import { Navigate, Route, Routes } from 'react-router'

import { useWorkspaces } from './api/hooks'
import { useAuth } from './auth'
import { AuthPage } from './pages/AuthPage'
import { BoardPage } from './pages/BoardPage'
import { MembersPage } from './pages/MembersPage'
import { NewWorkspacePage } from './pages/NewWorkspacePage'
import { ProjectsPage } from './pages/ProjectsPage'
import { WorkspaceLayout } from './pages/WorkspaceLayout'

export function App() {
  const { user } = useAuth()
  if (!user) return <AuthPage />
  return (
    <Routes>
      <Route index element={<Home />} />
      <Route path="new" element={<NewWorkspacePage />} />
      <Route path="w/:workspace" element={<WorkspaceLayout />}>
        <Route index element={<ProjectsPage />} />
        <Route path="members" element={<MembersPage />} />
        <Route path="p/:project" element={<BoardPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function Home() {
  const { data, error } = useWorkspaces()
  if (error) return <main className="center">{error.message}</main>
  if (!data) return <main className="center">Loading…</main>
  return <Navigate to={data[0] ? `/w/${data[0].slug}` : '/new'} replace />
}
