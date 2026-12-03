import { useEffect, useId, useRef, useState } from "react"
import { CircleAlert } from "lucide-react"
import { Button, Dialog, Input, Modal } from "glisse"

export function RichText({ children, as: Element = "span", className }) {
  const node = useRef(null)
  const rich = window.MathLessonRich
  const html = rich.richHTML(children || "")

  useEffect(() => {
    rich.hydrateMath(node.current)
  }, [html, rich])

  return <Element ref={node} className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

export function ErrorNotice({ children, onRetry }) {
  return (
    <div className="error-notice" role="alert">
      <CircleAlert size={18} aria-hidden="true" />
      <span>{children}</span>
      {onRetry && <Button size="sm" onClick={onRetry}>重试</Button>}
    </div>
  )
}

export function ActionDialog({ action, onClose }) {
  const [note, setNote] = useState(action.note ?? "")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const fieldId = useId()

  async function run() {
    if (pending) return
    setPending(true)
    setError("")
    try {
      await action.run(note.trim())
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setPending(false)
    }
  }

  function onOpenChange(open) {
    if (!open && !pending) onClose()
  }

  const actions = (
    <>
      <Button disabled={pending} onClick={onClose}>取消</Button>
      <Button
        variant={action.destructive ? "glass" : "filled"}
        destructive={action.destructive}
        loading={pending}
        onClick={run}
      >
        {pending ? "处理中…" : action.label}
      </Button>
    </>
  )

  if (action.note === undefined) {
    return (
      <Dialog open onOpenChange={onOpenChange} dismissible={!pending} className="studio-dialog"
        title={action.title} description={action.description} actions={actions}>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </Dialog>
    )
  }

  return (
    <Modal open onOpenChange={onOpenChange} dismissible={!pending} closeButton={false} className="studio-dialog"
      title={action.title} footer={actions}>
      <Modal.Body>
        <p className="action-description">{action.description}</p>
        <form onSubmit={(event) => { event.preventDefault(); run() }}>
          <div className="dialog-field">
            <label htmlFor={fieldId}>版本说明（可选）</label>
            <Input id={fieldId} maxLength={240} value={note} onValueChange={setNote} disabled={pending} />
          </div>
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <button type="submit" hidden disabled={pending} />
        </form>
      </Modal.Body>
    </Modal>
  )
}

export function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("zh-CN", { hour12: false })
}
