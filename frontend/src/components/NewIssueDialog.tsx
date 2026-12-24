import { useIssueMutations, type Status } from '../api/hooks'
import { IssueFields, readIssueForm } from './IssueFields'
import { ErrorNote, Modal } from './ui'

export function NewIssueDialog(props: {
  workspace: string
  project: string
  status: Status
  onClose: () => void
}) {
  const { create } = useIssueMutations(props.workspace, props.project)
  return (
    <Modal label="New issue" onClose={props.onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate(readIssueForm(event.currentTarget), { onSuccess: props.onClose })
        }}
      >
        <h2>New issue</h2>
        <IssueFields workspace={props.workspace} initial={{ status: props.status }} />
        <ErrorNote error={create.error} />
        <div className="actions">
          <button type="button" onClick={props.onClose}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending}>
            Create issue
          </button>
        </div>
      </form>
    </Modal>
  )
}
