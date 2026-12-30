import { useState } from "react"
import { ArrowDown, ArrowUp, RotateCcw, SlidersHorizontal, Type } from "lucide-react"
import { Button, Checkbox, Glass, Input, Select, Slider } from "glisse"
import { TeachingFields } from "./teaching-panel"
import { GlassSegments } from "./glass-list"
import { Textarea } from "@/components/ui/textarea"

const DENSITY_OPTIONS = [
  { value: "compact", label: "紧凑" },
  { value: "normal", label: "标准" },
  { value: "airy", label: "舒展" },
]

const DEFAULT_SPLIT = {
  title: 54,
  concept: 48,
  graph: 59,
  steps: 44,
  summary: 57,
}

const linesToArray = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

// Preserve the meaning of checked answers when the teacher inserts, removes
// or reorders options. A deleted correct answer must be explicitly replaced.
function revisedOptions(item, text) {
  const options = linesToArray(text)
  const old = item.options || []
  const indices = options.map(name=>old.indexOf(name))
  const remaining = old.map((_,i)=>i).filter(i=>!indices.includes(i))
  const unmatched = indices.filter(i=>i === -1).length
  if (remaining.length === unmatched) {
    indices.forEach((i,j)=>{ if (i === -1) indices[j] = remaining.shift() })
  }
  const chosen = item.kind === "multi" ? item.answer || [] : [item.answer]
  const answers = indices.flatMap((n,i)=>n >= 0 && chosen.includes(n) ? [i] : [])
  return {
    ...item, options, answer:item.kind === "multi" ? answers : answers[0] ?? null,
    ...(item.feedback ? {feedback:indices.map(i=>item.feedback[i] || "")} : {}),
  }
}

function SliderField({ label, value, min, max, step, unit = "%", display, onChange }) {
  return (
    <label className="tuner-slider-field">
      <span className="tuner-slider-head">
        <span>{label}</span>
        <output className="tuner-val">{display ?? `${value}${unit}`}</output>
      </span>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onValueChange={onChange}
      />
    </label>
  )
}

