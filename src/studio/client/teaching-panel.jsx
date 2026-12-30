import { useEffect, useState } from "react"
import { Button, Checkbox, Glass, Select } from "glisse"
import { Plus, RotateCw, X } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { cueLabels, storyboard } from "../../core/teaching.mjs"
import { activities } from "../../core/activities.mjs"
import { validateLesson } from "../../core/validator.mjs"
import { RichText } from "./common"

const profiles = [
  { value:"daily", label:"日常授课" }, { value:"showcase", label:"公开课" }, { value:"practice", label:"习题讲评" },
]

export function TeachingFields({ lesson, slide, onPatch, onProfile, onBind, onInsert, onRemove }) {
  const [choice, choose] = useState(activities[0].key)
  const bindings = lesson.design.process.filter(st=>st.slideIds.includes(slide.id)).map(st=>st.id)
  const stages = lesson.design.process.filter(st=>bindings.includes(st.id))
  const toggle = (id, enabled) => onBind(enabled ? [...bindings,id] : bindings.filter(item=>item!==id))
  return (
    <>
      <label className="field"><span>整课默认版式</span>
        <Select items={profiles} value={lesson.profile || "daily"} onValueChange={onProfile} />
      </label>
      <label className="teaching-check">
        <Checkbox checked={!!slide.optional} onCheckedChange={optional=>onPatch({optional})} />
        机动页，正常翻页时跳过
      </label>
      {["summary","concept"].includes(slide.type) &&
        <label className="teaching-check">
          <Checkbox checked={!!slide.progressive} onCheckedChange={progressive=>onPatch({progressive})} />
          按要点逐步展示
        </label>}
      <details className="teaching-details">
        <summary>关联教学环节 · {bindings.length}</summary>
        {lesson.design.process.map(st=><label key={st.id} className="teaching-check">
          <Checkbox checked={bindings.includes(st.id)} onCheckedChange={v=>toggle(st.id,v)} />
          {st.stage}（{st.minutes} 分钟）
        </label>)}
      </details>
      <div className="tuner-divider" />
      <p className="tuner-footnote">以下提示只在教师视图和备课材料中使用。留空的教师活动与学生任务沿用教案安排。</p>
      {Object.entries(cueLabels).map(([key,label])=>(
        <label key={key} className="field">
          <span>{label}</span>
          <Textarea value={slide.cue?.[key] || ""}
            placeholder={["teacher","student"].includes(key) ? stages.map(st=>st[key]).join(" ") : ""}
            onChange={event=>onPatch({ cue:{...slide.cue,[key]:event.target.value} })} />
        </label>
      ))}
      <div className="tuner-divider" />
      <label className="field">
        <span>在本页后插入互动活动</span>
        <Select items={activities.map(({key,title})=>({value:key,label:title}))} value={choice} onValueChange={choose} />
      </label>
      <Button size="sm" icon={<Plus />} onClick={()=>onInsert(choice)}>插入机动页</Button>
      {slide.activity && <Button size="sm" onClick={onRemove}>移除此活动页</Button>}
    </>
  )
}

function issueLocation(item, lesson) {
  const match = item.path?.match(/^slides\[(\d+)\]/)
  const stage = item.path?.match(/^design\.process\[(\d+)\]/)
  return item.page || (match ? Number(match[1])+1 : stage ? lesson.design.process[stage[1]]?.slides[0] : null)
}

export function Rehearsal({ lesson, player, page, onPage, onClose }) {
  const [report, setReport] = useState(null)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let ignore = false
    setReport(null)
    async function check() {
      const {errors,warnings} = validateLesson(lesson)
      const {issues} = errors.length ? {issues:[]} : await player.current.checkProjection()
      if (!ignore) setReport({errors,warnings,issues,profile:player.current.profile})
    }
    check().catch(error=>{ if (!ignore) setReport({errors:[{message:error.message}],warnings:[],issues:[]}) })
    return () => { ignore = true }
  }, [lesson, player, attempt])
  const scene = storyboard(lesson)[page]
  return (
    <Glass className="slide-tuner rehearsal" variant="regular" role="complementary" aria-label="放映检查结果">
      <div className="tuner-head">
        <h2>放映检查</h2>
        <Button size="sm" aria-label="重新检查" disabled={!report} icon={<RotateCw />} onClick={()=>retry(attempt+1)} />
        <Button size="sm" aria-label="返回课件目录" icon={<X />} onClick={onClose} />
      </div>
      <div className="tuner-body">
        <p role="status">{!report ? "正在模拟放映和答案展开…" : report.errors.length
          ? "请先修正数据问题，再检查页面。"
          : `${profiles.find(p=>p.value===report.profile)?.label} · 已检查 ${lesson.slides.length} 页。${report.issues.length ? "有内容需要复核。" : "未发现内容溢出。"}`}</p>
        {report && [["数据问题",report.errors],["显示问题",report.issues],["备课建议",report.warnings]].map(([heading,items])=>
          items.length>0 && <section key={heading}>
            <h3>{heading} · {items.length}</h3>
            {items.map((item,i)=>{
              const number=issueLocation(item,lesson)
              return <div className="teaching-issue" key={i}>
                {number && <Button size="sm" onClick={()=>onPage(number-1)}>第 {number} 页</Button>}
                <span>{item.message}</span>{item.suggestion && <small>{item.suggestion}</small>}
              </div>
            })}
          </section>)}
        <div className="tuner-divider" />
        <h3>逐页备课</h3>
        <Select aria-label="查看分镜" value={String(page)} onValueChange={v=>onPage(Number(v))}
          items={lesson.slides.map((s,i)=>({value:String(i),label:`${i+1}. ${s.optional?"机动 · ":""}${s.title}`}))} />
        {scene && Object.entries(cueLabels).map(([key,label])=>scene[key] &&
          <section key={key}><h4>{label}</h4><RichText as="p">{scene[key]}</RichText></section>)}
      </div>
    </Glass>
  )
}
