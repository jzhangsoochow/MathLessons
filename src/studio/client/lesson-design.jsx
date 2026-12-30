import { useEffect, useRef, useState } from "react"
import { BadgeCheck, CircleAlert, Eye, FileText, PencilLine, Save, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button, Glass, Input } from "glisse"
import { Textarea } from "@/components/ui/textarea"
import { ErrorNotice, RichText } from "./common"
import { GlassList } from "./glass-list"

const outline = [
  ["objectives", "教学目标"], ["process", "教学过程"], ["textbook", "教材分析"],
  ["students", "学情分析"], ["focus", "教学重难点"], ["methods", "教法与资源"],
  ["board", "板书设计"], ["homework", "作业布置"], ["reflection", "教学反思"],
]

export const stageId = (id) => "lesson-stage-" + id
const sectionId = (id) => "lesson-" + id

function PlanSection({ name, children }) {
  const [id, label] = outline.find(([key]) => key === name)
  return (
    <Glass className="plan-section" variant="regular" role="region" id={sectionId(id)} aria-labelledby={sectionId(id) + "-title"}>
      <h2 id={sectionId(id) + "-title"}>{label}</h2>
      {children}
    </Glass>
  )
}

function RichList({ items = [], ordered }) {
  const List = ordered ? "ol" : "ul"
  if (!items.length) return null
  return <List className="rich-list">{items.map((item, i) => <li key={i}><RichText>{item}</RichText></li>)}</List>
}

function PlanningNotes({ plan }) {
  if (!plan || (!plan.outline && !plan.flow?.length && !plan.decisions?.length && !plan.suggestions?.length)) return null
  return (
    <details className="planning-notes">
      <summary>备课原意与讨论记录</summary>
      {plan.outline && <p>{plan.outline}</p>}
      {!plan.outline && plan.flow?.length > 0 && <RichList ordered items={plan.flow.map(row => row.stage)} />}
      {plan.decisions?.length > 0 && <><h3>已确定</h3><RichList items={plan.decisions} /></>}
      {plan.suggestions?.length > 0 && <><h3>待考虑</h3><RichList items={plan.suggestions} /></>}
    </details>
  )
}

function Process({ stages, onSlide }) {
  return (
    <div className="stage-list">
      {stages.map((stage, index) => (
        <article className="stage" id={stageId(stage.id)} tabIndex={-1} key={stage.id}>
          <div className="stage-row">
            <span className="stage-index" aria-label={"第 " + (index + 1) + " 个环节"}>
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="stage-title">
              <h3>{stage.stage}</h3>
              <span>{stage.minutes} 分钟</span>
            </div>
            <div className="page-links">
              {(stage.slides || []).map((page) => (
                <Button
                  key={page}
                  size="sm"
                  icon={<FileText aria-hidden="true" />}
                  className="slide-chip"
                  onClick={() => onSlide(page - 1)}
                  aria-label={"查看课件第 " + page + " 页"}
                >
                  P{page}
                </Button>
              ))}
            </div>
          </div>
          <dl className="stage-details">
            <div><dt>教师活动</dt><dd><RichText>{stage.teacher}</RichText></dd></div>
            <div><dt>学生活动</dt><dd><RichText>{stage.student}</RichText></dd></div>
            <div><dt>设计意图</dt><dd><RichText>{stage.intent}</RichText></dd></div>
          </dl>
        </article>
      ))}
    </div>
  )
}

function PlanPreview({ lesson, onSlide }) {
  const design = lesson.design
  return (
    <article className="plan-flow">
      <PlanSection name="objectives">
        <RichList items={design.objectives} ordered />
        {design.literacy?.length > 0 && (
          <ul className="literacy-list" aria-label="核心素养">
            {design.literacy.map((item, index) => <li key={index}><Badge variant="secondary">{item}</Badge></li>)}
          </ul>
        )}
      </PlanSection>
      <PlanSection name="process">
        <PlanningNotes plan={lesson.planning} />
        <Process stages={design.process || []} onSlide={onSlide} />
      </PlanSection>
      <PlanSection name="textbook"><RichText as="p">{design.textbook}</RichText></PlanSection>
      <PlanSection name="students"><RichText as="p">{design.students}</RichText></PlanSection>
      <PlanSection name="focus">
        <h3>教学重点</h3>
        <RichList items={design.keyPoints} />
        <h3>教学难点</h3>
        <RichList items={design.difficulties} />
      </PlanSection>
      <PlanSection name="methods">
        <h3>教法与学法</h3>
        <RichText as="p">{design.methods}</RichText>
        <h3>教学资源</h3>
        <RichText as="p">{design.resources}</RichText>
      </PlanSection>
      <PlanSection name="board"><RichList items={design.board} /></PlanSection>
      <PlanSection name="homework"><RichList items={design.homework} /></PlanSection>
      <PlanSection name="reflection"><RichText as="p">{design.reflection}</RichText></PlanSection>
    </article>
  )
}

