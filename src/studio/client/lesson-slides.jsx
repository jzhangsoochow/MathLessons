import { useEffect, useRef, useState } from "react"
import { BadgeCheck, ListChecks, Maximize, Presentation, Save, SlidersHorizontal, Trash2 } from "lucide-react"
import { Button, Glass } from "glisse"
import { tryCompileExpr } from "../../core/expr.mjs"
import { RichText } from "./common"
import { GlassList } from "./glass-list"
import { SlideTuner } from "./slide-tuner"
import { Rehearsal } from "./teaching-panel"
import { createActivity } from "../../core/activities.mjs"

const typeLabels = {
  title: "封面", concept: "概念", graph: "图象", steps: "推导", quiz: "练习", table: "表格", summary: "小结", lab:"实验",
}

const thumbnailColumns = {
  title: [2, 3], concept: [2, 3], steps: [3, 1], quiz: [2, 2], table: [4], summary: [1, 3],
}

function getPreviewPalette(theme, palette, accent) {
  const isDark = theme === "dark"
  const primaryMap = {
    cobalt: isDark ? "#669DF6" : "#2563EB",
    iris: isDark ? "#A58AF8" : "#7C3AED",
    amber: isDark ? "#F2B84B" : "#D97706",
    mono: isDark ? "#D4D7E0" : "#334155",
    auto: palette === "warm"
      ? (isDark ? "#D97757" : "#C25934")
      : (isDark ? "#D4D7E0" : "#2563EB"),
  }
  const primary = primaryMap[accent] || primaryMap.auto
  const axis = isDark
    ? (palette === "warm" ? "#6e685f" : "#5e657a")
    : (palette === "warm" ? "#988e7e" : "#8092ad")
  const colors = isDark
    ? [primary, "#56c9b8", "#f2a6c4", "#f2b84b"]
    : [primary, "#0f766e", "#9f3a60", "#b45309"]
  return { axis, colors }
}

function GraphPreview({ graph, theme, palette, accent }) {
  const canvas = useRef(null)
  useEffect(() => {
    const preview = canvas.current
    const ctx = preview?.getContext("2d")
    if (!ctx) return
    const { width, height } = preview
    const { xmin = -6, xmax = 6, ymin = -4, ymax = 4 } = graph?.view || {}
    const toX = (x) => 3 + (x - xmin) / Math.max(0.01, xmax - xmin) * (width - 6)
    const toY = (y) => 3 + (ymax - y) / Math.max(0.01, ymax - ymin) * (height - 6)
    const { axis, colors } = getPreviewPalette(theme, palette, accent)

    ctx.clearRect(0, 0, width, height)
    ctx.beginPath()
    ctx.moveTo(0, toY(0)); ctx.lineTo(width, toY(0))
    ctx.moveTo(toX(0), 0); ctx.lineTo(toX(0), height)
    ctx.strokeStyle = axis
    ctx.lineWidth = 1.4
    ctx.stroke()

    const values = Object.fromEntries((graph?.params || []).map(({ name, value, min, max }) =>
      [name, Number.isFinite(value) ? value : (min + max) / 2]))
    const compile = (source) => tryCompileExpr(String(source)).fn
    const supported = (graph?.curves || []).filter((curve) =>
      (!curve.answer || !graph.drawMode) && ["fx", "param", "seq"].includes(curve.kind || "fx"))
    supported.slice(0, 4).forEach((curve, index) => {
      const isParametric = curve.kind === "param"
      const isSequence = curve.kind === "seq"
      const variable = isParametric ? "t" : isSequence ? "n" : "x"
      const x = isParametric ? compile(curve.x) : (scope) => scope[variable]
      const y = compile(isParametric ? curve.y : curve.expr)
      if (!x || !y) return
      const from = isParametric ? compile(curve.tmin ?? 0)?.(values)
        : isSequence ? (curve.nmin ?? 1) : Math.max(xmin, compile(curve.domain?.[0] ?? xmin)?.(values))
      const to = isParametric ? compile(curve.tmax ?? "2pi")?.(values)
        : isSequence ? (curve.nmax ?? 10) : Math.min(xmax, compile(curve.domain?.[1] ?? xmax)?.(values))
      if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return

      ctx.strokeStyle = ctx.fillStyle = colors[index % colors.length]
      ctx.lineWidth = 2.1
      ctx.beginPath()
      let previous = null
      const count = isSequence ? Math.min(48, to - from) : 44
      const scope = { ...values }
      for (let i = 0; i <= count; i++) {
        const sample = isSequence ? from + i : from + (to - from) * i / count
        scope[variable] = sample
        const px = toX(x(scope)), py = toY(y(scope))
        if (!Number.isFinite(px) || !Number.isFinite(py)) { previous = null; continue }
        if (isSequence) { ctx.moveTo(px + 2.1, py); ctx.arc(px, py, 2.1, 0, Math.PI * 2) }
        else if (previous === null || Math.abs(py - previous) > height * 0.8) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
        previous = py
      }
      if (isSequence) ctx.fill()
      else ctx.stroke()
    })
  }, [graph, theme, palette, accent])
  return <canvas ref={canvas} width={104} height={58} />
}

