import { useLayoutEffect, useRef } from "react"
import { Glass, SegmentedControl } from "glisse"

const selectedOption = '[data-glass-option="selected"]'

export function GlassTrack({
  active, target = selectedOption, viewportRef, inset = 0, className, children
}) {
  const trackRef = useRef(null)
  const glassRef = useRef(null)

  useLayoutEffect(() => {
    const track = trackRef.current
    const glass = glassRef.current
    let selected = null

    function place() {
      const option = track.querySelector(target)
      if (option !== selected) {
        if (selected) observer.unobserve(selected)
        selected = option
        if (selected) observer.observe(selected)
      }

      const bounds = selected?.getBoundingClientRect()
      if (!bounds?.width || !bounds.height) {
        delete glass.dataset.positioned
        return
      }
      const origin = track.getBoundingClientRect()
      const x = bounds.left - origin.left - track.clientLeft + inset
      const y = bounds.top - origin.top - track.clientTop + inset
      glass.style.width = Math.max(0, bounds.width - 2 * inset) + "px"
      glass.style.height = Math.max(0, bounds.height - 2 * inset) + "px"
      glass.style.translate = `${x}px ${y}px`
      glass.dataset.positioned = ""
    }

    const observer = new ResizeObserver(place)
    observer.observe(track)
    const content = new MutationObserver(place)
    content.observe(track.firstElementChild, { childList: true, subtree: true })
    place()

    const viewport = viewportRef?.current
    if (selected && viewport) {
      const bounds = selected.getBoundingClientRect()
      const view = viewport.getBoundingClientRect()
      const left = bounds.left < view.left ? bounds.left - view.left : Math.max(0, bounds.right - view.right)
      const top = bounds.top < view.top ? bounds.top - view.top : Math.max(0, bounds.bottom - view.bottom)
      if (left || top) viewport.scrollBy({ left, top, behavior: allowsGlassMotion() ? "smooth" : "auto" })
    }

    return () => {
      observer.disconnect()
      content.disconnect()
    }
  }, [active, target, inset, viewportRef])

  return (
    <div className={["glass-choice-track", className].filter(Boolean).join(" ")} ref={trackRef}>
      {children}
      <Glass
        ref={glassRef}
        className="glass-list-selection"
        variant="regular"
        tint="var(--selection-glass)"
        aria-hidden="true"
      />
    </div>
  )
}

export function GlassList({ as: List = "ul", active, reveal = false, className, children }) {
  const viewportRef = useRef(null)

  return (
    <div className="glass-list-viewport" ref={viewportRef}>
      <GlassTrack
        className={["glass-list-track", className].filter(Boolean).join(" ")}
        active={active}
        viewportRef={reveal ? viewportRef : undefined}
      >
        <List className="glass-list">{children}</List>
      </GlassTrack>
    </div>
  )
}

export function GlassSegments({ className, value, ...props }) {
  return (
    <GlassTrack
      className={["glass-segments", className].filter(Boolean).join(" ")}
      active={value}
      target={'button[role="radio"][aria-checked="true"]'}
      inset={2}
    >
      <SegmentedControl value={value} {...props} />
    </GlassTrack>
  )
}

export function allowsGlassMotion() {
  return document.documentElement.dataset.prismMotion !== "off"
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

export function playGlassFeedback(event) {
  const control = event.target.closest?.(".lg-button, .export-primary, .builtin-link")
  if (!control || control.matches(':disabled, [aria-disabled="true"]') || !allowsGlassMotion()) return

  control.getAnimations().find((animation) => animation.id === "glass-press-release")?.cancel()
  const animation = control.animate([
    { transform: "scale(0.97)", filter: "brightness(1.06)" },
    { transform: "scale(1.035)", filter: "brightness(1.16)", offset: 0.36 },
    { transform: "scale(1)", filter: "brightness(1)" },
  ], {
    duration: document.documentElement.dataset.prismMotion === "subtle" ? 160 : 320,
    easing: "cubic-bezier(0.2, 0.8, 0.24, 1)",
  })
  animation.id = "glass-press-release"
}