const editorFields = [
  ["objectives", "教学目标", true], ["textbook", "教材分析"], ["students", "学情分析"],
  ["keyPoints", "教学重点", true], ["difficulties", "教学难点", true],
  ["methods", "教法与学法"], ["resources", "教学资源"],
  ["board", "板书设计", true], ["homework", "作业布置", true], ["reflection", "教学反思"],
]

function PlanEditor({ design, onChange, disabled }) {
  function field([name, label, isList]) {
    return (
      <label className="field" id={sectionId(name)} key={name}>
        <span>{label}{isList && <small>每行一条</small>}</span>
        <Textarea
          defaultValue={isList ? (design[name] || []).join("\n") : design[name] || ""}
          onChange={(event) => {
            const value = event.target.value
            onChange({ ...design, [name]: isList ? value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean) : value })
          }}
        />
      </label>
    )
  }

  function updateStage(id, name, value) {
    const process = design.process.map((stage) => stage.id === id ? { ...stage, [name]: value } : stage)
    onChange({ ...design, process })
  }

  return (
    <fieldset className="plan-editor" disabled={disabled}>
      <Glass className="plan-editor-material" variant="regular" aria-hidden="true" />
      <p className="editor-hint">编辑内容自动保存为草稿。使用 <code>$…$</code> 输入行内数学公式。</p>
      {field(editorFields[0])}
      <section aria-labelledby="process-editor-title" id={sectionId("process")}>
        <h2 id="process-editor-title">教学过程</h2>
        {(design.process || []).map((stage) => (
          <fieldset className="stage-editor" id={stageId(stage.id)} tabIndex={-1} key={stage.id}>
            <legend>{stage.stage}</legend>
            <div className="stage-editor-row">
              <label className="field"><span>环节名称</span>
                <Input defaultValue={stage.stage} onValueChange={(value) => updateStage(stage.id, "stage", value)} />
              </label>
              <label className="field"><span>时长（分钟）</span>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={String(stage.minutes)}
                  onValueChange={(value) => updateStage(stage.id, "minutes", Number(value) || 0)}
                />
              </label>
            </div>
            {[["teacher", "教师活动"], ["student", "学生活动"], ["intent", "设计意图"]].map(([name, label]) => (
              <label className="field" key={name}><span>{label}</span>
                <Textarea
                  defaultValue={stage[name] || ""}
                  onChange={(event) => updateStage(stage.id, name, event.target.value)}
                />
              </label>
            ))}
          </fieldset>
        ))}
      </section>
      {editorFields.slice(1).map(field)}
    </fieldset>
  )
}

function PlanStatus({ entry, draftStatus, onRetry, onDownload }) {
  if (draftStatus === "error") return <ErrorNotice onRetry={onRetry}>草稿保存失败 <Button size="sm" onClick={onDownload}>下载本地草稿</Button></ErrorNotice>
  if (draftStatus === "saving") return <span className="plan-status" role="status">正在保存草稿…</span>
  if (draftStatus === "saved") return <span className="plan-status" role="status"><BadgeCheck />草稿已保存</span>

  const errors = entry.validation?.errors || []
  const warnings = entry.validation?.warnings || []
  if (errors.length || warnings.length) {
    const message = (errors[0] || warnings[0]).message
    return (
      <div className="plan-status validation-warning" role="status">
        <CircleAlert />
        <span>{errors.length ? "有 " + errors.length + " 处校验错误" : "有 " + warnings.length + " 条校验提示"} · {message}</span>
      </div>
    )
  }
  return entry.validation?.ok ? <span className="plan-status"><BadgeCheck />已通过校验</span> : null
}