function SlideThumbnail({ slide, index, theme, palette, accent }) {
  return (
    <span className="slide-thumbnail" data-type={slide.type} aria-hidden="true">
      {slide.type === "graph"
        ? <GraphPreview graph={slide.graph} theme={theme} palette={palette} accent={accent} />
        : (
          <span className="thumbnail-layout">
            {(thumbnailColumns[slide.type] || [2, 2]).map((count, column) => (
              <span className="thumbnail-column" key={column}>
                {Array.from({ length: count }, (_, row) => <i key={row} />)}
              </span>
            ))}
          </span>
        )}
      <span className="thumbnail-number">{String(index + 1).padStart(2, "0")}</span>
    </span>
  )
}

export function LessonSlides({ studio, entry, page, onPage, saveAnnotations, appearance, onAction }) {
  const { theme, palette, accent, selectTheme } = appearance
  const [tuning, setTuning] = useState(false)
  const [checking, setChecking] = useState(false)
  const mount = useRef(null)
  const player = useRef(null)
  const initialLesson = useRef(entry.lesson)
  const current = useRef({ page, annotations: entry.annotations, theme, palette, accent, lesson: entry.lesson })
  current.current = { page, annotations: entry.annotations, theme, palette, accent, lesson: entry.lesson }
  const { lesson, topicId, version, historical } = entry
  const slides = lesson.slides || []
  const activeSlide = slides[page] || slides[0]

  useEffect(() => {
    setTuning(false)
    setChecking(false)
  }, [historical, topicId])

  useEffect(() => {
    initialLesson.current = current.current.lesson
    const instance = new window.MathLessonPlayer(mount.current, current.current.lesson, {
      startSlide: current.current.page,
      annotations: current.current.annotations,
      theme: current.current.theme,
      palette: current.current.palette,
      accent: current.current.accent,
      captureKeys: false,
      onSlideChange: onPage,
      onThemeChange: selectTheme,
      onAnnotationsChange: (annotations) => saveAnnotations(topicId, version, annotations),
    })
    player.current = instance
    return () => {
      instance.destroy()
      player.current = null
    }
  }, [onPage, selectTheme, saveAnnotations, topicId, version, historical])

  // Seamless zero-flicker live preview sync when user fine-tunes slides
  useEffect(() => {
    const instance = player.current
    if (!instance || lesson === initialLesson.current) return
    initialLesson.current = lesson
    instance.setLesson(lesson, { keepIndex: true, silent: true })
  }, [lesson])

  useEffect(() => {
    if (typeof player.current?.setAppearance === "function") {
      player.current.setAppearance({ theme, palette, accent })
    } else {
      player.current?.setTheme(theme)
    }
  }, [theme, palette, accent])

  useEffect(() => {
    const instance = player.current
    if (instance && instance.index !== page) instance.go(page, page > instance.index ? "next" : "prev")
  }, [page])

  function patchActiveSlide(patch) {
    if (!activeSlide || historical) return
    const nextSlides = slides.map((item, idx) => {
      if (idx !== page) return item
      const merged = { ...item, ...patch }
      if ("style" in patch && patch.style === undefined) delete merged.style
      return merged
    })
    studio.updateSlides(nextSlides)
  }

  function insertActivity(key) {
    if (historical || studio.busy) return
    let id = key, number = 1
    while (slides.some(s=>s.id===id)) id = key + (++number)
    const activity = { ...createActivity(key,id), optional:true, activity:key }
    const updated = [...slides]
    updated.splice(page+1,0,activity)
    const stageIds = lesson.design.process.filter(st=>st.slideIds.includes(activeSlide.id)).map(st=>st.id)
    studio.updateSlides(updated, { slideId:id, stageIds })
    onPage(page+1)
    studio.notify("已插入机动页，可在授课设置中加入常规放映")
  }

  function removeActivity() {
    if (historical || studio.busy || !activeSlide.activity || slides.length <= 1) return
    onAction({
      title:"移除此活动页",
      description:"从草稿中移除「" + activeSlide.title + "」，已保存的历史版本仍保留原内容。",
      destructive:true, label:"移除",
      run:async ()=>{
        studio.updateSlides(slides.filter(s=>s.id!==activeSlide.id))
        onPage(Math.max(0,page-1))
      },
    })
  }

  function moveActiveSlide(delta) {
    if (historical) return
    const target = page + delta
    if (target < 0 || target >= slides.length) return
    const nextSlides = [...slides]
    const [moved] = nextSlides.splice(page, 1)
    nextSlides.splice(target, 0, moved)
    studio.updateSlides(nextSlides)
    onPage(target)
  }

  return (
    <div className="slides-layout" data-tuning={tuning || checking ? "true" : undefined}>
      <Glass className="projection" variant="regular" role="region" aria-label="课件预览">
        <div className="projection-toolbar">
          <div className="projection-toolbar-left">
            <span className="projection-position">第 {page + 1} / {slides.length} 页</span>
            {studio.draftStatus === "error" && <>
              <Button size="sm" onClick={studio.retryDraft}>重试保存</Button>
              <Button size="sm" onClick={studio.downloadDraft}>下载本地草稿</Button>
            </>}
            {studio.draftStatus === "saving" && <span className="plan-status" role="status">正在保存草稿…</span>}
            {studio.draftStatus === "saved" && <span className="plan-status" role="status"><BadgeCheck />草稿已保存</span>}
          </div>
          <div className="projection-toolbar-right">
            <Button size="sm" className="glass-workspace-action" aria-pressed={checking} icon={<ListChecks aria-hidden="true" />}
              onClick={() => {setTuning(false);setChecking(open=>!open)}}>
              {checking ? "返回目录" : "放映检查"}
            </Button>
            <Button size="sm" className="glass-workspace-action" icon={<Presentation aria-hidden="true" />} onClick={()=>player.current?.openTeacher()}>
              教师视图
            </Button>
            {!historical && entry.isDraft && (
              <Button
                size="sm"
                icon={<Trash2 aria-hidden="true" />}
                disabled={studio.busy}
                onClick={() => onAction({
                  title: "放弃草稿",
                  description: "放弃本课题的草稿后，将恢复最近保存的版本。",
                  label: "放弃草稿",
                  destructive: true,
                  run: studio.discardDraft,
                })}
              >
                放弃草稿
              </Button>
            )}
            {!historical && (
              <Button
                size="sm"
                className="glass-workspace-action"
                icon={<SlidersHorizontal aria-hidden="true" />}
                aria-pressed={tuning}
                disabled={studio.busy}
                onClick={() => {setChecking(false);setTuning(open => !open)}}
              >
                {tuning ? "完成微调" : "微调课件"}
              </Button>
            )}
            {!historical && (tuning || entry.isDraft) && (
              <Button
                size="sm"
                variant="filled"
                icon={<Save aria-hidden="true" />}
                disabled={studio.busy}
                onClick={() => onAction({
                  title: "保存为新版本",
                  description: "保存后将生成新版本，导出的离线 HTML 课件也会保留全部微调效果。",
                  label: "保存版本",
                  note: "手动微调课件",
                  run: studio.commitDraft,
                })}
              >
                保存版本
              </Button>
            )}
            <Button size="sm" className="glass-workspace-action" icon={<Maximize aria-hidden="true" />} onClick={() => player.current?.toggleFullscreen()}>
              全屏放映
            </Button>
          </div>
        </div>
        <div className="player-mount" ref={mount} />
      </Glass>

      {checking ? (
        <Rehearsal lesson={lesson} player={player} page={page} onPage={onPage} onClose={()=>setChecking(false)} />
      ) : tuning && !historical ? (
        <SlideTuner
          lesson={lesson}
          slide={activeSlide}
          onProfile={studio.updateProfile}
          onInsert={insertActivity}
          onRemove={removeActivity}
          onBind={stageIds=>studio.updateSlides(slides,{slideId:activeSlide.id,stageIds})}
          page={page}
          total={slides.length}
          disabled={studio.busy}
          onPatch={patchActiveSlide}
          onMove={moveActiveSlide}
        />
      ) : (
        <nav className="slide-index directory-card" aria-label="课件页列表">
          <Glass className="directory-surface" variant="regular" aria-hidden="true" />
          <div className="slide-index-heading"><h2>课件目录</h2><span>{slides.length} 页</span></div>
          <GlassList as="ol" active={page} reveal>
            {slides.map((slide, index) => {
              const title = slide.title || slide.id
              const type = typeLabels[slide.type] || slide.type
              return (
                <li key={slide.id}>
                  <button
                    type="button"
                    className="slide-link"
                    aria-current={page === index ? "page" : undefined}
                    data-glass-option={page === index ? "selected" : ""}
                    aria-label={`第 ${index + 1} 页，${title}，${type}`}
                    title={title}
                    onClick={() => onPage(index)}
                  >
                    <SlideThumbnail slide={slide} index={index} theme={theme} palette={palette} accent={accent} />
                    <span className="slide-link-copy"><RichText>{title}</RichText><small>{type}{slide.optional && " · 机动"}</small></span>
                  </button>
                </li>
              )
            })}
          </GlassList>
        </nav>
      )}
    </div>
  )
}
