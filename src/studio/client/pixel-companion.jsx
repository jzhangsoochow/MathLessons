import { useEffect, useRef, useState } from "react"

const POS_STORAGE_KEY = "math-lesson-studio-companion-x"
const LEGACY_POS_KEY = "math-lesson-studio-companion-pos"

const SPRITE_SIZE = 56
const EDGE_MARGIN = 14
const FLOOR_MARGIN = 14
const TOP_MARGIN = 12

const GRAVITY = 2200
const WALL_BOUNCE = 0.56
const FLOOR_BOUNCE = 0.44
const CEILING_BOUNCE = 0.35
const MAX_VX = 1280
const MAX_VY = 1560

const QUIPS = [
  "Hello! f′(x) > 0，今天也在稳步上升 🎀",
  "数形结合，思路豁然开朗 ✨",
  "椭圆双焦点已经精准对齐啦 🎀",
  "45 分钟课堂节奏刚刚好！",
  "公式排版与推导丝滑通过 ✨",
  "备课辛苦啦，记得抬头休息一下 🎀",
  "拎起我可以扔着玩，松手会自由落体弹跳哦~",
]

const LAND_QUIPS = [
  "哇呀，重力加速度 g = 9.8 m/s² 体验完毕！",
  "完美抛物线着陆 ✨",
  "头有点晕晕的…不过马上就好 🎀",
]

