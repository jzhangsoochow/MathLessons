import { useEffect, useId, useRef, useState } from "react"
import { CircleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogClose, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"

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
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>重试</Button>}
    </div>
  )
}

export function ActionDialog({ action, onClose }) {
  const [note, setNote] = useState(action.note ?? "")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const fieldId = useId()

  async function submit(event) {
    event.preventDefault()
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

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose() }}>
      <DialogContent className="studio-dialog" showCloseButton={!pending}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{action.title}</DialogTitle>
            <DialogDescription>{action.description}</DialogDescription>
          </DialogHeader>
          {action.note !== undefined && (
            <div className="dialog-field">
              <label htmlFor={fieldId}>版本说明（可选）</label>
              <Input id={fieldId} maxLength={240} value={note}
                onChange={(event) => setNote(event.target.value)} disabled={pending} />
            </div>
          )}
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <DialogFooter className="studio-dialog-footer">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>取消</Button>
            </DialogClose>
            <Button type="submit" disabled={pending} variant={action.destructive ? "destructive" : "default"}>
              {pending ? "处理中…" : action.label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("zh-CN", { hour12: false })
}
