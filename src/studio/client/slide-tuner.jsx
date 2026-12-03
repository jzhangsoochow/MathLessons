import { useState } from "react"
import { ArrowDown, ArrowUp, RotateCcw, SlidersHorizontal, Type } from "lucide-react"
import { Button, Glass, Input, Slider } from "glisse"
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
  graph: 56,
  steps: 44,
  summary: 57,
}

const linesToArray = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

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
            value={(slide.literacy || []).join("\n")}
            onChange={(e) => onPatch({ literacy: linesToArray(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>学习目标<small>每行一条</small></span>
          <Textarea
            value={(slide.objectives || []).join("\n")}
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
            value={(slide.points || []).join("\n")}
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

  if (type === "graph") {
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
        <label className="field">
          <span>动态公式模板<small>用 {"{参数名}"} 占位</small></span>
          <Input
            value={graph.display || ""}
            onValueChange={(value) => onPatch({ graph: { ...graph, display: value } })}
          />
        </label>
        <div className="tuner-view-grid">
          <label className="field"><span>x 最小</span><Input type="number" step="0.5" value={String(view.xmin ?? -6)} onValueChange={(value) => updateView("xmin", value)} /></label>
          <label className="field"><span>x 最大</span><Input type="number" step="0.5" value={String(view.xmax ?? 6)} onValueChange={(value) => updateView("xmax", value)} /></label>
          <label className="field"><span>y 最小</span><Input type="number" step="0.5" value={String(view.ymin ?? -4)} onValueChange={(value) => updateView("ymin", value)} /></label>
          <label className="field"><span>y 最大</span><Input type="number" step="0.5" value={String(view.ymax ?? 4)} onValueChange={(value) => updateView("ymax", value)} /></label>
        </div>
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
            value={(slide.headers || []).join(" | ")}
            onValueChange={(value) => onPatch({ headers: value.split("|").map((c) => c.trim()) })}
          />
        </label>
        {(slide.rows || []).map((row, ri) => (
          <label className="field" key={ri}>
            <span>第 {ri + 1} 行<small>用 | 分隔各列</small></span>
            <Textarea
              value={(Array.isArray(row) ? row : []).join(" | ")}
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
                  value={(q.options || []).join("\n")}
                  onChange={(e) => {
                    const next = (slide.questions || []).map((item, i) =>
                      i === qi ? { ...item, options: linesToArray(e.target.value) } : item
                    )
                    onPatch({ questions: next })
                  }}
                />
              </label>
            )}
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
                value={(b.items || []).join("\n")}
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

export function SlideTuner({ slide, page, total, disabled, onPatch, onMove }) {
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
        <h2>微调第 {page + 1} 页</h2>
        <GlassSegments
          className="tuner-tabs"
          size="sm"
          aria-label="微调分类"
          items={[
            { value: "layout", label: <><SlidersHorizontal aria-hidden="true" />版式</> },
            { value: "content", label: <><Type aria-hidden="true" />内容</> },
          ]}
          value={tab}
          onValueChange={setTab}
        />
      </div>

      <fieldset className="tuner-body" disabled={disabled}>
        <label className="field">
          <span>本页标题</span>
          <Input value={slide.title || ""} onValueChange={(value) => onPatch({ title: value })} />
        </label>
        <label className="field">
          <span>环节标签</span>
          <Input value={slide.section || ""} onValueChange={(value) => onPatch({ section: value })} />
        </label>

        {tab === "layout" ? (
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
          支持 <code>$公式$</code> 与 <code>**高亮**</code>，微调自动存为草稿并在导出 HTML 中生效。
        </p>
      </fieldset>
    </Glass>
  )
}
