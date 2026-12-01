import { useEffect, useRef, useState } from "react"

const POS_STORAGE_KEY = "math-lesson-studio-companion-pos"
const SPRITE_SIZE = 56
const EDGE_MARGIN = 12

const QUIPS = [
  "Hello! f′(x) > 0，今天也在稳步上升 🎀",
  "数形结合，思路豁然开朗 ✨",
  "椭圆双焦点已经精准对齐啦 🎀",
  "45 分钟课堂节奏刚刚好！",
  "公式排版与推导丝滑通过 ✨",
  "备课辛苦啦，记得抬头休息一下 🎀",
  "拖动我可以换个位置，双击我会回右下角哦~",
]

function clampPos(x, y) {
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - SPRITE_SIZE - EDGE_MARGIN)
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - SPRITE_SIZE - EDGE_MARGIN)
  return {
    x: Math.round(Math.min(maxX, Math.max(EDGE_MARGIN, x))),
    y: Math.round(Math.min(maxY, Math.max(EDGE_MARGIN, y))),
  }
}

function defaultPos() {
  return clampPos(
    window.innerWidth - SPRITE_SIZE - 20,
    window.innerHeight - SPRITE_SIZE - 18
  )
}

function loadInitialPos() {
  if (typeof window === "undefined") return { x: 0, y: 0 }
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
        return clampPos(parsed.x, parsed.y)
      }
    }
  } catch {
    // Fallback to default corner when storage is unavailable.
  }
  return defaultPos()
}

function savePos(pos) {
  try {
    if (pos) localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos))
    else localStorage.removeItem(POS_STORAGE_KEY)
  } catch {
    // Ignore storage write failure.
  }
}

