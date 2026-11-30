import { useEffect, useRef } from "react"
import { Maximize } from "lucide-react"
import { Button } from "@/components/ui/button"
import { tryCompileExpr } from "../../core/expr.mjs"

const typeLabels = {
  title: "封面", concept: "概念", graph: "图象", steps: "推导", quiz: "练习", table: "表格", summary: "小结",
}

const thumbnailColumns = {
  title: [2, 3], concept: [2, 3], steps: [3, 1], quiz: [2, 2], table: [4], summary: [1, 3],
}

function GraphPreview({ graph, theme }) {
  const canvas = useRef(null)
  useEffect(() => {
    const preview = canvas.current
    const ctx = preview?.getContext("2d")
    if (!ctx) return
    const { width, height } = preview
    const { xmin = -6, xmax = 6, ymin = -4, ymax = 4 } = graph?.view || {}
    const toX = (x) => 3 + (x - xmin) / Math.max(.01, xmax - xmin) * (width - 6)
    const toY = (y) => 3 + (ymax - y) / Math.max(.01, ymax - ymin) * (height - 6)
    const isDark = theme === "dark"

    ctx.clearRect(0, 0, width, height)
    ctx.beginPath()
    ctx.moveTo(0, toY(0)); ctx.lineTo(width, toY(0))
    ctx.moveTo(toX(0), 0); ctx.lineTo(toX(0), height)
    ctx.strokeStyle = isDark ? "#7690b9" : "#829cbe"
    ctx.lineWidth = 1.5
    ctx.stroke()

    const values = Object.fromEntries((graph?.params || []).map(({ name, value, min, max }) =>
      [name, Number.isFinite(value) ? value : (min + max) / 2]))
    const compile = (source) => tryCompileExpr(String(source)).fn
    const colors = isDark ? ["#9cb9ff", "#71d6ca", "#f2a6d0"] : ["#375ca1", "#19796f", "#8b4c94"]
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
      ctx.lineWidth = 2.2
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
        else if (previous === null || Math.abs(py - previous) > height * .8) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
        previous = py
      }
      if (isSequence) ctx.fill()
      else ctx.stroke()
    })
  }, [graph, theme])
  return <canvas ref={canvas} width={104} height={58} />
}

function SlideThumbnail({ slide, index, theme }) {
  return (
    <span className="slide-thumbnail" data-type={slide.type} aria-hidden="true">
      {slide.type === "graph" ? <GraphPreview graph={slide.graph} theme={theme} /> : (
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

export function LessonSlides({ entry, page, onPage, saveAnnotations, theme, onTheme }) {
  const mount = useRef(null)
  const player = useRef(null)
  const current = useRef({ page, annotations: entry.annotations, theme })
  current.current = { page, annotations: entry.annotations, theme }
  const { lesson, topicId, version } = entry

  useEffect(() => {
    const instance = new window.MathLessonPlayer(mount.current, lesson, {
      startSlide: current.current.page,
      annotations: current.current.annotations,
      theme: current.current.theme,
      captureKeys: false,
      onSlideChange: onPage,
      onThemeChange: onTheme,
      onAnnotationsChange: (annotations) => saveAnnotations(topicId, version, annotations),
    })
    player.current = instance
    return () => {
      instance.destroy()
      player.current = null
    }
  }, [lesson, onPage, onTheme, saveAnnotations, topicId, version])

  useEffect(() => {
    player.current?.setTheme(theme)
  }, [theme])

  useEffect(() => {
    const instance = player.current
    if (instance && instance.index !== page) instance.go(page, page > instance.index ? "next" : "prev")
  }, [page])

  return (
    <div className="slides-layout">
      <aside className="slide-index" aria-label="课件页列表">
        <div className="slide-index-heading"><h2>课件目录</h2><span>{lesson.slides.length} 页</span></div>
        <ol>
          {lesson.slides.map((slide, index) => {
            const title = slide.title || slide.id
            const type = typeLabels[slide.type] || slide.type
            return (
              <li key={slide.id}>
                <Button variant="ghost" className="slide-link" aria-current={page === index ? "page" : undefined}
                  aria-label={`第 ${index + 1} 页，${title}，${type}`} title={title} onClick={() => onPage(index)}>
                  <SlideThumbnail slide={slide} index={index} theme={theme} />
                  <span className="slide-link-copy"><span>{title}</span><small>{type}</small></span>
                </Button>
              </li>
            )
          })}
        </ol>
      </aside>
      <section className="projection" aria-label="课件预览">
        <div className="projection-toolbar">
          <span className="projection-position">第 {page + 1} / {lesson.slides.length} 页</span>
          <Button size="sm" onClick={() => player.current?.toggleFullscreen()}>
            <Maximize aria-hidden="true" />全屏放映
          </Button>
        </div>
        <div className="player-mount" ref={mount} />
      </section>
    </div>
  )
}
