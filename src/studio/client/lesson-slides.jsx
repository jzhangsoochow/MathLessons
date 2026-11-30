import { useEffect, useRef } from "react"
import { Maximize } from "lucide-react"
import { Button } from "@/components/ui/button"

const typeLabels = {
  title: "封面", concept: "概念", graph: "图象", steps: "推导", quiz: "练习", table: "表格", summary: "小结",
}

export function LessonSlides({ entry, page, onPage, saveAnnotations }) {
  const mount = useRef(null)
  const player = useRef(null)
  const current = useRef({ page, annotations: entry.annotations })
  current.current = { page, annotations: entry.annotations }
  const { lesson, topicId, version } = entry

  useEffect(() => {
    const instance = new window.MathLessonPlayer(mount.current, lesson, {
      startSlide: current.current.page,
      annotations: current.current.annotations,
      captureKeys: false,
      onSlideChange: onPage,
      onAnnotationsChange: (annotations) => saveAnnotations(topicId, version, annotations),
    })
    player.current = instance
    return () => {
      instance.destroy()
      player.current = null
    }
  }, [lesson, onPage, saveAnnotations, topicId, version])

  function choosePage(index) {
    player.current?.go(index, "none")
  }

  useEffect(() => {
    const instance = player.current
    if (instance && instance.index !== page) instance.go(page, "none")
  }, [page])

  return (
    <div className="slides-layout">
      <div className="projection">
        <div className="projection-toolbar">
          <div><span className="projection-position">第 {page + 1} / {lesson.slides.length} 页</span></div>
          <Button size="sm" onClick={() => player.current?.toggleFullscreen()}>
            <Maximize aria-hidden="true" />全屏放映
          </Button>
        </div>
        <div className="player-mount" ref={mount} />
      </div>
      <aside className="slide-index" aria-label="课件页列表">
        <div className="slide-index-heading"><h2>课件目录</h2><span>{lesson.slides.length} 页</span></div>
        <ol>
          {lesson.slides.map((slide, index) => (
            <li key={slide.id}>
              <Button variant="ghost" className="slide-link" aria-current={page === index ? "page" : undefined}
                onClick={() => choosePage(index)}>
                <span className="slide-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="slide-link-copy">
                  <span>{slide.title || slide.id}</span>
                  <small>{typeLabels[slide.type] || slide.type}</small>
                </span>
              </Button>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  )
}