function SlideContentFields({ slide, onPatch }) {
  const type = slide.type

  if (type === "title") {
    return (
      <>
        <label className="field">
          <span>副标题</span>
          <Input value={slide.subtitle || ""} onValueChange={(value) => onPatch({ subtitle: value })} />
        </label>
        <label className="field">
          <span>核心素养<small>每行一项</small></span>
          <Textarea
            defaultValue={(slide.literacy || []).join("\n")}
            onChange={(e) => onPatch({ literacy: linesToArray(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>学习目标<small>每行一条</small></span>
          <Textarea
            defaultValue={(slide.objectives || []).join("\n")}
            onChange={(e) => onPatch({ objectives: linesToArray(e.target.value) })}
          />
        </label>
      </>
    )
  }

  if (type === "concept") {
    return (
      <>
        <label className="field">
          <span>问题情境</span>
          <Textarea value={slide.lead || ""} onChange={(e) => onPatch({ lead: e.target.value })} />
        </label>
        <label className="field">
          <span>核心要点<small>每行一条</small></span>
          <Textarea
            defaultValue={(slide.points || []).join("\n")}
            onChange={(e) => onPatch({ points: linesToArray(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>核心定义标题</span>
          <Input
            value={slide.definition?.label || ""}
            onValueChange={(value) => onPatch({ definition: { ...(slide.definition || {}), label: value } })}
          />
        </label>
        <label className="field">
          <span>核心定义正文</span>
          <Textarea
            value={slide.definition?.text || ""}
            onChange={(e) => onPatch({ definition: { ...(slide.definition || {}), text: e.target.value } })}
          />
        </label>
        <label className="field">
          <span>核心公式<small>纯 LaTeX，无需 $</small></span>
          <Input value={slide.formula || ""} onValueChange={(value) => onPatch({ formula: value })} />
        </label>
        {slide.think && (
          <>
            <label className="field">
              <span>辨析思考问题</span>
              <Textarea
                value={slide.think.q || ""}
                onChange={(e) => onPatch({ think: { ...slide.think, q: e.target.value } })}
              />
            </label>
            <label className="field">
              <span>参考解析</span>
              <Textarea
                value={slide.think.a || ""}
                onChange={(e) => onPatch({ think: { ...slide.think, a: e.target.value } })}
              />
            </label>
          </>
        )}
      </>
    )
  }

  if (type === "graph" || type === "lab") {
    const graph = slide.graph || {}
    const view = graph.view || { xmin: -6, xmax: 6, ymin: -4, ymax: 4 }
    const updateView = (key, raw) => {
      const num = Number(raw)
      if (!Number.isFinite(num)) return
      onPatch({ graph: { ...graph, view: { ...view, [key]: num } } })
    }
    return (
      <>
        <label className="field">
          <span>探究任务</span>
          <Textarea value={slide.task || ""} onChange={(e) => onPatch({ task: e.target.value })} />
        </label>
        {type === "lab" ? (
          slide.lab.kind === "section"
            ? <SliderField label="截面初始位置" value={slide.lab.level ?? 1.5} min={0.05} max={2.95} step={0.05} unit="" onChange={level=>onPatch({lab:{...slide.lab,level}})} />
            : <SliderField label="初始命中概率" value={Math.round((slide.lab.p ?? .5)*100)} min={0} max={100} step={1} onChange={v=>onPatch({lab:{...slide.lab,p:v/100}})} />
        ) : <>
        {!graph.sine && <label className="field">
          <span>动态公式模板<small>用 {"{参数名}"} 占位</small></span>
          <Input
            value={graph.display || ""}
            onValueChange={(value) => onPatch({ graph: { ...graph, display: value } })}
          />
        </label>}
        <div className="tuner-view-grid">
          <label className="field"><span>x 最小</span><Input type="number" step="0.5" value={String(view.xmin ?? -6)} onValueChange={(value) => updateView("xmin", value)} /></label>
          <label className="field"><span>x 最大</span><Input type="number" step="0.5" value={String(view.xmax ?? 6)} onValueChange={(value) => updateView("xmax", value)} /></label>
          <label className="field"><span>y 最小</span><Input type="number" step="0.5" value={String(view.ymin ?? -4)} onValueChange={(value) => updateView("ymin", value)} /></label>
          <label className="field"><span>y 最大</span><Input type="number" step="0.5" value={String(view.ymax ?? 4)} onValueChange={(value) => updateView("ymax", value)} /></label>
        </div>
        {graph.presets?.length > 0 && <details className="teaching-details">
          <summary>实验情形 · {graph.presets.length}</summary>
          {graph.presets.map((preset,i)=><label className="field" key={i}><span>情形 {i+1}</span>
            <Input value={preset.label} onValueChange={label=>onPatch({graph:{...graph,presets:graph.presets.map((r,j)=>i===j?{...r,label}:r)}})} />
          </label>)}
        </details>}
        </>}
        {(slide.observe || []).map((obs, idx) => (
          <div className="tuner-subcard" key={idx}>
            <span className="tuner-subcard-title">观察引导 {idx + 1}</span>
            <label className="field">
              <span>问题</span>
              <Input
                value={obs.q || ""}
                onValueChange={(value) => {
                  const next = (slide.observe || []).map((item, i) => i === idx ? { ...item, q: value } : item)
                  onPatch({ observe: next })
                }}
              />
            </label>
            <label className="field">
              <span>结论</span>
              <Textarea
                value={obs.a || ""}
                onChange={(e) => {
                  const next = (slide.observe || []).map((item, i) => i === idx ? { ...item, a: e.target.value } : item)
                  onPatch({ observe: next })
                }}
              />
            </label>
          </div>
        ))}
      </>
    )
  }

  if (type === "steps") {
    return (
      <>
        <label className="field">
          <span>典型例题</span>
          <Textarea value={slide.problem || ""} onChange={(e) => onPatch({ problem: e.target.value })} />
        </label>
        <SliderField label="初始展示步数" value={slide.startAt || 0} min={0} max={slide.steps.length} step={1} unit=" 步" onChange={startAt=>onPatch({startAt})} />
        {(slide.steps || []).map((st, idx) => (
          <div className="tuner-subcard" key={idx}>
            <span className="tuner-subcard-title">步骤 {idx + 1}</span>
            <div className="tuner-two-col">
              <label className="field">
                <span>标签</span>
                <Input
                  value={st.tag || ""}
                  onValueChange={(value) => {
                    const next = (slide.steps || []).map((item, i) => i === idx ? { ...item, tag: value } : item)
                    onPatch({ steps: next })
                  }}
                />
              </label>
              <label className="field">
                <span>小标题</span>
                <Input
                  value={st.title || ""}
                  onValueChange={(value) => {
                    const next = (slide.steps || []).map((item, i) => i === idx ? { ...item, title: value } : item)
                    onPatch({ steps: next })
                  }}
                />
              </label>
            </div>
            <label className="field">
              <span>推导内容</span>
              <Textarea
                value={st.body || ""}
                onChange={(e) => {
                  const next = (slide.steps || []).map((item, i) => i === idx ? { ...item, body: e.target.value } : item)
                  onPatch({ steps: next })
                }}
              />
            </label>
            <StepPrompts step={st} update={patch=>onPatch({steps:slide.steps.map((item,i)=>i===idx?{...item,...patch}:item)})}/>
          </div>
        ))}
      </>
    )
  }

  if (type === "table") {
    return (
      <>
        <label className="field">
          <span>表头<small>用 | 分隔各列</small></span>
          <Input
            defaultValue={(slide.headers || []).join(" | ")}
            onValueChange={(value) => onPatch({ headers: value.split("|").map((c) => c.trim()) })}
          />
        </label>
        {(slide.rows || []).map((row, ri) => (
          <label className="field" key={ri}>
            <span>第 {ri + 1} 行<small>用 | 分隔各列</small></span>
            <Textarea
              defaultValue={(Array.isArray(row) ? row : []).join(" | ")}
              onChange={(e) => {
                const nextRows = (slide.rows || []).map((r, i) =>
                  i === ri ? e.target.value.split("|").map((c) => c.trim()) : r
                )
                onPatch({ rows: nextRows })
              }}
            />
          </label>
        ))}
      </>
    )
  }

  if (type === "quiz") {
    return (
      <>
        <label className="field">
          <span>练习模式</span>
          <Select items={[{value:"default",label:"跟随放映版式"},{value:"prompt",label:"课堂提问"},{value:"quick",label:"快速检测"},{value:"review",label:"深度讲评"}]} value={slide.mode || "default"} onValueChange={mode=>onPatch({mode:mode === "default" ? undefined : mode})} />
        </label>
        {(slide.questions || []).map((q, qi) => (
          <div className="tuner-subcard" key={q.id || qi}>
            <span className="tuner-subcard-title">第 {qi + 1} 题</span>
            <label className="field">
              <span>题干</span>
              <Textarea
                value={q.stem || ""}
                onChange={(e) => {
                  const next = (slide.questions || []).map((item, i) => i === qi ? { ...item, stem: e.target.value } : item)
                  onPatch({ questions: next })
                }}
              />
            </label>
            {q.kind !== "judge" && (
              <label className="field">
                <span>选项<small>每行一项</small></span>
                <Textarea
                  defaultValue={(q.options || []).join("\n")}
                  onChange={(e) => {
                    const next = (slide.questions || []).map((item, i) =>
                      i === qi ? revisedOptions(item,e.target.value) : item
                    )
                    onPatch({ questions: next })
                  }}
                />
              </label>
            )}
            <QuestionFields q={q} update={patch=>onPatch({questions:slide.questions.map((item,i)=>i===qi?{...item,...patch}:item)})} />
            <label className="field">
              <span>解析</span>
              <Textarea
                value={q.explain || ""}
                onChange={(e) => {
                  const next = (slide.questions || []).map((item, i) => i === qi ? { ...item, explain: e.target.value } : item)
                  onPatch({ questions: next })
                }}
              />
            </label>
          </div>
        ))}
      </>
    )
  }

  if (type === "summary") {
    return (
      <>
        <label className="field">
          <span>中心主题</span>
          <Input value={slide.center || ""} onValueChange={(value) => onPatch({ center: value })} />
        </label>
        <label className="teaching-check">
          <Checkbox checked={!!slide.exit} onCheckedChange={checked=>onPatch({exit:checked?{q:"",a:"",seconds:60}:undefined})} />
          布置作业前展示离堂题
        </label>
        {slide.exit && <>
          <label className="field"><span>离堂题</span><Textarea value={slide.exit.q} onChange={e=>onPatch({exit:{...slide.exit,q:e.target.value}})} /></label>
          <label className="field"><span>参考答案</span><Textarea value={slide.exit.a} onChange={e=>onPatch({exit:{...slide.exit,a:e.target.value}})} /></label>
          <SliderField label="独立思考时间" min={15} max={300} step={15} value={slide.exit.seconds || 60} unit=" 秒" onChange={seconds=>onPatch({exit:{...slide.exit,seconds}})} />
        </>}
        {(slide.branches || []).map((b, bi) => (
          <div className="tuner-subcard" key={bi}>
            <span className="tuner-subcard-title">知识分支 {bi + 1}</span>
            <label className="field">
              <span>分支标题</span>
              <Input
                value={b.title || ""}
                onValueChange={(value) => {
                  const next = (slide.branches || []).map((item, i) => i === bi ? { ...item, title: value } : item)
                  onPatch({ branches: next })
                }}
              />
            </label>
            <label className="field">
              <span>要点<small>每行一条</small></span>
              <Textarea
                defaultValue={(b.items || []).join("\n")}
                onChange={(e) => {
                  const next = (slide.branches || []).map((item, i) =>
                    i === bi ? { ...item, items: linesToArray(e.target.value) } : item
                  )
                  onPatch({ branches: next })
                }}
              />
            </label>
          </div>
        ))}
        {(slide.homework || []).map((h, hi) => {
          const item = typeof h === "string" ? { level: "作业", content: h } : h
          return (
            <div className="tuner-subcard" key={hi}>
              <span className="tuner-subcard-title">分层作业 {hi + 1}</span>
              <label className="field">
                <span>层级</span>
                <Input
                  value={item.level || ""}
                  onValueChange={(value) => {
                    const next = (slide.homework || []).map((hw, i) =>
                      i === hi ? { ...item, level: value } : hw
                    )
                    onPatch({ homework: next })
                  }}
                />
              </label>
              <label className="field">
                <span>内容</span>
                <Textarea
                  value={item.content || ""}
                  onChange={(e) => {
                    const next = (slide.homework || []).map((hw, i) =>
                      i === hi ? { ...item, content: e.target.value } : hw
                    )
                    onPatch({ homework: next })
                  }}
                />
              </label>
            </div>
          )
        })}
      </>
    )
  }

  return null
}

function StepPrompts({step,update}) {
  return <>
    <label className="field"><span>展示前追问</span><Textarea value={step.prompt || ""} onChange={e=>update({prompt:e.target.value})} /></label>
    <label className="teaching-check"><Checkbox checked={!!step.blank} onCheckedChange={blank=>update({blank, prompt:blank && !step.prompt ? "这一步应如何推导？" : step.prompt})} />预留填空</label>
    <label className="teaching-check"><Checkbox checked={!!step.pause} onCheckedChange={pause=>update({pause})} />回放在本步前暂停</label>
    <label className="field"><span>常见错误</span><Textarea value={step.mistake || ""} onChange={e=>update({mistake:e.target.value})} /></label>
  </>
}

function QuestionFields({q,update}) {
  const options = q.kind === "judge" ? ["正确","错误"] : q.options || []
  const feedback = options.map((_,i)=>q.feedback?.[i] || "")
  return <>
    <details className="teaching-details">
      <summary>正确答案与选项反馈</summary>
      {(q.answer == null || (q.kind === "multi" && !q.answer.length)) && <p role="alert">请重新标记正确答案。</p>}
      {options.map((name,i)=>{
        const option = q.kind === "judge" ? name : String.fromCharCode(65+i)
        const multi = q.kind === "multi"
        const chosen = multi ? (q.answer || []).includes(i) : q.kind === "judge" ? q.answer === (i===0) : q.answer === i
        const change = v=>{
          if (!multi && !v) return
          const answer = multi ? (v ? [...q.answer,i].sort((a,b)=>a-b) : q.answer.filter(n=>n!==i)) : q.kind === "judge" ? i===0 : i
          update({answer})
        }
        return <div key={i}>
          <label className="teaching-check">
            <Checkbox checked={chosen} onCheckedChange={change} />将“{option}”设为正确答案
          </label>
          <Textarea aria-label={option+" 的反馈"} placeholder={"选择“"+option+"”时的反馈"} value={feedback[i]}
            onChange={e=>update({feedback:feedback.map((s,j)=>j===i?e.target.value:s)})} />
        </div>
      })}
      <label className="field"><span>讲评提示</span><Textarea value={q.hint || ""} onChange={e=>update({hint:e.target.value})} /></label>
    </details>
  </>
}

export function SlideTuner({ slide, page, total, disabled, onPatch, onMove, ...teaching }) {
  const [tab, setTab] = useState("layout")
  if (!slide) return null

  const style = slide.style || {}
  const textPct = Math.round((Number(style.textScale) || 1) * 100)
  const mathPct = Math.round((Number(style.mathScale) || 1) * 100)
  const density = style.density || "normal"
  const supportsSplit = Object.prototype.hasOwnProperty.call(DEFAULT_SPLIT, slide.type)
  const split = Number(style.split) || DEFAULT_SPLIT[slide.type] || 50

  const patchStyle = (next) => {
    if (!disabled) onPatch({ style: { ...style, ...next } })
  }

  const resetStyle = () => {
    onPatch({ style: undefined })
  }

  return (
    <Glass className="slide-tuner" variant="regular" role="complementary" aria-label="课件微调面板">
      <div className="tuner-head">
        <h2>第 {page + 1} 页</h2>
        <GlassSegments
          className="tuner-tabs"
          size="sm"
          aria-label="微调分类"
          items={[
            { value: "layout", label: <><SlidersHorizontal aria-hidden="true" />版式</> },
            { value: "content", label: <><Type aria-hidden="true" />内容</> },
            { value: "teaching", label: "授课" },
          ]}
          value={tab}
          onValueChange={setTab}
        />
      </div>

      <fieldset className="tuner-body" key={slide.id} disabled={disabled}>
        <label className="field">
          <span>本页标题</span>
          <Input value={slide.title || ""} onValueChange={(value) => onPatch({ title: value })} />
        </label>
        <label className="field">
          <span>环节标签</span>
          <Input value={slide.section || ""} onValueChange={(value) => onPatch({ section: value })} />
        </label>

        {tab === "teaching" ? (
          <TeachingFields {...teaching} slide={slide} onPatch={onPatch} />
        ) : tab === "layout" ? (
          <>
            <div className="tuner-divider" />
            <SliderField
              label="正文字号缩放"
              value={textPct}
              min={85}
              max={120}
              step={5}
              onChange={(pct) => patchStyle({ textScale: Number((pct / 100).toFixed(2)) })}
            />
            <SliderField
              label="公式字号缩放"
              value={mathPct}
              min={85}
              max={130}
              step={5}
              onChange={(pct) => patchStyle({ mathScale: Number((pct / 100).toFixed(2)) })}
            />
            <div className="field">
              <span>排版留白密度</span>
              <GlassSegments
                className="tuner-density"
                aria-label="排版留白密度"
                items={DENSITY_OPTIONS}
                value={density}
                onValueChange={(value) => patchStyle({ density: value })}
              />
            </div>
            {supportsSplit && (
              <SliderField
                label="双栏左右比例"
                value={split}
                min={35}
                max={65}
                step={1}
                display={`${split} : ${100 - split}`}
                onChange={(val) => patchStyle({ split: val })}
              />
            )}

            <div className="tuner-divider" />
            <div className="tuner-actions-row">
              <Button type="button" size="sm" icon={<ArrowUp aria-hidden="true" />} disabled={page <= 0} onClick={() => onMove(-1)}>
                上移一页
              </Button>
              <Button type="button" size="sm" icon={<ArrowDown aria-hidden="true" />} disabled={page >= total - 1} onClick={() => onMove(1)}>
                下移一页
              </Button>
            </div>
            <Button type="button" size="sm" icon={<RotateCcw aria-hidden="true" />} className="tuner-reset-btn" onClick={resetStyle}>
              恢复本页默认版式
            </Button>
          </>
        ) : (
          <>
            <div className="tuner-divider" />
            <SlideContentFields key={slide.id} slide={slide} onPatch={onPatch} />
          </>
        )}

        <p className="tuner-footnote">
          支持 <code>$公式$</code> 与 <code>**高亮**</code>，微调自动保存为草稿。保存版本后再导出课件。
        </p>
      </fieldset>
    </Glass>
  )
}