function getBounds() {
  const w = typeof window !== "undefined" ? window.innerWidth : 1280
  const h = typeof window !== "undefined" ? window.innerHeight : 720
  const minX = EDGE_MARGIN
  const maxX = Math.max(minX, w - SPRITE_SIZE - EDGE_MARGIN)
  const floorY = Math.max(TOP_MARGIN, h - SPRITE_SIZE - FLOOR_MARGIN)
  return { minX, maxX, floorY, width: w, height: h }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function loadInitialX() {
  const { minX, maxX } = getBounds()
  const homeX = Math.max(minX, maxX - 8)
  if (typeof window === "undefined") return homeX
  try {
    const saved = localStorage.getItem(POS_STORAGE_KEY)
    if (saved != null) {
      const parsed = Number(saved)
      if (Number.isFinite(parsed)) return clamp(Math.round(parsed), minX, maxX)
    }
    const legacy = localStorage.getItem(LEGACY_POS_KEY)
    if (legacy) {
      const parsed = JSON.parse(legacy)
      if (Number.isFinite(parsed?.x)) return clamp(Math.round(parsed.x), minX, maxX)
    }
  } catch {
    // Fallback to bottom-right home.
  }
  return homeX
}

function saveFloorX(x) {
  try {
    if (x == null) {
      localStorage.removeItem(POS_STORAGE_KEY)
      localStorage.removeItem(LEGACY_POS_KEY)
    } else {
      localStorage.setItem(POS_STORAGE_KEY, String(Math.round(x)))
    }
  } catch {
    // Ignore storage write errors.
  }
}

function isMotionReduced() {
  if (typeof window === "undefined") return false
  if (document.documentElement.dataset.prismMotion === "off") return true
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false
}

function KittyEyes({ mood, gaze }) {
  const gx = gaze || 0

  if (mood === "happy") {
    // Joyful upward-curved ^ ^ eyes
    return (
      <g className="companion-eyes-happy">
        <rect x="6" y="10" width="1" height="1" fill="#1C1917" />
        <rect x="7" y="9" width="2" height="1" fill="#1C1917" />
        <rect x="9" y="10" width="1" height="1" fill="#1C1917" />

        <rect x="14" y="10" width="1" height="1" fill="#1C1917" />
        <rect x="15" y="9" width="2" height="1" fill="#1C1917" />
        <rect x="17" y="10" width="1" height="1" fill="#1C1917" />
      </g>
    )
  }

  if (mood === "sleepy") {
    // Peaceful closed sleeping eyelids
    return (
      <g className="companion-eyes-sleepy">
        <rect x="6" y="10" width="3" height="1" fill="#1C1917" />
        <rect x="7" y="11" width="1" height="1" fill="#52525B" />
        <rect x="15" y="10" width="3" height="1" fill="#1C1917" />
        <rect x="16" y="11" width="1" height="1" fill="#52525B" />
      </g>
    )
  }

  if (mood === "surprised" || mood === "falling") {
    // Wide startled O O eyes with bright white glint
    return (
      <g className="companion-eyes-surprised">
        <rect x="6" y="8" width="2" height="3" fill="#1C1917" />
        <rect x="7" y="8" width="1" height="1" fill="#FFFFFF" />
        <rect x="16" y="8" width="2" height="3" fill="#1C1917" />
        <rect x="17" y="8" width="1" height="1" fill="#FFFFFF" />
      </g>
    )
  }

  if (mood === "dizzy") {
    // Cute > < squint after high landing
    return (
      <g className="companion-eyes-dizzy">
        <rect x="6" y="8" width="1" height="1" fill="#1C1917" />
        <rect x="7" y="9" width="1" height="1" fill="#1C1917" />
        <rect x="6" y="10" width="1" height="1" fill="#1C1917" />

        <rect x="17" y="8" width="1" height="1" fill="#1C1917" />
        <rect x="16" y="9" width="1" height="1" fill="#1C1917" />
        <rect x="17" y="10" width="1" height="1" fill="#1C1917" />
      </g>
    )
  }

  // Normal / curious: crisp oval pixel eyes with natural blink + subtle gaze shift
  return (
    <g className="companion-eyes-normal">
      <rect className="companion-eye" x={7 + gx} y="9" width="1" height="2" fill="#1C1917" />
      <rect className="companion-eye" x={16 + gx} y="9" width="1" height="2" fill="#1C1917" />
    </g>
  )
}

function HelloKittySprite({ mood, gaze }) {
  const highBlush = mood === "happy" || mood === "surprised" || mood === "dizzy" || mood === "falling"
  const blushColor = highBlush ? "#FF8FAB" : "#FFD6E0"
  const pawsRaised = mood === "happy" || mood === "falling" || mood === "surprised"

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

      {/* --- Expressive Eyes, Dynamic Blush & Golden Oval Nose --- */}
      <KittyEyes mood={mood} gaze={gaze} />
      <rect x="4" y="11" width={highBlush ? "3" : "2"} height="1" fill={blushColor} />
      <rect x={highBlush ? "17" : "18"} y="11" width={highBlush ? "3" : "2"} height="1" fill={blushColor} />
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

        {/* Little white paws (lift up when excited / grabbed / falling) */}
        <g className="companion-paws">
          {pawsRaised ? (
            <>
              <rect x="4" y="15" width="2" height="1" fill="#FFFFFF" />
              <rect x="18" y="15" width="2" height="1" fill="#FFFFFF" />
            </>
          ) : (
            <>
              <rect x="5" y="17" width="1" height="1" fill="#FFFFFF" />
              <rect x="18" y="17" width="1" height="1" fill="#FFFFFF" />
            </>
          )}
        </g>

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

        {/* Independent left & right white feet for pixel walking & dangling */}
        <rect className="companion-foot-left" x="6" y="21" width="5" height="1" fill="#FFFFFF" />
        <rect className="companion-foot-right" x="13" y="21" width="5" height="1" fill="#FFFFFF" />
      </g>
    </svg>
  )
}

function EmoteOverlay({ mood, emoteBurst }) {
  if (mood === "sleepy") {
    return (
      <div className="companion-emote companion-emote-zzz" aria-hidden="true">
        <span className="zzz-1">z</span>
        <span className="zzz-2">Z</span>
      </div>
    )
  }

  if (mood === "dizzy") {
    return (
      <div className="companion-emote companion-emote-dizzy" aria-hidden="true">
        <span className="star-1">✦</span>
        <span className="star-2">✧</span>
      </div>
    )
  }

  if (mood === "surprised" || mood === "falling") {
    return (
      <div className="companion-emote companion-emote-alert" aria-hidden="true">
        <span>!</span>
      </div>
    )
  }

  if (mood === "happy") {
    return (
      <div key={emoteBurst || "happy"} className="companion-emote companion-emote-heart" aria-hidden="true">
        <span className="heart-1">♥</span>
        <span className="spark-1">✦</span>
      </div>
    )
  }

  return null
}