function HelloKittySprite() {
  return (
    <svg
      className="companion-sprite"
      viewBox="0 0 24 24"
      width="52"
      height="52"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* --- Dark pixel outline of ears & round face --- */}
      <rect x="5" y="2" width="2" height="1" fill="#231F20" />
      <rect x="4" y="3" width="1" height="3" fill="#231F20" />
      <rect x="7" y="3" width="1" height="1" fill="#231F20" />
      <rect x="8" y="4" width="8" height="1" fill="#231F20" />
      <rect x="16" y="3" width="1" height="1" fill="#231F20" />
      <rect x="17" y="2" width="2" height="1" fill="#231F20" />
      <rect x="19" y="3" width="1" height="3" fill="#231F20" />

      <rect x="3" y="6" width="1" height="1" fill="#231F20" />
      <rect x="20" y="6" width="1" height="1" fill="#231F20" />
      <rect x="2" y="7" width="1" height="5" fill="#231F20" />
      <rect x="21" y="7" width="1" height="5" fill="#231F20" />
      <rect x="3" y="12" width="1" height="1" fill="#231F20" />
      <rect x="20" y="12" width="1" height="1" fill="#231F20" />
      <rect x="4" y="13" width="2" height="1" fill="#231F20" />
      <rect x="18" y="13" width="2" height="1" fill="#231F20" />
      <rect x="6" y="14" width="12" height="1" fill="#231F20" />

      {/* --- Snow-white ears & face fill --- */}
      <rect x="5" y="3" width="2" height="2" fill="#FFFFFF" />
      <rect x="5" y="5" width="3" height="1" fill="#FFFFFF" />
      <rect x="17" y="3" width="2" height="2" fill="#FFFFFF" />
      <rect x="16" y="5" width="3" height="1" fill="#FFFFFF" />
      <rect x="4" y="6" width="16" height="1" fill="#FFFFFF" />
      <rect x="3" y="7" width="18" height="5" fill="#FFFFFF" />
      <rect x="4" y="12" width="16" height="1" fill="#FFFFFF" />
      <rect x="6" y="13" width="12" height="1" fill="#EFF1F7" />

      {/* --- Iconic Crimson Red Bow on Right Ear --- */}
      <rect x="14" y="2" width="3" height="1" fill="#231F20" />
      <rect x="13" y="3" width="1" height="3" fill="#231F20" />
      <rect x="17" y="3" width="2" height="1" fill="#231F20" />
      <rect x="19" y="3" width="3" height="1" fill="#231F20" />
      <rect x="22" y="4" width="1" height="3" fill="#231F20" />
      <rect x="14" y="6" width="3" height="1" fill="#231F20" />
      <rect x="17" y="6" width="2" height="1" fill="#231F20" />
      <rect x="19" y="7" width="3" height="1" fill="#231F20" />

      <rect x="14" y="3" width="3" height="3" fill="#E63946" />
      <rect x="15" y="3" width="1" height="1" fill="#FF7B89" />
      <rect x="17" y="4" width="2" height="2" fill="#B91C2E" />
      <rect x="17" y="4" width="1" height="1" fill="#F43F5E" />
      <rect x="19" y="4" width="3" height="3" fill="#E63946" />
      <rect x="20" y="4" width="1" height="1" fill="#FF7B89" />

      {/* --- Classic Eyes, Soft Blush & Golden Oval Nose --- */}
      <rect className="companion-eye" x="7" y="9" width="1" height="2" fill="#1C1917" />
      <rect className="companion-eye" x="16" y="9" width="1" height="2" fill="#1C1917" />
      <rect x="5" y="11" width="2" height="1" fill="#FFD6E0" />
      <rect x="17" y="11" width="2" height="1" fill="#FFD6E0" />
      <rect x="11" y="10" width="2" height="1" fill="#FACC15" />

      {/* --- 3 Signature Whiskers on Each Side --- */}
      <rect x="0" y="8" width="3" height="1" fill="#231F20" />
      <rect x="0" y="10" width="3" height="1" fill="#231F20" />
      <rect x="1" y="12" width="2" height="1" fill="#231F20" />
      <rect x="21" y="8" width="3" height="1" fill="#231F20" />
      <rect x="21" y="10" width="3" height="1" fill="#231F20" />
      <rect x="21" y="12" width="2" height="1" fill="#231F20" />

      {/* --- Body: Red Shirt + Royal Blue Overalls + Yellow Buttons --- */}
      <g className="companion-body">
        <rect x="5" y="15" width="1" height="2" fill="#231F20" />
        <rect x="18" y="15" width="1" height="2" fill="#231F20" />
        <rect x="4" y="16" width="1" height="2" fill="#231F20" />
        <rect x="19" y="16" width="1" height="2" fill="#231F20" />
        <rect x="5" y="18" width="1" height="3" fill="#231F20" />
        <rect x="18" y="18" width="1" height="3" fill="#231F20" />
        <rect x="11" y="20" width="2" height="2" fill="#231F20" />
        <rect x="6" y="22" width="5" height="1" fill="#231F20" />
        <rect x="13" y="22" width="5" height="1" fill="#231F20" />

        {/* Red inner shirt & sleeves */}
        <rect x="6" y="15" width="12" height="2" fill="#F43F5E" />
        <rect x="5" y="16" width="2" height="1" fill="#F43F5E" />
        <rect x="17" y="16" width="2" height="1" fill="#F43F5E" />
        {/* Little white paws */}
        <rect x="5" y="17" width="1" height="1" fill="#FFFFFF" />
        <rect x="18" y="17" width="1" height="1" fill="#FFFFFF" />

        {/* Blue overalls & straps */}
        <rect x="7" y="15" width="2" height="2" fill="#2563EB" />
        <rect x="15" y="15" width="2" height="2" fill="#2563EB" />
        <rect x="6" y="17" width="12" height="3" fill="#2563EB" />
        <rect x="8" y="18" width="8" height="1" fill="#3B82F6" />
        <rect x="6" y="20" width="5" height="1" fill="#1D4ED8" />
        <rect x="13" y="20" width="5" height="1" fill="#1D4ED8" />

        {/* Yellow overall buttons */}
        <rect x="8" y="17" width="1" height="1" fill="#FACC15" />
        <rect x="15" y="17" width="1" height="1" fill="#FACC15" />

        {/* Little white feet */}
        <rect className="companion-feet" x="6" y="21" width="5" height="1" fill="#FFFFFF" />
        <rect className="companion-feet" x="13" y="21" width="5" height="1" fill="#FFFFFF" />
      </g>
    </svg>
  )
}