function useActiveSection(enabled, topicKey) {
  const [activeId, setActiveId] = useState(outline[0][0])
  const anchorScroll = useRef(null)

  useEffect(() => {
    anchorScroll.current = null
    if (!enabled) return
    const elements = outline.map(([id]) => [id, document.getElementById(sectionId(id))])
      .filter(([, node]) => node)
    if (!elements.length) return
    let frame = 0

    function update() {
      frame = 0
      if (anchorScroll.current !== null && Math.abs(window.scrollY - anchorScroll.current) < 2) return
      anchorScroll.current = null
      const limit = document.documentElement.scrollHeight - window.innerHeight
      const inset = Number.parseFloat(getComputedStyle(elements[0][1]).scrollMarginTop) || 0
      const active = limit > 0 && window.scrollY >= limit - 2
        ? elements.at(-1)
        : elements.findLast(([, node]) => node.getBoundingClientRect().top <= inset + 3) || elements[0]
      setActiveId(active[0])
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }

    update()
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
    }
  }, [enabled, topicKey])

  function select(event, id) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const target = document.getElementById(sectionId(id))
    if (!target) return
    const inset = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0
    const limit = document.documentElement.scrollHeight - window.innerHeight
    anchorScroll.current = Math.max(0, Math.min(limit, window.scrollY + target.getBoundingClientRect().top - inset))
    setActiveId(id)
  }

  return [activeId, select]
}

export function LessonDesign({ studio, onSlide, onAction }) {
  const { entry, editing, busy, draftStatus, toggleEditing, updateDesign } = studio
  const [activeSection, selectSection] = useActiveSection(!editing, entry.topicId + ":" + entry.version)

  return (
    <div className="design-layout">
      {!editing && (
        <nav className="outline-card directory-card" aria-label="教案目录">
          <Glass className="directory-surface" variant="regular" aria-hidden="true" />
          <h2>教案目录</h2>
          <GlassList active={activeSection} reveal>
            {outline.map(([id, label]) => (
              <li key={id}>
                <a
                  href={"#" + sectionId(id)}
                  aria-current={activeSection === id ? "location" : undefined}
                  data-glass-option={activeSection === id ? "selected" : ""}
                  onClick={(event) => selectSection(event, id)}
                >
                  {label}
                </a>
              </li>
            ))}
          </GlassList>
        </nav>
      )}
      <div className="plan-column">
        <Glass className="plan-toolbar" variant="regular">
          <PlanStatus entry={entry} draftStatus={draftStatus} onRetry={studio.retryDraft} onDownload={studio.downloadDraft} />
          {!entry.historical && (
            <div className="toolbar-actions">
              {entry.isDraft && (
                <Button size="sm" icon={<Trash2 aria-hidden="true" />} disabled={busy} onClick={() => onAction({
                  title: "放弃草稿", description: "放弃本课题的草稿后，将显示最近保存的版本。",
                  label: "放弃草稿", destructive: true, run: studio.discardDraft,
                })}>
                  放弃草稿
                </Button>
              )}
              <Button
                size="sm"
                className="glass-workspace-action"
                aria-pressed={editing}
                icon={editing ? <Eye aria-hidden="true" /> : <PencilLine aria-hidden="true" />}
                disabled={busy}
                onClick={() => toggleEditing(!editing)}
              >
                {editing ? "预览教案" : "编辑教案"}
              </Button>
              {(editing || entry.isDraft) && (
                <Button size="sm" variant="filled" icon={<Save aria-hidden="true" />} disabled={busy} onClick={() => onAction({
                  title: "保存为新版本", description: "保存后仍可在历史记录中查看和恢复之前的版本。",
                  label: "保存版本", note: "手动编辑教案", run: studio.commitDraft,
                })}>
                  保存版本
                </Button>
              )}
            </div>
          )}
        </Glass>

        {editing
          ? <PlanEditor design={entry.lesson.design} disabled={busy} onChange={updateDesign} />
          : <PlanPreview lesson={entry.lesson} onSlide={onSlide} />}
      </div>
    </div>
  )
}