export function PixelCompanion({ enabled }) {
  const [phase, setPhase] = useState("idle") // idle | walk | sleep | drag | fall | hop
  const [mood, setMood] = useState("normal") // normal | curious | happy | surprised | falling | dizzy | sleepy
  const [gaze, setGaze] = useState(0)
  const [speech, setSpeech] = useState("")
  const [emoteBurst, setEmoteBurst] = useState(0)
  const [dustKey, setDustKey] = useState(0)
  const [bubbleLayout, setBubbleLayout] = useState({ pos: "above", align: "right" })

  const wrapRef = useRef(null)
  const rigRef = useRef(null)
  const shadowRef = useRef(null)

  const simRef = useRef(null)
  const rafRef = useRef(0)
  const aiTimerRef = useRef(0)
  const moodTimerRef = useRef(0)
  const speechTimerRef = useRef(0)
  const tapTimerRef = useRef(0)
  const lastTapRef = useRef(0)
  const quipIndexRef = useRef(0)
  const landQuipRef = useRef(0)
  const dragRef = useRef(null)

  if (!simRef.current) {
    const { floorY } = getBounds()
    simRef.current = {
      x: loadInitialX(),
      y: floorY,
      vx: 0,
      vy: 0,
      facing: -1,
      tilt: 0,
      sx: 1,
      sy: 1,
      phase: "idle",
      isVoluntaryHop: false,
      targetX: 0,
      walkSpeed: 56,
      peakImpact: 0,
      lastFrame: 0,
      lastInteract: Date.now(),
      idleCycles: 0,
    }
  }

  function applyVisualTransform() {
    const s = simRef.current
    const wrap = wrapRef.current
    const rig = rigRef.current
    const shadow = shadowRef.current
    const { floorY } = getBounds()

    if (wrap) {
      wrap.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`
    }
    if (rig) {
      rig.style.transform = `scaleX(${s.facing}) rotate(${s.tilt.toFixed(1)}deg) scale(${s.sx.toFixed(3)}, ${s.sy.toFixed(3)})`
    }
    if (shadow) {
      const heightAboveFloor = Math.max(0, floorY - s.y)
      const ratio = clamp(1 - heightAboveFloor / 460, 0.24, 1)
      shadow.style.transform = `translate3d(${(s.x + SPRITE_SIZE / 2).toFixed(1)}px, ${(floorY + SPRITE_SIZE - 4).toFixed(1)}px, 0) translateX(-50%) scaleX(${ratio.toFixed(3)})`
      shadow.style.opacity = (0.34 * ratio).toFixed(3)
    }
  }

  function syncBubbleLayout() {
    const s = simRef.current
    const { width } = getBounds()
    const pos = s.y < 94 ? "below" : "above"
    const align = s.x < 210 ? "left" : s.x > width - 210 ? "right" : "center"
    setBubbleLayout((prev) => (prev.pos === pos && prev.align === align ? prev : { pos, align }))
  }

  function showSpeech(text, duration = 3600) {
    syncBubbleLayout()
    setSpeech(text)
    clearTimeout(speechTimerRef.current)
    speechTimerRef.current = setTimeout(() => setSpeech(""), duration)
  }

  function setTemporaryMood(nextMood, ms, fallbackMood = "normal") {
    setMood(nextMood)
    clearTimeout(moodTimerRef.current)
    if (ms > 0) {
      moodTimerRef.current = setTimeout(() => {
        if (simRef.current.phase === "idle" || simRef.current.phase === "walk") {
          setMood(fallbackMood)
        }
      }, ms)
    }
  }

  function stopLoop() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
  }

  function clearAiTimer() {
    clearTimeout(aiTimerRef.current)
    aiTimerRef.current = 0
  }

  function scheduleNextDecision(delayMs) {
    clearAiTimer()
    if (!enabled) return
    const wait = delayMs ?? (2200 + Math.random() * 3200)
    aiTimerRef.current = setTimeout(() => {
      const s = simRef.current
      if (s.phase !== "idle" && s.phase !== "sleep") return
      if (isMotionReduced()) {
        scheduleNextDecision(6000)
        return
      }

      const now = Date.now()
      const quietMs = now - s.lastInteract

      // Quiet-idle dozing (Obsidian Prism sleep cycle)
      if (s.phase === "idle" && quietMs > 18000 && s.idleCycles >= 2 && Math.random() < 0.45) {
        s.phase = "sleep"
        s.sx = 1.04
        s.sy = 0.94
        s.tilt = 0
        setPhase("sleep")
        setMood("sleepy")
        setGaze(0)
        applyVisualTransform()
        scheduleNextDecision(9000 + Math.random() * 7000)
        return
      }

      // Wake up gently from sleep occasionally
      if (s.phase === "sleep") {
        s.phase = "idle"
        s.sx = 1
        s.sy = 1
        s.idleCycles = 0
        setPhase("idle")
        setMood("normal")
        applyVisualTransform()
        scheduleNextDecision(1800 + Math.random() * 2000)
        return
      }

      const roll = Math.random()
      const { minX, maxX, width } = getBounds()
      const roamMinX = width >= 1024 ? Math.min(maxX - 80, Math.max(minX, 240)) : minX
      const span = maxX - roamMinX

      if (roll < 0.62 && span > 90) {
        // Autonomous stroll along the open workspace floor
        let target = s.x + (Math.random() < 0.5 ? -1 : 1) * (110 + Math.random() * Math.min(340, span * 0.55))
        if (target < roamMinX + 12 || target > maxX - 12) {
          // Turn inward when near edges
          target = s.x < (roamMinX + maxX) / 2
            ? clamp(Math.max(s.x, roamMinX) + 140 + Math.random() * 240, roamMinX, maxX)
            : clamp(s.x - 140 - Math.random() * 240, roamMinX, maxX)
        }
        target = clamp(target, roamMinX, maxX)
        if (Math.abs(target - s.x) > 36) {
          s.phase = "walk"
          s.targetX = target
          s.walkSpeed = 48 + Math.random() * 26
          s.facing = target >= s.x ? 1 : -1
          s.idleCycles += 1
          setPhase("walk")
          setMood(Math.random() < 0.2 ? "happy" : "normal")
          setGaze(1)
          startLoop()
          return
        }
      }

      if (roll < 0.78) {
        // Curious look around (flip facing + brief gaze)
        s.facing = Math.random() < 0.5 ? -1 : 1
        s.idleCycles += 1
        setMood("curious")
        setGaze(1)
        applyVisualTransform()
        setTemporaryMood("normal", 1400)
        scheduleNextDecision(2000 + Math.random() * 2600)
        return
      }

      if (roll < 0.90) {
        // Playful mini hop in place
        s.phase = "fall"
        s.isVoluntaryHop = true
        s.vy = -(380 + Math.random() * 140)
        s.vx = (Math.random() - 0.5) * 110
        s.facing = s.vx >= 0 ? 1 : -1
        s.peakImpact = 0
        s.idleCycles += 1
        setPhase("hop")
        setMood("happy")
        setEmoteBurst((n) => n + 1)
        startLoop()
        return
      }

      // Brief calm pause
      s.idleCycles += 1
      setGaze(0)
      scheduleNextDecision(2200 + Math.random() * 2600)
    }, wait)
  }

  function startLoop() {
    if (rafRef.current) return
    simRef.current.lastFrame = performance.now()
    rafRef.current = requestAnimationFrame(stepPhysics)
  }

  function settleOnFloor(wasHighDrop) {
    const s = simRef.current
    const { floorY } = getBounds()
    s.y = floorY
    s.vx = 0
    s.vy = 0
    s.tilt = 0
    s.sx = 1
    s.sy = 1
    s.phase = "idle"
    s.peakImpact = 0
    saveFloorX(s.x)
    setPhase("idle")
    setGaze(0)
    applyVisualTransform()
    syncBubbleLayout()
    stopLoop()

    if (wasHighDrop) {
      setTemporaryMood("dizzy", 1150, "normal")
      const line = LAND_QUIPS[landQuipRef.current % LAND_QUIPS.length]
      landQuipRef.current += 1
      showSpeech(line, 2800)
      setTimeout(() => {
        if (simRef.current.phase === "idle") {
          setEmoteBurst((n) => n + 1)
          setTemporaryMood("happy", 900, "normal")
        }
      }, 1180)
    } else {
      setTemporaryMood("happy", 850, "normal")
    }

    scheduleNextDecision(2400 + Math.random() * 2600)
  }

  function stepPhysics(now) {
    const s = simRef.current
    const dt = Math.min(0.036, Math.max(0.004, (now - s.lastFrame) / 1000))
    s.lastFrame = now
    const { minX, maxX, floorY } = getBounds()

    if (s.phase === "walk") {
      const dist = s.targetX - s.x
      const step = s.walkSpeed * dt
      if (Math.abs(dist) <= step + 1) {
        s.x = s.targetX
        s.y = floorY
        s.tilt = 0
        s.sx = 1
        s.sy = 1
        s.phase = "idle"
        saveFloorX(s.x)
        setPhase("idle")
        setMood("normal")
        setGaze(0)
        applyVisualTransform()
        syncBubbleLayout()
        stopLoop()
        scheduleNextDecision(2000 + Math.random() * 3200)
        return
      }
      s.facing = dist >= 0 ? 1 : -1
      s.x = clamp(s.x + Math.sign(dist) * step, minX, maxX)
      s.y = floorY
      // Subtle forward walking lean
      s.tilt = 3.2
      s.sx = 1
      s.sy = 1
      applyVisualTransform()
      rafRef.current = requestAnimationFrame(stepPhysics)
      return
    }

    if (s.phase === "fall") {
      s.vy = clamp(s.vy + GRAVITY * dt, -MAX_VY, MAX_VY)
      s.vx = clamp(s.vx * Math.pow(0.84, dt), -MAX_VX, MAX_VX)
      s.x += s.vx * dt
      s.y += s.vy * dt

      // Wall bounce
      if (s.x < minX) {
        s.x = minX
        s.vx = Math.abs(s.vx) * WALL_BOUNCE
        s.facing = 1
        if (Math.abs(s.vx) > 120) setMood("surprised")
      } else if (s.x > maxX) {
        s.x = maxX
        s.vx = -Math.abs(s.vx) * WALL_BOUNCE
        s.facing = -1
        if (Math.abs(s.vx) > 120) setMood("surprised")
      }

      // Ceiling bounce
      if (s.y < TOP_MARGIN) {
        s.y = TOP_MARGIN
        s.vy = Math.abs(s.vy) * CEILING_BOUNCE
      }

      // Air squash & stretch + velocity tilt
      if (s.y < floorY) {
        const stretch = clamp(Math.abs(s.vy) / 2600, 0, 0.14)
        s.sx = 1 - stretch * 0.65
        s.sy = 1 + stretch
        s.tilt = clamp((s.vx * s.facing) * 0.022, -20, 20)
        if (!s.isVoluntaryHop && s.vy > 260 && s.y < floorY - 30) {
          setMood("falling")
        }
      } else {
        // Floor impact!
        s.y = floorY
        const impact = Math.abs(s.vy)
        if (impact > s.peakImpact) s.peakImpact = impact

        if (impact > 185) {
          s.vy = -impact * (s.isVoluntaryHop ? 0.32 : FLOOR_BOUNCE)
          s.vx *= s.isVoluntaryHop ? 0.55 : 0.72
          // Impact squash frame
          const squash = clamp(impact / 2200, 0.08, 0.24)
          s.sx = 1 + squash
          s.sy = 1 - squash * 0.85
          s.tilt = 0
          setDustKey((k) => k + 1)
          if (!s.isVoluntaryHop && impact > 420) setMood("surprised")
        } else {
          // Ground slide friction until resting
          s.vy = 0
          s.vx *= Math.pow(0.015, dt)
          s.sx += (1 - s.sx) * Math.min(1, dt * 16)
          s.sy += (1 - s.sy) * Math.min(1, dt * 16)
          s.tilt += (0 - s.tilt) * Math.min(1, dt * 16)

          if (Math.abs(s.vx) < 16) {
            const wasHardDrop = !s.isVoluntaryHop && s.peakImpact > 740
            s.isVoluntaryHop = false
            settleOnFloor(wasHardDrop)
            return
          }
        }
      }

      applyVisualTransform()
      rafRef.current = requestAnimationFrame(stepPhysics)
      return
    }

    stopLoop()
  }

  // Mount / enable lifecycle, resize clamping, and subtle nearby mouse gaze
  useEffect(() => {
    if (!enabled) {
      stopLoop()
      clearAiTimer()
      return undefined
    }

    const s = simRef.current
    const { minX, maxX, floorY } = getBounds()
    s.x = clamp(s.x, minX, maxX)
    s.y = floorY
    s.phase = "idle"
    applyVisualTransform()
    syncBubbleLayout()
    scheduleNextDecision(1800 + Math.random() * 1600)

    const onResize = () => {
      const b = getBounds()
      s.x = clamp(s.x, b.minX, b.maxX)
      if (s.phase !== "drag" && s.phase !== "fall") {
        s.y = b.floorY
      } else {
        s.y = clamp(s.y, TOP_MARGIN, b.floorY)
      }
      applyVisualTransform()
      syncBubbleLayout()
    }

    let lastGazeTs = 0
    const onPointerMoveWindow = (event) => {
      if (s.phase !== "idle") return
      const now = performance.now()
      if (now - lastGazeTs < 140) return
      lastGazeTs = now
      const cx = s.x + SPRITE_SIZE / 2
      const cy = s.y + SPRITE_SIZE / 2
      const dx = event.clientX - cx
      const dy = event.clientY - cy
      if (Math.hypot(dx, dy) < 220) {
        const nextFacing = dx >= 0 ? 1 : -1
        if (nextFacing !== s.facing) {
          s.facing = nextFacing
          applyVisualTransform()
        }
        const nextGaze = Math.abs(dx) < 22 ? 0 : 1
        setGaze((prev) => (prev === nextGaze ? prev : nextGaze))
      }
    }

    window.addEventListener("resize", onResize, { passive: true })
    window.addEventListener("pointermove", onPointerMoveWindow, { passive: true })

    return () => {
      stopLoop()
      clearAiTimer()
      clearTimeout(moodTimerRef.current)
      clearTimeout(speechTimerRef.current)
      clearTimeout(tapTimerRef.current)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("pointermove", onPointerMoveWindow)
    }
  }, [enabled])

  if (!enabled) return null

  function leapHome() {
    const s = simRef.current
    const { minX, maxX, floorY } = getBounds()
    const homeX = Math.max(minX, maxX - 8)
    s.lastInteract = Date.now()
    s.idleCycles = 0
    s.sx = 1
    s.sy = 1
    saveFloorX(null)
    clearAiTimer()
    clearTimeout(tapTimerRef.current)
    setEmoteBurst((n) => n + 1)

    if (isMotionReduced() || Math.abs(homeX - s.x) < 20) {
      s.x = homeX
      s.y = floorY
      settleOnFloor(false)
      showSpeech("回到右下角小窝啦 🎀")
      return
    }

    // Parabolic leap right back to the bottom-right corner
    const dx = homeX - s.x
    const launchVy = -680
    const flightSec = (2 * Math.abs(launchVy)) / GRAVITY
    s.phase = "fall"
    s.isVoluntaryHop = true
    s.vy = launchVy
    s.vx = clamp(dx / Math.max(0.45, flightSec), -1100, 1100)
    s.facing = dx >= 0 ? 1 : -1
    s.peakImpact = 0
    setPhase("hop")
    setMood("happy")
    startLoop()
    showSpeech("跳回右下角小窝啦 🎀")
  }

  function triggerPoke({ immediateHop = false } = {}) {
    const s = simRef.current
    s.lastInteract = Date.now()
    s.idleCycles = 0
    s.sx = 1
    s.sy = 1
    clearAiTimer()
    stopLoop()
    if (s.phase === "walk" || s.phase === "sleep") {
      s.phase = "idle"
      setPhase("idle")
      applyVisualTransform()
    }

    // Immediate joyful facial feedback without moving out from under a potential 2nd click
    setMood("happy")
    setEmoteBurst((n) => n + 1)

    const runHopAndQuip = () => {
      const next = QUIPS[quipIndexRef.current % QUIPS.length]
      quipIndexRef.current += 1
      showSpeech(next)

      if (!isMotionReduced()) {
        s.phase = "fall"
        s.isVoluntaryHop = true
        s.vy = -440
        s.vx = 0
        s.peakImpact = 0
        setPhase("hop")
        setMood("happy")
        startLoop()
      } else {
        setTemporaryMood("happy", 1200, "normal")
        scheduleNextDecision(3200)
      }
    }

    clearTimeout(tapTimerRef.current)
    if (immediateHop) {
      runHopAndQuip()
    } else {
      tapTimerRef.current = setTimeout(runHopAndQuip, 230)
    }
  }

  function handlePointerDown(event) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const s = simRef.current
    s.lastInteract = Date.now()
    s.idleCycles = 0

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: s.x,
      originY: s.y,
      moved: false,
      samples: [{ x: event.clientX, y: event.clientY, t: performance.now() }],
    }
  }

  function handlePointerMove(event) {
    const d = dragRef.current
    if (!d || d.pointerId !== event.pointerId) return
    const dx = event.clientX - d.startX
    const dy = event.clientY - d.startY
    const s = simRef.current

    if (!d.moved && Math.hypot(dx, dy) >= 5) {
      d.moved = true
      stopLoop()
      clearAiTimer()
      clearTimeout(moodTimerRef.current)
      clearTimeout(tapTimerRef.current)
      lastTapRef.current = 0
      s.phase = "drag"
      s.isVoluntaryHop = false
      s.vx = 0
      s.vy = 0
      s.sx = 1.04
      s.sy = 1.06
      setPhase("drag")
      setMood("surprised")
      setSpeech("")
    }

    if (!d.moved) return

    const now = performance.now()
    d.samples.push({ x: event.clientX, y: event.clientY, t: now })
    while (d.samples.length > 6 || (d.samples.length > 2 && now - d.samples[0].t > 95)) {
      d.samples.shift()
    }

    const first = d.samples[0]
    const dtSec = Math.max(0.012, (now - first.t) / 1000)
    const instVx = (event.clientX - first.x) / dtSec
    const { minX, maxX, floorY } = getBounds()

    s.x = clamp(d.originX + dx, minX, maxX)
    s.y = clamp(d.originY + dy, TOP_MARGIN, floorY)
    if (Math.abs(instVx) > 65) {
      s.facing = instVx > 0 ? 1 : -1
    }
    s.tilt = clamp((instVx * s.facing) * 0.028, -22, 22)
    applyVisualTransform()
  }

  function finishDrag(event, cancelled = false) {
    const d = dragRef.current
    if (!d || d.pointerId !== event.pointerId) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    const s = simRef.current
    s.lastInteract = Date.now()

    if (!d.moved) {
      if (!cancelled) {
        const now = performance.now()
        if (now - lastTapRef.current < 340) {
          lastTapRef.current = 0
          leapHome()
        } else {
          lastTapRef.current = now
          triggerPoke({ immediateHop: false })
        }
      }
      return
    }

    // Compute release throw velocity from recent pointer samples
    const now = performance.now()
    const samples = d.samples
    let vx = 0
    let vy = 0
    if (!cancelled && samples.length >= 2) {
      const last = samples[samples.length - 1]
      const older = samples[0]
      const dtSec = Math.max(0.016, (now - older.t) / 1000)
      if (now - last.t < 90) {
        vx = clamp((last.x - older.x) / dtSec, -MAX_VX, MAX_VX)
        vy = clamp((last.y - older.y) / dtSec, -MAX_VY, MAX_VY)
      }
    }

    const { floorY } = getBounds()
    if (isMotionReduced()) {
      s.y = floorY
      settleOnFloor(false)
      return
    }

    // Release into real gravity free-fall & bounce physics!
    s.phase = "fall"
    s.isVoluntaryHop = false
    s.vx = vx
    s.vy = Math.abs(vy) < 40 && s.y < floorY - 6 ? 60 : vy
    s.peakImpact = 0
    setPhase("fall")
    setMood(s.y < floorY - 40 ? "falling" : "surprised")
    startLoop()
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      triggerPoke({ immediateHop: true })
    }
  }

  return (
    <>
      <div ref={shadowRef} className="companion-floor-shadow" aria-hidden="true" />
      <div
        ref={wrapRef}
        className="prism-companion"
        data-phase={phase}
        data-mood={mood}
        data-bubble-pos={bubbleLayout.pos}
        data-bubble-align={bubbleLayout.align}
      >
        {speech && phase !== "drag" && (
          <div className="companion-bubble" role="status" aria-live="polite">
            {speech}
          </div>
        )}
        <EmoteOverlay mood={mood} emoteBurst={emoteBurst} />
        {dustKey > 0 && (
          <div key={dustKey} className="companion-dust" aria-hidden="true">
            <span className="dust-l" />
            <span className="dust-r" />
          </div>
        )}
        <button
          type="button"
          className="companion-trigger"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          onKeyDown={handleKeyDown}
          aria-label="Hello Kitty 像素宠物"
        >
          <span ref={rigRef} className="companion-rig">
            <HelloKittySprite mood={mood} gaze={gaze} />
          </span>
        </button>
      </div>
    </>
  )
}