export function PixelCompanion({ enabled }) {
  const [pos, setPos] = useState(loadInitialPos)
  const [dragging, setDragging] = useState(false)
  const [tilt, setTilt] = useState(0)
  const [landing, setLanding] = useState(false)
  const [hopping, setHopping] = useState(false)
  const [speech, setSpeech] = useState("")

  const indexRef = useRef(0)
  const hideTimer = useRef(0)
  const hopTimer = useRef(0)
  const landTimer = useRef(0)
  const dragRef = useRef(null)
  const posRef = useRef(pos)
  posRef.current = pos

  useEffect(() => {
    if (!enabled) return undefined
    const onResize = () => {
      setPos((prev) => clampPos(prev.x, prev.y))
    }
    window.addEventListener("resize", onResize, { passive: true })
    return () => window.removeEventListener("resize", onResize)
  }, [enabled])

  useEffect(() => () => {
    clearTimeout(hideTimer.current)
    clearTimeout(hopTimer.current)
    clearTimeout(landTimer.current)
  }, [])

  if (!enabled) return null

  function showSpeech(text) {
    setSpeech(text)
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setSpeech(""), 3600)
  }

  function triggerPoke() {
    const next = QUIPS[indexRef.current % QUIPS.length]
    indexRef.current += 1
    showSpeech(next)
    setHopping(true)
    clearTimeout(hopTimer.current)
    hopTimer.current = setTimeout(() => setHopping(false), 380)
  }

  function handlePointerDown(event) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      originX: posRef.current.x,
      originY: posRef.current.y,
      moved: false,
    }
  }

  function handlePointerMove(event) {
    const state = dragRef.current
    if (!state || state.pointerId !== event.pointerId) return
    const dx = event.clientX - state.startX
    const dy = event.clientY - state.startY
    if (!state.moved && Math.hypot(dx, dy) >= 5) {
      state.moved = true
      setDragging(true)
      setSpeech("")
    }
    if (!state.moved) return
    const vx = event.clientX - state.lastX
    state.lastX = event.clientX
    const nextTilt = Math.max(-18, Math.min(18, vx * 1.15))
    setTilt(nextTilt)
    setPos(clampPos(state.originX + dx, state.originY + dy))
  }

  function finishDrag(event, cancelled = false) {
    const state = dragRef.current
    if (!state || state.pointerId !== event.pointerId) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (state.moved) {
      setDragging(false)
      setTilt(0)
      if (!cancelled) {
        savePos(posRef.current)
        setLanding(true)
        clearTimeout(landTimer.current)
        landTimer.current = setTimeout(() => setLanding(false), 420)
      }
    } else if (!cancelled) {
      triggerPoke()
    }
  }

  function handleDoubleClick() {
    const home = defaultPos()
    setPos(home)
    savePos(null)
    setLanding(true)
    clearTimeout(landTimer.current)
    landTimer.current = setTimeout(() => setLanding(false), 420)
    showSpeech("回到右下角小窝啦 🎀")
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      triggerPoke()
    }
  }

  const bubbleBelow = pos.y < 86
  const bubbleAlign = pos.x < 180 ? "left" : "right"

  return (
    <div
      className="prism-companion"
      data-dragging={dragging ? "true" : undefined}
      data-landing={landing ? "true" : undefined}
      data-hopping={hopping ? "true" : undefined}
      data-bubble-pos={bubbleBelow ? "below" : "above"}
      data-bubble-align={bubbleAlign}
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
    >
      {speech && !dragging && (
        <div className="companion-bubble" role="status" aria-live="polite">
          {speech}
        </div>
      )}
      <button
        type="button"
        className="companion-trigger"
        style={dragging ? { transform: `scale(1.08) rotate(${tilt.toFixed(1)}deg)` } : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleKeyDown}
        aria-label="Hello Kitty 像素宠物，点击查看寄语，按住可自由拖动，双击回到右下角"
        title="点击查看寄语 · 按住自由拖动 · 双击回位"
      >
        <HelloKittySprite />
      </button>
    </div>
  )
}
