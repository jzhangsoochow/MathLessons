/**
 * Lightweight pointer-proximity spectral prism rim controller.
 * - Single delegated pointermove listener on document
 * - Zero resident requestAnimationFrame loop (schedules at most 1 frame per pointer move)
 * - Automatically disabled on touch devices, reduced-motion, or ambient=0
 */

const PROXIMITY_PX = 240

export function mountPrismRim() {
  if (typeof window === "undefined" || typeof matchMedia !== "function") return () => {}
  if (matchMedia("(hover: none)").matches) return () => {}

  const reducedMotionQuery = matchMedia("(prefers-reduced-motion: reduce)")
  const activeNodes = new Set()
  let rafId = 0
  let pointerX = -9999
  let pointerY = -9999

  function isDisabled() {
    const { prismAmbient, prismMotion } = document.documentElement.dataset
    return reducedMotionQuery.matches || prismAmbient === "0" || prismMotion === "off"
  }

  function clearAll() {
    for (const node of activeNodes) {
      node.style.setProperty("--rim-active", "0")
    }
    activeNodes.clear()
  }

  function flush() {
    rafId = 0
    if (isDisabled()) {
      clearAll()
      return
    }

    const targets = document.querySelectorAll("[data-prism-rim]")
    const nextActive = new Set()

    for (const node of targets) {
      const rect = node.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue

      const nearX = pointerX >= rect.left - PROXIMITY_PX && pointerX <= rect.right + PROXIMITY_PX
      const nearY = pointerY >= rect.top - PROXIMITY_PX && pointerY <= rect.bottom + PROXIMITY_PX

      if (nearX && nearY) {
        const localX = pointerX - rect.left
        const localY = pointerY - rect.top
        const dx = Math.max(rect.left - pointerX, 0, pointerX - rect.right)
        const dy = Math.max(rect.top - pointerY, 0, pointerY - rect.bottom)
        const dist = Math.hypot(dx, dy)
        const strength = Math.max(0, 1 - dist / PROXIMITY_PX)

        node.style.setProperty("--prism-px", `${Math.round(localX)}px`)
        node.style.setProperty("--prism-py", `${Math.round(localY)}px`)
        node.style.setProperty("--rim-active", strength.toFixed(3))
        nextActive.add(node)
      }
    }

    for (const node of activeNodes) {
      if (!nextActive.has(node)) {
        node.style.setProperty("--rim-active", "0")
      }
    }
    activeNodes.clear()
    for (const node of nextActive) activeNodes.add(node)
  }

  function onPointerMove(event) {
    if (event.pointerType === "touch") return
    if (isDisabled()) {
      if (activeNodes.size) clearAll()
      return
    }
    pointerX = event.clientX
    pointerY = event.clientY
    if (!rafId) rafId = requestAnimationFrame(flush)
  }

  function onPointerLeave() {
    pointerX = -9999
    pointerY = -9999
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    clearAll()
  }

  document.addEventListener("pointermove", onPointerMove, { passive: true })
  document.addEventListener("pointerleave", onPointerLeave, { passive: true })
  window.addEventListener("blur", onPointerLeave, { passive: true })

  return () => {
    document.removeEventListener("pointermove", onPointerMove)
    document.removeEventListener("pointerleave", onPointerLeave)
    window.removeEventListener("blur", onPointerLeave)
    if (rafId) cancelAnimationFrame(rafId)
    clearAll()
  }
}
