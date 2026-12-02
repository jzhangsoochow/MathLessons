import { useEffect, useRef } from "react"

/**
 * Authentic Obsidian Prism optical ASCII-ripple, skimmer-wake & prismatic cursor-aura engine.
 * Faithful port of RMvdesi/obsidian-prism (ripple-core.js + home-ripple-host.js):
 * - Pointer move (slow): swirling 4-color prismatic cursor aura (230px, 0.6 rev/s, 180ms ramp-in,
 *   750ms hold, 450ms fade-out) + live 2Hz ASCII shimmer & subtle 3-lobe nebula illumination
 * - Pointer sweep (swift, >= 220px/s): gossamer water-skimmer micro-wake trail (`skimmer()`)
 *   with localized short wake reach — never fires a full-screen shockwave
 * - Pointer click (`pointerdown`): full-reach turbulent 2D wave-equation PDE shockwave (`disturb()`)
 * - WebGL2 GPU shader renderer with 2D pixel-atlas fallback; sleeps cleanly at 0fps when settled
 * - Hides when ambient === "0"; paints static snapshot when motion === "off" or reduced-motion
 */

const M = Math
const TAU = M.PI * 2
const DIGITS = "0123456789"
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
const GLYPHS = DIGITS + LETTERS
const IDLE_MS = 1200

const RIPPLE = {
  fontSize: 10,
  cellWidth: 7,
  cellHeight: 15,
  changeRate: 2,
  digitRatio: 0.3,
  cloudScale: 100,
  cloudCoverage: 1,
  cloudSoftness: 0.1,
  cloudDrift: 8,
  idleAlphaLight: 0.172,
  idleAlphaDark: 0.135,
  speedNear: 1100,
  speedFar: 80,
  speedFalloff: 240,
  damping: 1,
  borderCells: 6,
  turbulence: 0.45,
  turbulenceScale: 180,
  sourceFrequency: 6,
  sourceRadius: 36,
  sourceAmplitude: 1.4,
  waveGain: 3.5,
  glowDecay: 1.2,
  glowAlpha: 0.3,
  waveAlpha: 0.85,
  patchScale: 60,
  patchFloor: 0.3,
  edgeFeather: 0.05,
  breathPeriod: 10.5,
  breathDepth: 0.24,
  breathScale: 280,
  lightAlphaScale: 0.72,
  lightInkCool: [74, 90, 118],
  lightWaveCool: [37, 99, 235],
  lightCoolMix: 0.68,
  waveAlphaCap: 0.7,
  injectSoftness: 0.8,
  injectLoadDecay: 0.9,
  heightKnee: 0.9,
  heightCap: 1.6,
  auraRadius: 230,
  auraTint: 0.48,
  auraLift: 0.78,
  prismTint: 0.68,
  prismCap: 0.74,
  prismBands: 3,
  prismSlopeScale: 60,
  prismThreshold: 0.2,
  nebulaTint: 0.58,
  nebulaLift: 1.08,
  nebulaPeriods: [8.4, 10.8, 12.8],
}

const NEBULA_PHASES = [0.35, 2.45, 4.55]
const NEBULA_ANGLES = [2.85, 0.52, 4.62]
const NEBULA_HUES = [0.04, 0.54, 0.8]

const WAVE_STEP = 1 / 600
const MAX_ADVANCE = 0.05
const REST_HEIGHT = 0.003
const COVERAGE_TO_THRESHOLD = 0.39
const INVISIBLE_ALPHA = 0.01
const PRISM_LEVELS = 7
const HUE_LEVELS = 32
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1

const TANH_LUT = new Float32Array(513)
for (let i = 0; i < 513; i++) TANH_LUT[i] = M.tanh(i * 0.01)
const fTanh = (x) => {
  const a = x < 0 ? -x : x
  const v = a >= 5.12 ? 1 : TANH_LUT[(a * 100 + 0.5) | 0]
  return x < 0 ? -v : v
}

const GLYPH_SPECTRA_DARK = {
  0: [[66, 133, 244], [155, 114, 203], [234, 67, 53], [251, 188, 4]],
  1: [[148, 74, 52], [217, 119, 87], [238, 155, 122], [246, 189, 96]],
  2: [[27, 73, 178], [49, 134, 255], [92, 198, 252], [140, 224, 255]],
  3: [[91, 33, 182], [139, 92, 246], [165, 138, 248], [221, 214, 254]],
  4: [[146, 64, 14], [217, 119, 6], [242, 184, 75], [253, 230, 138]],
  5: [[100, 116, 139], [148, 163, 184], [203, 213, 225], [241, 245, 249]],
}

const GLYPH_SPECTRA_LIGHT = {
  0: [[37, 99, 235], [124, 58, 237], [234, 67, 53], [217, 119, 6]],
  1: [[154, 52, 18], [194, 89, 52], [217, 119, 87], [217, 119, 6]],
  2: [[29, 78, 216], [37, 99, 235], [2, 132, 199], [56, 189, 248]],
  3: [[76, 29, 149], [109, 40, 217], [124, 58, 237], [147, 51, 234]],
  4: [[120, 53, 15], [180, 83, 9], [217, 119, 6], [234, 88, 12]],
  5: [[30, 41, 59], [51, 65, 85], [71, 85, 105], [100, 116, 139]],
}

function hash2(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0
  h = M.imul(h ^ (h >>> 13), 1274126177) | 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function valueNoise(x, y) {
  const x0 = M.floor(x)
  const y0 = M.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const top = hash2(x0, y0) + (hash2(x0 + 1, y0) - hash2(x0, y0)) * sx
  const bot = hash2(x0, y0 + 1) + (hash2(x0 + 1, y0 + 1) - hash2(x0, y0 + 1)) * sx
  return top + (bot - top) * sy
}

function fractalNoise(x, y) {
  return (
    valueNoise(x, y) * 4 +
    valueNoise(x * 2.1 + 7, y * 2.1 + 3) * 2 +
    valueNoise(x * 4.3 + 13, y * 4.3 + 11)
  ) / 7
}

function smooth(v) {
  const c = M.max(0, M.min(1, v))
  return c * c * (3 - 2 * c)
}

function glyphIndex(col, row, tick) {
  const digit = hash2(col * 7 + tick * 13, row * 11 + tick * 3) < RIPPLE.digitRatio
  const pick = hash2(col * 131 + tick, row * 197 + tick * 7)
  return digit ? M.floor(pick * DIGITS.length) : DIGITS.length + M.floor(pick * LETTERS.length)
}

function cloudClear(x, y) {
  const n = fractalNoise(x / RIPPLE.cloudScale, y / RIPPLE.cloudScale)
  const th = 0.5 + (RIPPLE.cloudCoverage - 0.5) * COVERAGE_TO_THRESHOLD
  const c = smooth((n - th + RIPPLE.cloudSoftness) / (2 * RIPPLE.cloudSoftness))
  return 0.22 + 0.78 * c
}

function patchClear(x, y) {
  const n = fractalNoise(x / RIPPLE.patchScale + 31, y / RIPPLE.patchScale + 17)
  return RIPPLE.patchFloor + (1 - RIPPLE.patchFloor) * smooth((n - 0.35) / 0.3)
}

function resolveSpectrumCode(dark, palette, accent) {
  if (accent === "cobalt") return 2
  if (accent === "iris") return 3
  if (accent === "amber") return 4
  if (accent === "mono") return 5
  if (palette === "warm") return 1
  return dark ? 5 : 0
}

function getSpectrumStops(dark, specCode) {
  const bank = dark ? GLYPH_SPECTRA_DARK : GLYPH_SPECTRA_LIGHT
  return bank[specCode] || bank[0]
}

function spectrumRgb(t, out, dark, specCode) {
  const stops = getSpectrumStops(dark, specCode)
  const f = (t - M.floor(t)) * 4
  const i = M.min(3, M.floor(f))
  const u = f - i
  const a = stops[i]
  const b = stops[(i + 1) & 3]
  out[0] = a[0] + (b[0] - a[0]) * u
  out[1] = a[1] + (b[1] - a[1]) * u
  out[2] = a[2] + (b[2] - a[2]) * u
  return out
}

function computeNebulaLobes(seconds, width, height, still, out) {
  const t = still ? 2.4 : seconds
  const w = M.max(1, width)
  const h = M.max(1, height)
  const diag = M.sqrt(w * w + h * h)
  const periods = RIPPLE.nebulaPeriods
  for (let i = 0; i < 3; i++) {
    const period = periods[i]
    const rawSin = 0.5 + 0.5 * M.sin((TAU * t) / period + NEBULA_PHASES[i])
    const env = rawSin * rawSin * (3 - 2 * rawSin)
    const strength = still ? 0.28 : 0.04 + 0.96 * M.pow(env, 1.3)
    const dir = i === 1 ? -1 : 1
    const ang = NEBULA_ANGLES[i] + 0.52 * M.sin(t * (0.13 + i * 0.023) + i * 1.7) + dir * t * (0.045 + i * 0.006)
    const ringR = 0.34 + 0.045 * M.cos(t * (0.11 + i * 0.019) + i * 1.1)
    const lobe = out[i]
    lobe.x = (0.5 + ringR * 1.06 * M.cos(ang)) * w
    lobe.y = (0.5 + ringR * 0.92 * M.sin(ang)) * h
    lobe.radius = diag * (0.29 + 0.06 * strength)
    lobe.strength = strength
    const hue = NEBULA_HUES[i] + 0.14 * M.sin(t * 0.09 + i * 2.1)
    lobe.hue = hue - M.floor(hue)
  }
  return out
}

function resolveThemeColors(theme, palette, accent) {
  const dark = theme === "dark"
  const warm = palette === "warm"
  const specCode = resolveSpectrumCode(dark, palette, accent)
  const rawInk = dark
    ? (warm ? [180, 174, 162] : [146, 148, 156])
    : (warm ? [102, 92, 78] : [85, 102, 130])
  const rawWave = dark
    ? (warm ? [217, 119, 87] : [214, 218, 228])
    : (warm ? [194, 89, 52] : [37, 99, 235])

  const useCoolLightMix = !dark && (specCode === 0 || specCode === 2)
  const mix = useCoolLightMix ? RIPPLE.lightCoolMix : 0
  const ink = [0, 0, 0]
  const wave = [0, 0, 0]
  for (let i = 0; i < 3; i++) {
    ink[i] = M.round(rawInk[i] + (RIPPLE.lightInkCool[i] - rawInk[i]) * mix)
    wave[i] = M.round(rawWave[i] + (RIPPLE.lightWaveCool[i] - rawWave[i]) * mix * 0.65)
  }
  return { dark, specCode, ink, wave }
}

/** Faithful Obsidian Prism 2D turbulent wave-equation PDE with disturb (click) + skimmer (mouse sweep) */
function createWaveField(columns, rows) {
  const cells = columns * rows
  const height = new Float32Array(cells)
  const velocity = new Float32Array(cells)
  const speedSquared = new Float32Array(cells)
  const speedFactor = new Float32Array(cells)
  const damping = new Float32Array(cells)
  const seed = M.random() * 1000
  const { cellWidth, cellHeight } = RIPPLE
  const invW2 = 1 / (cellWidth * cellWidth)
  const invH2 = 1 / (cellHeight * cellHeight)
  const loadDecay = M.exp(-WAVE_STEP / RIPPLE.injectLoadDecay)
  const wakeLoadDecay = M.exp(-WAVE_STEP / 0.2)
  const knee = RIPPLE.heightKnee
  const span = M.max(0.01, RIPPLE.heightCap - RIPPLE.heightKnee)
  const sources = []
  let moving = false
  let behind = 0
  let load = 0
  let wakeLoad = 0
  let baseSpeedPrimed = false
  let actC0 = columns
  let actC1 = -1
  let actR0 = rows
  let actR1 = -1
  let rExp = new Float64Array(32)
  let cExp = new Float64Array(64)

  const setCell = (cell, col, row, noise) => {
    speedFactor[cell] = M.min(1.4, M.max(0.3, 1 + RIPPLE.turbulence * (noise - 0.5) * 3.2))
    const edge = M.min(col, row, columns - 1 - col, rows - 1 - row)
    const border = M.max(0, 1 - edge / RIPPLE.borderCells)
    damping[cell] = RIPPLE.damping + border * border * 12
  }

  if (columns >= 32 && rows >= 16) {
    const gCols = M.ceil(columns / 2) + 1
    const gRows = M.ceil(rows / 2) + 1
    const coarse = new Float32Array(gCols * gRows)
    for (let gr = 0; gr < gRows; gr++) {
      const r = M.min(rows - 1, gr * 2)
      const ny = (r * cellHeight) / RIPPLE.turbulenceScale + seed
      for (let gc = 0; gc < gCols; gc++) {
        const c = M.min(columns - 1, gc * 2)
        coarse[gr * gCols + gc] = fractalNoise((c * cellWidth) / RIPPLE.turbulenceScale + seed, ny)
      }
    }
    for (let row = 0; row < rows; row++) {
      const gr = row >> 1
      const ty = (row & 1) * 0.5
      const rowOff0 = gr * gCols
      const rowOff1 = M.min(gRows - 1, gr + 1) * gCols
      for (let col = 0; col < columns; col++) {
        const gc = col >> 1
        const gc1 = M.min(gCols - 1, gc + 1)
        const tx = (col & 1) * 0.5
        const n0 = coarse[rowOff0 + gc] + (coarse[rowOff0 + gc1] - coarse[rowOff0 + gc]) * tx
        const n1 = coarse[rowOff1 + gc] + (coarse[rowOff1 + gc1] - coarse[rowOff1 + gc]) * tx
        setCell(row * columns + col, col, row, n0 + (n1 - n0) * ty)
      }
    }
  } else {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        setCell(
          row * columns + col,
          col,
          row,
          fractalNoise((col * cellWidth) / RIPPLE.turbulenceScale + seed, (row * cellHeight) / RIPPLE.turbulenceScale + seed)
        )
      }
    }
  }

  function primeFarBaseline() {
    if (baseSpeedPrimed) return
    const far = RIPPLE.speedFar
    for (let i = 0; i < cells; i++) {
      const s = far * speedFactor[i]
      const sq = s * s
      if (sq > speedSquared[i]) speedSquared[i] = sq
    }
    baseSpeedPrimed = true
  }

  function boostSpeeds(column, row, reachPx, boost, falloff) {
    primeFarBaseline()
    const maxSq = reachPx * reachPx
    const rC = M.ceil(reachPx / cellWidth)
    const rR = M.ceil(reachPx / cellHeight)
    const r0 = M.max(0, row - rR)
    const r1 = M.min(rows - 1, row + rR)
    const c0 = M.max(0, column - rC)
    const c1 = M.min(columns - 1, column + rC)
    for (let r = r0; r <= r1; r++) {
      const dy = (r - row) * cellHeight
      const dy2 = dy * dy
      const rB = r * columns
      for (let c = c0; c <= c1; c++) {
        const dx = (c - column) * cellWidth
        const d2 = dx * dx + dy2
        if (d2 > maxSq) continue
        const cell = rB + c
        const sp = (RIPPLE.speedFar + boost * M.exp(-M.sqrt(d2) / falloff)) * speedFactor[cell]
        const sq = sp * sp
        if (sq > speedSquared[cell]) speedSquared[cell] = sq
      }
    }
  }

  const raiseSpeeds = (c, r) => boostSpeeds(c, r, RIPPLE.speedFalloff * 4.6, RIPPLE.speedNear - RIPPLE.speedFar, RIPPLE.speedFalloff)
  const raiseWakeSpeeds = (c, r, sn) =>
    boostSpeeds(c, r, RIPPLE.speedFalloff * 0.75, (RIPPLE.speedNear - RIPPLE.speedFar) * (0.19 + 0.19 * sn), RIPPLE.speedFalloff * 0.62)
  const softGain = (k, ld) => {
    const n = 1 + ld
    return M.tanh(k * n) / (M.tanh(k) * n)
  }
  const injectGain = () => softGain(RIPPLE.injectSoftness, load)
  const skimmerGain = () => softGain(0.85, wakeLoad)

  function drive() {
    let keep = 0
    for (let s = 0; s < sources.length; s++) {
      const src = sources[s]
      const envelope = M.sin((M.PI * src.time) / src.duration)
      const rate = M.cos(TAU * src.frequency * src.time) * TAU * RIPPLE.sourceFrequency
      const radius = RIPPLE.sourceRadius * src.radiusScale
      const inv2r2 = 1 / (2 * radius * radius)
      const gain = RIPPLE.sourceAmplitude * src.amplitudeScale * envelope * rate * WAVE_STEP
      const reachCols = M.ceil((radius * 3) / cellWidth)
      const reachRows = M.ceil((radius * 3) / cellHeight)
      const r0 = M.max(0, src.row - reachRows)
      const r1 = M.min(rows - 1, src.row + reachRows)
      const c0 = M.max(0, src.column - reachCols)
      const c1 = M.min(columns - 1, src.column + reachCols)
      if (r0 < actR0) actR0 = r0
      if (r1 > actR1) actR1 = r1
      if (c0 < actC0) actC0 = c0
      if (c1 > actC1) actC1 = c1
      const rL = r1 - r0 + 1
      const cL = c1 - c0 + 1
      if (rL > rExp.length) rExp = new Float64Array(rL)
      if (cL > cExp.length) cExp = new Float64Array(cL)
      for (let r = r0; r <= r1; r++) {
        const dy = (r - src.row) * cellHeight
        rExp[r - r0] = M.exp(-(dy * dy) * inv2r2)
      }
      for (let c = c0; c <= c1; c++) {
        const dx = (c - src.column) * cellWidth
        cExp[c - c0] = M.exp(-(dx * dx) * inv2r2)
      }
      for (let r = r0; r <= r1; r++) {
        const rG = gain * rExp[r - r0]
        const rB = r * columns
        for (let c = c0; c <= c1; c++) {
          const idx = rB + c
          let v = height[idx] + rG * cExp[c - c0]
          const av = v < 0 ? -v : v
          if (av > knee) v = (v < 0 ? -1 : 1) * (knee + span * fTanh((av - knee) / span))
          height[idx] = v
        }
      }
      src.time += WAVE_STEP
      if (src.time < src.duration) sources[keep++] = src
    }
    sources.length = keep
  }

  function step() {
    let peak = 0
    if (actC0 <= actC1 && actR0 <= actR1) {
      const rStart = M.max(0, actR0 - 1)
      const rEnd = M.min(rows - 1, actR1 + 1)
      const cStart = M.max(0, actC0 - 1)
      const cEnd = M.min(columns - 1, actC1 + 1)
      const decayMul = 1 - 0.35 * WAVE_STEP
      for (let r = rStart; r <= rEnd; r++) {
        const rowBase = r * columns
        const hasAbove = r > 0
        const hasBelow = r < rows - 1
        for (let c = cStart; c <= cEnd; c++) {
          const cell = rowBase + c
          const here = height[cell]
          const left = c > 0 ? height[cell - 1] : here
          const right = c < columns - 1 ? height[cell + 1] : here
          const above = hasAbove ? height[cell - columns] : here
          const below = hasBelow ? height[cell + columns] : here
          const laplacian = (left + right - 2 * here) * invW2 + (above + below - 2 * here) * invH2
          velocity[cell] += (speedSquared[cell] * laplacian - damping[cell] * velocity[cell]) * WAVE_STEP
        }
      }
      let nC0 = columns
      let nC1 = -1
      let nR0 = rows
      let nR1 = -1
      for (let r = rStart; r <= rEnd; r++) {
        const rowBase = r * columns
        for (let c = cStart; c <= cEnd; c++) {
          const cell = rowBase + c
          const vel = velocity[cell]
          const h = (height[cell] + vel * WAVE_STEP) * decayMul
          const a = h < 0 ? -h : h
          const av = vel < 0 ? -vel : vel
          if (a > peak) peak = a
          if (a > 1e-5 || av > 5e-5) {
            height[cell] = h
            if (c < nC0) nC0 = c
            if (c > nC1) nC1 = c
            if (r < nR0) nR0 = r
            if (r > nR1) nR1 = r
          } else if (h !== 0 || vel !== 0) {
            height[cell] = 0
            velocity[cell] = 0
          }
        }
      }
      actC0 = nC0
      actC1 = nC1
      actR0 = nR0
      actR1 = nR1
    }
    drive()
    if (peak === 0 && actC0 <= actC1) {
      for (let r = actR0; r <= actR1; r++) {
        const rowBase = r * columns
        for (let c = actC0; c <= actC1; c++) {
          const a = M.abs(height[rowBase + c])
          if (a > peak) peak = a
        }
      }
    }
    load *= loadDecay
    wakeLoad *= wakeLoadDecay
    moving = sources.length > 0 || peak > REST_HEIGHT
    if (!moving) {
      if (actC0 <= actC1 && actR0 <= actR1) {
        for (let r = actR0; r <= actR1; r++) {
          const s = r * columns + actC0
          const e = r * columns + actC1 + 1
          height.fill(0, s, e)
          velocity.fill(0, s, e)
        }
      } else {
        height.fill(0)
        velocity.fill(0)
      }
      speedSquared.fill(0)
      load = 0
      wakeLoad = 0
      baseSpeedPrimed = false
      actC0 = columns
      actC1 = -1
      actR0 = rows
      actR1 = -1
    }
  }

  return {
    height,
    active: () => moving,
    disturb(column, row, opts = {}) {
      if (columns <= 0 || rows <= 0) return
      const c = M.max(0, M.min(columns - 1, M.floor(column)))
      const r = M.max(0, M.min(rows - 1, M.floor(row)))
      raiseSpeeds(c, r)
      const duration = opts.duration ?? (2 + M.floor(M.random() * 2)) / RIPPLE.sourceFrequency
      const radiusScale = opts.radiusScale ?? (0.85 + M.random() * 0.55)
      const baseAmp = opts.amplitudeScale ?? (0.78 + M.random() * 0.24)
      sources.push({
        column: c,
        row: r,
        time: 0,
        duration,
        radiusScale,
        amplitudeScale: baseAmp * injectGain(),
        frequency: opts.frequency ?? RIPPLE.sourceFrequency,
        skimmer: false,
      })
      load += opts.loadWeight ?? 1
      moving = true
    },
    skimmer(column, row, speedNorm = 0.5) {
      if (columns <= 0 || rows <= 0) return
      const c = M.max(0, M.min(columns - 1, M.floor(column)))
      const r = M.max(0, M.min(rows - 1, M.floor(row)))
      const s = M.max(0, M.min(1, Number(speedNorm) || 0.5))
      raiseWakeSpeeds(c, r, s)
      const amp = (0.092 + 0.15 * s) * skimmerGain()
      const last = sources.length > 0 ? sources[sources.length - 1] : null
      if (last && last.skimmer && M.abs(last.column - c) <= 2 && M.abs(last.row - r) <= 2 && last.time < 0.036) {
        last.column = c
        last.row = r
        last.amplitudeScale = M.min(0.24, M.max(last.amplitudeScale, amp))
        moving = true
        return
      }
      if (sources.length >= 24) {
        const dropIdx = sources.findIndex((src) => src.skimmer)
        if (dropIdx >= 0) sources.splice(dropIdx, 1)
      }
      const duration = 0.125
      sources.push({
        column: c,
        row: r,
        time: 0,
        duration,
        radiusScale: 0.6,
        amplitudeScale: amp,
        frequency: 1.5 / duration,
        skimmer: true,
      })
      wakeLoad = M.min(2.4, wakeLoad + 0.25)
      moving = true
    },
    advance(seconds, maxSteps = 12) {
      const d = M.min(seconds, MAX_ADVANCE)
      behind = M.min(behind + d, MAX_ADVANCE * 2)
      let n = 0
      while (behind >= WAVE_STEP && n < maxSteps) {
        step()
        behind -= WAVE_STEP
        n += 1
      }
    },
  }
}

const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform sampler2D cells;
uniform sampler2D atlas;
uniform highp vec2 size;
uniform vec2 grid;
uniform highp vec2 cellPixels;
uniform highp vec2 atlasCell;
uniform float glyphCount;
uniform vec3 ink;
uniform vec3 wave;
uniform highp vec4 aura;
uniform vec4 optics;
uniform float auraLift;
uniform float auraPhase;
uniform float lightMode;
uniform highp vec4 neb0;
uniform highp vec4 neb1;
uniform highp vec4 neb2;
uniform vec4 nebOpt;
uniform float nebulaLift;
uniform vec3 uSpec0;
uniform vec3 uSpec1;
uniform vec3 uSpec2;
uniform vec3 uSpec3;
uniform highp vec4 uIdleParams;
uniform highp vec4 uIdleMetrics;
out vec4 color;

vec3 spectrum(float t) {
  float f = fract(t) * 4.0;
  vec3 a = mix(uSpec0, uSpec1, clamp(f, 0.0, 1.0));
  vec3 b = mix(a, uSpec2, clamp(f - 1.0, 0.0, 1.0));
  vec3 c = mix(b, uSpec3, clamp(f - 2.0, 0.0, 1.0));
  return mix(c, uSpec0, clamp(f - 3.0, 0.0, 1.0));
}

float fastAtan2Turns(vec2 v) {
  float ax = abs(v.x), ay = abs(v.y);
  float mn = min(ax, ay), mx = max(ax, ay) + 1e-6;
  float a = mn / mx;
  float s = a * a;
  float r = ((-0.04649647 * s + 0.15931422) * s - 0.32762276) * s * a + a;
  if (ay > ax) r = 1.5707963 - r;
  if (v.x < 0.0) r = 3.1415927 - r;
  if (v.y < 0.0) r = -r;
  return r * 0.15915494;
}

float hash2Gpu(highp vec2 p) {
  highp vec2 q = fract(p * vec2(0.1031, 0.1030));
  q += dot(q, q.yx + 33.33);
  return fract((q.x + q.y) * q.x);
}

float vNoiseGpu(highp vec2 p) {
  highp vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2Gpu(i), hash2Gpu(i + vec2(1.0, 0.0)), u.x),
    mix(hash2Gpu(i + vec2(0.0, 1.0)), hash2Gpu(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fNoiseGpu(highp vec2 p) {
  return (vNoiseGpu(p) * 4.0 + vNoiseGpu(p * 2.1 + vec2(7.0, 3.0)) * 2.0 + vNoiseGpu(p * 4.3 + vec2(13.0, 11.0))) * (1.0 / 7.0);
}

void main() {
  highp vec2 position = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  highp vec2 cell = min(floor(position / cellPixels), grid - 1.0);
  vec4 data = texelFetch(cells, ivec2(cell), 0);
  if (data.g <= 0.0) { color = vec4(0.0); return; }

  highp vec2 local = position - cell * cellPixels;
  float glyph = floor(data.r * 255.0 + 0.5);
  highp vec2 inAtlas = vec2(
    glyph * atlasCell.x + local.x * atlasCell.x / cellPixels.x,
    local.y * atlasCell.y / cellPixels.y
  );
  float coverage = texture(atlas, inAtlas / vec2(glyphCount * atlasCell.x, atlasCell.y)).a;
  if (coverage <= 0.001) { color = vec4(0.0); return; }

  vec3 rgb = mix(ink, wave, data.b);
  float alpha = data.g;

  if (uIdleParams.w > 0.5 && data.b <= 0.001) {
    highp vec2 cssPos = (cell + 0.5) * uIdleMetrics.xy;
    float cNoise = fNoiseGpu(vec2((cssPos.x + uIdleParams.x) * uIdleMetrics.z, cssPos.y * uIdleMetrics.z));
    float cCloud = 0.22 + 0.78 * smoothstep(0.595, 0.795, cNoise);
    float bPhase = fNoiseGpu(cssPos * uIdleMetrics.w + vec2(53.0, 71.0)) * 10.681415;
    float breath = 1.0 - 0.12 * (1.0 + uIdleParams.y * cos(bPhase) + uIdleParams.z * sin(bPhase));
    alpha *= cCloud * breath;
    if (alpha < 0.01) { color = vec4(0.0); return; }
  }

  float packed = floor(data.a * 255.0 + 0.5);
  float level = floor(packed / 32.0);
  float prismAmt = level / 7.0;
  float hue = (packed - level * 32.0) / 32.0;

  float wAura = 0.0;
  vec3 auraRgb = uSpec0;
  if (aura.w > 0.001) {
    vec2 rel = position - aura.xy;
    float ar = max(1.0, aura.z);
    if (abs(rel.x) < ar && abs(rel.y) < ar) {
      float d2 = dot(rel, rel);
      if (d2 < ar * ar) {
        float invD = inversesqrt(max(d2, 1e-6));
        float rNorm = (d2 * invD) / ar;
        float u = 1.0 - rNorm;
        float s = u * u * (3.0 - 2.0 * u);
        wAura = s * (0.35 + 0.65 * s);
        float ang = fastAtan2Turns(rel) + 0.5;
        auraRgb = spectrum(ang - rNorm * 0.45 + auraPhase);
      }
    }
  }

  float wNeb = 0.0;
  vec3 nebAcc = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec4 nb = i == 0 ? neb0 : (i == 1 ? neb1 : neb2);
    float nh = i == 0 ? nebOpt.x : (i == 1 ? nebOpt.y : nebOpt.z);
    if (nb.w > 0.001) {
      vec2 nr = position - nb.xy;
      float rad = max(1.0, nb.z);
      if (abs(nr.x) < rad && abs(nr.y) < rad) {
        float nd2 = dot(nr, nr);
        if (nd2 < rad * rad) {
          float invNd = inversesqrt(max(nd2, 1e-6));
          float rn = (nd2 * invNd) / rad;
          float u = 1.0 - rn;
          float s = u * u * (3.0 - 2.0 * u);
          float wi = s * (0.30 + 0.70 * s) * nb.w;
          float nang = fastAtan2Turns(nr);
          wNeb += wi;
          nebAcc += spectrum(nh + nang * 0.22 - rn * 0.26) * wi;
        }
      }
    }
  }

  vec3 nebRgb = wNeb > 0.0001 ? nebAcc / wNeb : uSpec0;
  float wNebC = min(1.0, wNeb);
  float nebT = wNebC * nebOpt.w;
  float auraT = wAura * optics.x * aura.w;
  float prismT = prismAmt * optics.y * optics.w * (0.88 + 0.12 * wAura);
  float total = auraT + prismT + nebT;

  if (lightMode > 0.5) {
    alpha = min(0.88, alpha * (1.0 + (auraLift + 0.72) * wAura * aura.w + prismT * 0.62 + nebulaLift * 0.66 * wNebC));
  } else if (wAura > 0.0 || wNebC > 0.0) {
    alpha = min(1.0, alpha * (1.0 + auraLift * wAura * aura.w + nebulaLift * wNebC));
  }

  if (total > 0.0001) {
    float capped = min(optics.z, total);
    float mixAmt = mix(capped, min(0.96, capped * 1.36), lightMode);
    vec3 tintRgb = (auraRgb * auraT + spectrum(hue) * prismT + nebRgb * nebT) / total;
    rgb = mix(rgb, tintRgb, mixAmt);
  }

  float a = alpha * coverage;
  color = vec4(rgb * a, a);
}`

function createWebGL2Renderer(canvas, columns, rows) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    preserveDrawingBuffer: false,
  })
  if (!gl || gl.isContextLost?.()) return null

  const atlasCanvas = document.createElement("canvas")
  const atlasCtx = atlasCanvas.getContext("2d")
  if (!atlasCtx) return null

  let cols = columns
  let rowsN = rows
  let data = new Uint8Array(cols * rowsN * 4)
  let program = null
  let cellTexture = null
  let atlasTexture = null
  let uniforms = null
  let atlasKey = ""

  const createTex = (unit, filter) => {
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return tex
  }

  const allocCellTex = () => {
    if (cellTexture) gl.deleteTexture(cellTexture)
    cellTexture = createTex(0, gl.NEAREST)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, cols, rowsN)
  }

  const free = () => {
    if (program) gl.deleteProgram(program)
    if (cellTexture) gl.deleteTexture(cellTexture)
    if (atlasTexture) gl.deleteTexture(atlasTexture)
    program = null
    cellTexture = null
    atlasTexture = null
  }

  try {
    const compile = (type, src) => {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh) || "shader err"
        gl.deleteShader(sh)
        throw new Error(log)
      }
      return sh
    }
    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER)
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
    program = gl.createProgram()
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "link err")
    }
    gl.useProgram(program)
    uniforms = {}
    for (const name of [
      "cells", "atlas", "size", "grid", "cellPixels", "atlasCell", "glyphCount",
      "ink", "wave", "aura", "optics", "auraLift", "auraPhase", "lightMode",
      "neb0", "neb1", "neb2", "nebOpt", "nebulaLift",
      "uSpec0", "uSpec1", "uSpec2", "uSpec3", "uIdleParams", "uIdleMetrics",
    ]) {
      uniforms[name] = gl.getUniformLocation(program, name)
    }
    allocCellTex()
    atlasTexture = createTex(1, gl.LINEAR)
    gl.uniform1i(uniforms.cells, 0)
    gl.uniform1i(uniforms.atlas, 1)
    gl.uniform4f(uniforms.uIdleMetrics, RIPPLE.cellWidth, RIPPLE.cellHeight, 1 / RIPPLE.cloudScale, 1 / RIPPLE.breathScale)
  } catch {
    free()
    return null
  }

  function buildAtlas(font, dpr) {
    const key = `${font}|${dpr}`
    if (key === atlasKey) return
    const w = M.ceil(RIPPLE.cellWidth * dpr)
    const h = M.ceil(RIPPLE.cellHeight * dpr)
    atlasCanvas.width = w * GLYPHS.length
    atlasCanvas.height = h
    atlasCtx.setTransform(w / RIPPLE.cellWidth, 0, 0, h / RIPPLE.cellHeight, 0, 0)
    atlasCtx.clearRect(0, 0, RIPPLE.cellWidth * GLYPHS.length, RIPPLE.cellHeight)
    atlasCtx.font = `${RIPPLE.fontSize}px ${font}`
    atlasCtx.textBaseline = "middle"
    atlasCtx.textAlign = "center"
    atlasCtx.fillStyle = "#fff"
    for (let i = 0; i < GLYPHS.length; i++) {
      atlasCtx.fillText(GLYPHS[i], i * RIPPLE.cellWidth + RIPPLE.cellWidth / 2, RIPPLE.cellHeight / 2)
    }
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas)
    gl.uniform2f(uniforms.atlasCell, w, h)
    gl.uniform1f(uniforms.glyphCount, GLYPHS.length)
    atlasKey = key
  }

  const n255 = (c) => [c[0] / 255, c[1] / 255, c[2] / 255]

  const api = {
    mode: "webgl2",
    gpuIdleMod: true,
    data,
    resize(nc, nr) {
      if (!program || gl.isContextLost?.() || nc <= 0 || nr <= 0) return false
      cols = nc
      rowsN = nr
      data = new Uint8Array(cols * rowsN * 4)
      api.data = data
      allocCellTex()
      return true
    },
    draw(params, dpr, uploadCells = true) {
      if (!program || gl.isContextLost?.()) return
      buildAtlas(params.font, dpr)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(uniforms.size, canvas.width, canvas.height)
      gl.uniform2f(uniforms.grid, cols, rowsN)
      gl.uniform2f(uniforms.cellPixels, RIPPLE.cellWidth * dpr, RIPPLE.cellHeight * dpr)
      const ink = n255(params.ink)
      const wave = n255(params.wave)
      const stops = getSpectrumStops(params.dark, params.specCode)
      const s0 = n255(stops[0])
      const s1 = n255(stops[1])
      const s2 = n255(stops[2])
      const s3 = n255(stops[3])
      gl.uniform3f(uniforms.ink, ink[0], ink[1], ink[2])
      gl.uniform3f(uniforms.wave, wave[0], wave[1], wave[2])
      gl.uniform4f(
        uniforms.aura,
        params.auraX * dpr,
        params.auraY * dpr,
        RIPPLE.auraRadius * dpr,
        params.auraStrength * params.ambient
      )
      gl.uniform4f(
        uniforms.optics,
        RIPPLE.auraTint * (params.specCode === 5 ? 0.55 : 1),
        RIPPLE.prismTint * (params.specCode === 5 ? 0.45 : 1),
        RIPPLE.prismCap,
        params.prismStrength
      )
      gl.uniform1f(uniforms.auraLift, RIPPLE.auraLift * params.ambient)
      gl.uniform1f(uniforms.auraPhase, params.auraPhase)
      gl.uniform1f(uniforms.lightMode, params.dark ? 0 : 1)
      gl.uniform3f(uniforms.uSpec0, s0[0], s0[1], s0[2])
      gl.uniform3f(uniforms.uSpec1, s1[0], s1[1], s1[2])
      gl.uniform3f(uniforms.uSpec2, s2[0], s2[1], s2[2])
      gl.uniform3f(uniforms.uSpec3, s3[0], s3[1], s3[2])
      gl.uniform4f(uniforms.uIdleParams, params.cloudDriftPx, params.breathSinW, params.breathCosW, 1)

      const neb = params.nebula
      const mkN = (b) => (b ? [b.x * dpr, b.y * dpr, b.radius * dpr, b.strength * params.ambient] : [0, 0, 1, 0])
      const n0 = mkN(neb?.[0])
      const n1 = mkN(neb?.[1])
      const n2 = mkN(neb?.[2])
      gl.uniform4f(uniforms.neb0, n0[0], n0[1], n0[2], n0[3])
      gl.uniform4f(uniforms.neb1, n1[0], n1[1], n1[2], n1[3])
      gl.uniform4f(uniforms.neb2, n2[0], n2[1], n2[2], n2[3])
      gl.uniform4f(
        uniforms.nebOpt,
        neb?.[0]?.hue || 0,
        neb?.[1]?.hue || 0,
        neb?.[2]?.hue || 0,
        RIPPLE.nebulaTint * params.ambient * (params.specCode === 5 ? 0.45 : 1)
      )
      gl.uniform1f(uniforms.nebulaLift, RIPPLE.nebulaLift * params.ambient)

      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, cellTexture)
      if (uploadCells) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rowsN, gl.RGBA, gl.UNSIGNED_BYTE, data)
      }
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      free()
    },
  }
  return api
}

function create2DRenderer(canvas, columns, rows) {
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  const atlas = document.createElement("canvas")
  const atlasCtx = atlas.getContext("2d", { willReadFrequently: true })
  if (!atlasCtx) return null

  let cols = columns
  let rowsN = rows
  let data = new Uint8Array(cols * rowsN * 4)
  let mask = null
  let atlasKey = ""
  let gw = 1
  let gh = 1
  let image = null
  let pixels = null
  const auraTintRgb = [0, 0, 0]
  const prismTintRgb = [0, 0, 0]
  const nebSampleRgb = [0, 0, 0]

  function buildAtlas(font, dpr) {
    const key = `${font}|${dpr}`
    if (key === atlasKey && mask) return
    gw = M.max(1, M.ceil(RIPPLE.cellWidth * dpr))
    gh = M.max(1, M.ceil(RIPPLE.cellHeight * dpr))
    atlas.width = gw * GLYPHS.length
    atlas.height = gh
    atlasCtx.setTransform(gw / RIPPLE.cellWidth, 0, 0, gh / RIPPLE.cellHeight, 0, 0)
    atlasCtx.clearRect(0, 0, RIPPLE.cellWidth * GLYPHS.length, RIPPLE.cellHeight)
    atlasCtx.font = `${RIPPLE.fontSize}px ${font}`
    atlasCtx.textBaseline = "middle"
    atlasCtx.textAlign = "center"
    atlasCtx.fillStyle = "#fff"
    for (let i = 0; i < GLYPHS.length; i++) {
      atlasCtx.fillText(GLYPHS[i], i * RIPPLE.cellWidth + RIPPLE.cellWidth / 2, RIPPLE.cellHeight / 2)
    }
    const src = atlasCtx.getImageData(0, 0, atlas.width, gh).data
    const stride = atlas.width
    mask = new Uint8Array(GLYPHS.length * gw * gh)
    for (let g = 0; g < GLYPHS.length; g++) {
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          mask[(g * gh + y) * gw + x] = src[(y * stride + g * gw + x) * 4 + 3]
        }
      }
    }
    atlasKey = key
  }

  const api2d = {
    mode: "2d",
    gpuIdleMod: false,
    data,
    resize(nc, nr) {
      if (nc <= 0 || nr <= 0) return false
      cols = nc
      rowsN = nr
      data = new Uint8Array(cols * rowsN * 4)
      api2d.data = data
      return true
    },
    draw(params, dpr) {
      buildAtlas(params.font, dpr)
      if (!image || image.width !== canvas.width || image.height !== canvas.height) {
        image = ctx.createImageData(M.max(1, canvas.width), M.max(1, canvas.height))
        pixels = new Uint32Array(image.data.buffer)
      }
      pixels.fill(0)
      const W = image.width
      const H = image.height
      const { ink, wave, dark, specCode, ambient, auraPhase, prismStrength, nebula } = params
      const isLight = !dark
      const auraStrength = params.auraStrength * ambient
      const auraOn = auraStrength > 0.001
      const ax = params.auraX * dpr
      const ay = params.auraY * dpr
      const ar = RIPPLE.auraRadius * dpr
      const ar2 = ar * ar
      const auraTintScale = RIPPLE.auraTint * (specCode === 5 ? 0.55 : 1)
      const auraLiftScale = RIPPLE.auraLift * ambient
      const nebTintScale = RIPPLE.nebulaTint * ambient * (specCode === 5 ? 0.45 : 1)
      const nebLiftScale = RIPPLE.nebulaLift * ambient
      const prismGain = RIPPLE.prismTint * prismStrength * (specCode === 5 ? 0.45 : 1)
      const stepX = RIPPLE.cellWidth * dpr
      const stepY = RIPPLE.cellHeight * dpr
      const cellArea = gw * gh

      for (let r = 0; r < rowsN; r++) {
        const dy0 = M.round(r * stepY)
        if (dy0 >= H) break
        const hRows = M.min(gh, H - dy0)
        const cyPx = r * stepY + stepY / 2
        const py = cyPx - ay
        const py2 = py * py
        for (let c = 0; c < cols; c++) {
          const at = (r * cols + c) * 4
          let alpha = data[at + 1] / 255
          if (alpha <= 0) continue
          const mixT = data[at + 2] / 255
          let cr = ink[0] + (wave[0] - ink[0]) * mixT
          let cg = ink[1] + (wave[1] - ink[1]) * mixT
          let cb = ink[2] + (wave[2] - ink[2]) * mixT
          const packed = data[at + 3]
          const cxPx = c * stepX + stepX / 2
          let wAura = 0
          let auraT = 0
          let auraHue = 0
          if (auraOn) {
            const px = cxPx - ax
            const d2 = px * px + py2
            if (d2 < ar2) {
              const rNorm = M.sqrt(d2) / ar
              const u = 1 - rNorm
              const s = u * u * (3 - 2 * u)
              wAura = s * (0.35 + 0.65 * s)
              auraT = wAura * auraTintScale * auraStrength
              auraHue = M.atan2(py, px + 1e-5) / TAU + 0.5 - rNorm * 0.45 + auraPhase
            }
          }
          let wNeb = 0
          let nebR = 0
          let nebG = 0
          let nebB = 0
          if (nebula) {
            for (let i = 0; i < 3; i++) {
              const lb = nebula[i]
              const ls = lb.strength * ambient
              if (ls <= 0.001) continue
              const lrad = M.max(1, lb.radius * dpr)
              const ndx = cxPx - lb.x * dpr
              const ndy = cyPx - lb.y * dpr
              const nd2 = ndx * ndx + ndy * ndy
              if (nd2 < lrad * lrad) {
                const rn = M.sqrt(nd2) / lrad
                const u = 1 - rn
                const s = u * u * (3 - 2 * u)
                const wi = s * (0.3 + 0.7 * s) * ls
                const nang = M.atan2(ndy, ndx + 1e-5) / TAU
                spectrumRgb(lb.hue + nang * 0.22 - rn * 0.26, nebSampleRgb, dark, specCode)
                wNeb += wi
                nebR += nebSampleRgb[0] * wi
                nebG += nebSampleRgb[1] * wi
                nebB += nebSampleRgb[2] * wi
              }
            }
          }
          const wNebC = wNeb > 1 ? 1 : wNeb
          const nebT = wNebC * nebTintScale
          const prismT = packed > 31 ? ((packed >> 5) / PRISM_LEVELS) * prismGain * (0.88 + 0.12 * wAura) : 0
          if (isLight) {
            alpha = M.min(0.88, alpha * (1 + (auraLiftScale + 0.72) * wAura * auraStrength + prismT * 0.62 + nebLiftScale * 0.66 * wNebC))
          } else if (wAura > 0 || wNebC > 0) {
            alpha = M.min(1, alpha * (1 + auraLiftScale * wAura * auraStrength + nebLiftScale * wNebC))
          }
          const total = auraT + prismT + nebT
          if (total > 0.0001) {
            const capped = M.min(RIPPLE.prismCap, total)
            const mixAmt = isLight ? M.min(0.96, capped * 1.36) : capped
            if (auraT > 0) spectrumRgb(auraHue, auraTintRgb, dark, specCode)
            if (prismT > 0) spectrumRgb((packed & 31) / HUE_LEVELS, prismTintRgb, dark, specCode)
            const nr = wNeb > 0.0001 ? nebR / wNeb : 0
            const ng = wNeb > 0.0001 ? nebG / wNeb : 0
            const nb = wNeb > 0.0001 ? nebB / wNeb : 0
            const tr = (auraTintRgb[0] * auraT + prismTintRgb[0] * prismT + nr * nebT) / total
            const tg = (auraTintRgb[1] * auraT + prismTintRgb[1] * prismT + ng * nebT) / total
            const tb = (auraTintRgb[2] * auraT + prismTintRgb[2] * prismT + nb * nebT) / total
            cr += (tr - cr) * mixAmt
            cg += (tg - cg) * mixAmt
            cb += (tb - cb) * mixAmt
          }
          const a8 = M.round(alpha * 256)
          const R = M.round(cr) & 255
          const G = M.round(cg) & 255
          const B = M.round(cb) & 255
          const rgb = LITTLE_ENDIAN ? (B << 16) | (G << 8) | R : (R << 24) | (G << 16) | (B << 8)
          const dx0 = M.round(c * stepX)
          if (dx0 >= W) continue
          const wCols = M.min(gw, W - dx0)
          const m0 = (data[at] % GLYPHS.length) * cellArea
          let o = dy0 * W + dx0
          for (let y = 0, m = m0; y < hRows; y++, m += gw, o += W) {
            for (let x = 0; x < wCols; x++) {
              const v = mask[m + x]
              if (v === 0) continue
              const av = (v * a8) >> 8
              pixels[o + x] = LITTLE_ENDIAN ? ((av << 24) | rgb) >>> 0 : (rgb | av) >>> 0
            }
          }
        }
      }
      ctx.putImageData(image, 0, 0)
    },
    dispose() {},
  }
  return api2d
}

export function ObsidianBackdrop({ theme, palette, accent, ambient, motion }) {
  const canvasRef = useRef(null)
  const ambientNum = Number(ambient)
  const enabled = Number.isFinite(ambientNum) ? ambientNum > 0 : true

  useEffect(() => {
    if (!enabled) return undefined
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const reducedMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
    const allowMotion = !reducedMotion && motion !== "off"
    const isSubtleMotion = motion === "subtle"
    const allowPointer = allowMotion && !(typeof matchMedia === "function" && matchMedia("(hover: none)").matches)

    const ambIntensity = ambientNum >= 1 ? 1 : ambientNum >= 0.7 ? 0.92 : 0.55
    const themeColors = resolveThemeColors(theme, palette, accent)
    const fontFamily = '"JetBrains Mono", "Cascadia Code", Consolas, ui-monospace, monospace'

    const nebulaState = [
      { x: 0, y: 0, radius: 1, strength: 0, hue: 0 },
      { x: 0, y: 0, radius: 1, strength: 0, hue: 0 },
      { x: 0, y: 0, radius: 1, strength: 0, hue: 0 },
    ]

    let dpr = 1
    let width = 320
    let height = 320
    let cols = 1
    let rows = 1
    let waves = null
    let renderer = null
    let glow = new Float32Array(0)
    let patch = new Float32Array(0)
    let glyphs = new Uint8Array(0)
    let edge = new Float32Array(0)
    let breathSin = new Float32Array(0)
    let breathCos = new Float32Array(0)
    let staticCloud = new Float32Array(0)
    let lastTick = -1
    let lastDraw = 0
    let glowing = false
    let stale = true
    let rafId = 0

    // Authentic home-ripple-host.js aura & skimmer sweep state
    const as = { x: 0, y: 0, f: 0, active: false }
    let lx = null
    let ly = null
    let lsa = 0
    let aWk = 0
    let carry = 0

    function schedulePaint() {
      if (!rafId && !document.hidden) {
        rafId = requestAnimationFrame(paint)
      }
    }

    function initField() {
      dpr = M.min(window.devicePixelRatio || 1, 1.5)
      width = M.max(320, window.innerWidth)
      height = M.max(320, window.innerHeight)
      cols = M.max(1, M.ceil(width / RIPPLE.cellWidth))
      rows = M.max(1, M.ceil(height / RIPPLE.cellHeight))
      canvas.width = M.round(cols * RIPPLE.cellWidth * dpr)
      canvas.height = M.round(rows * RIPPLE.cellHeight * dpr)
      canvas.style.width = `${cols * RIPPLE.cellWidth}px`
      canvas.style.height = `${rows * RIPPLE.cellHeight}px`

      waves = createWaveField(cols, rows)
      if (!renderer) {
        renderer = createWebGL2Renderer(canvas, cols, rows) || create2DRenderer(canvas, cols, rows)
      } else {
        renderer.resize(cols, rows)
      }

      const cells = cols * rows
      glow = new Float32Array(cells)
      patch = new Float32Array(cells)
      glyphs = new Uint8Array(cells)
      edge = new Float32Array(cells)
      breathSin = new Float32Array(cells)
      breathCos = new Float32Array(cells)
      staticCloud = new Float32Array(cells)

      const featherCols = M.max(1, cols * RIPPLE.edgeFeather)
      const featherRows = M.max(1, rows * RIPPLE.edgeFeather)
      for (let r = 0; r < rows; r++) {
        const y = r * RIPPLE.cellHeight + RIPPLE.cellHeight / 2
        const ey = smooth((M.min(r, rows - 1 - r) + 0.5) / featherRows)
        const rB = r * cols
        for (let c = 0; c < cols; c++) {
          const cell = rB + c
          const x = c * RIPPLE.cellWidth + RIPPLE.cellWidth / 2
          patch[cell] = patchClear(x, y)
          staticCloud[cell] = cloudClear(x, y)
          const ex = smooth((M.min(c, cols - 1 - c) + 0.5) / featherCols)
          edge[cell] = ex * ey
          const phase = fractalNoise(x / RIPPLE.breathScale + 53, y / RIPPLE.breathScale + 71) * TAU * 1.7
          breathSin[cell] = M.sin(phase)
          breathCos[cell] = M.cos(phase)
          glyphs[cell] = glyphIndex(c, r, 0)
        }
      }
      lastTick = 0
      glowing = false
      stale = true
    }

    function paint(now) {
      rafId = 0
      if (document.hidden || !renderer || !waves) return

      const rawDt = lastDraw > 0 ? M.min(0.05, M.max(0, (now - lastDraw) / 1000)) : 0.016
      lastDraw = now
      const seconds = allowMotion ? now / 1000 : 0

      // Authentic home-ripple-host.js aura timing: 180ms ramp-in, 750ms hold, 450ms smooth fade-out
      if (allowMotion && as.active && lsa > 0) {
        const age = M.max(0, now - lsa)
        if (age >= IDLE_MS) {
          as.active = false
          as.f = 0
        } else {
          const u = age <= 750 ? 1 : (IDLE_MS - age) / 450
          const ramp = aWk && now - aWk < 180 ? M.max(0.12, M.min(1, (now - aWk) / 180)) : 1
          as.f = u * u * (3 - 2 * u) * ramp
        }
      }

      if (allowMotion && waves.active()) {
        waves.advance(rawDt, 20)
      }

      const waveActive = waves.active()
      const auraRec = allowMotion && as.active && lsa > 0 && now - lsa < IDLE_MS
      // Gently cycle ASCII glyphs at 2Hz whenever sweeping/hovering or rippling (exact obsidian-prism feel)
      const tick = allowMotion && (waveActive || glowing || auraRec) ? M.floor(seconds * RIPPLE.changeRate) : 0
      const needGlyphRefresh = tick !== lastTick
      if (needGlyphRefresh) {
        for (let r = 0; r < rows; r++) {
          const rB = r * cols
          for (let c = 0; c < cols; c++) {
            glyphs[rB + c] = glyphIndex(c, r, tick)
          }
        }
        lastTick = tick
      }

      const isGpu = Boolean(renderer.gpuIdleMod)
      const uploadCells = stale || needGlyphRefresh || waveActive || glowing || !isGpu
      const omega = (TAU / RIPPLE.breathPeriod) * seconds
      const bs = M.sin(omega)
      const bc = M.cos(omega)

      if (uploadCells) {
        const decay = allowMotion ? M.exp(-rawDt / RIPPLE.glowDecay) : 0
        const idleAlpha = themeColors.dark ? RIPPLE.idleAlphaDark : RIPPLE.idleAlphaLight
        const themeScale = themeColors.dark ? 1 : RIPPLE.lightAlphaScale
        const breathHalf = RIPPLE.breathDepth * 0.5
        const cap = RIPPLE.waveAlphaCap
        const invCap = 1 / cap
        const slopeScaleSq = RIPPLE.prismSlopeScale * RIPPLE.prismSlopeScale
        const prismThreshold = RIPPLE.prismThreshold
        const prismThSq = prismThreshold * prismThreshold
        const invPrismSpan = 1 / M.max(1e-4, 1 - prismThreshold)
        const bandScale = RIPPLE.prismBands / TAU
        const inv2CellW = 1 / (2 * RIPPLE.cellWidth)
        const inv2CellH = 1 / (2 * RIPPLE.cellHeight)
        const heightArr = waves.height
        const { data } = renderer
        let brightest = 0

        for (let r = 0; r < rows; r++) {
          const rB = r * cols
          const hasAbove = r > 0
          const hasBelow = r < rows - 1
          for (let c = 0; c < cols; c++) {
            const cell = rB + c
            const here = heightArr[cell]
            const prevG = glow[cell]

            if (here === 0 && prevG === 0) {
              const alpha = isGpu
                ? idleAlpha * edge[cell] * themeScale
                : idleAlpha * staticCloud[cell] * (1 - breathHalf * (1 + bs * breathCos[cell] + bc * breathSin[cell])) * edge[cell] * themeScale
              const at = cell << 2
              data[at] = glyphs[cell]
              data[at + 1] = alpha < (isGpu ? 0.001 : INVISIBLE_ALPHA) ? 0 : alpha >= 1 ? 255 : (alpha * 255 + 0.5) | 0
              data[at + 2] = 0
              data[at + 3] = 0
              continue
            }

            const breath = 1 - breathHalf * (1 + bs * breathCos[cell] + bc * breathSin[cell])
            const strength = here === 0 ? 0 : fTanh(RIPPLE.waveGain * (here < 0 ? -here : here))
            const decayed = prevG * decay
            const shown = decayed > strength ? decayed : strength
            const lit = shown < 0.01 ? 0 : shown
            glow[cell] = lit

            let alpha = isGpu && lit === 0 ? idleAlpha : idleAlpha * staticCloud[cell] * breath
            let waveMix = 0
            let packed = 0
            if (lit > 0) {
              if (lit > brightest) brightest = lit
              const rawRatio = (patch[cell] * (lit * RIPPLE.glowAlpha + strength * RIPPLE.waveAlpha)) * invCap
              alpha += cap * fTanh(rawRatio)
              const sBoost = strength * 1.15
              const lBoost = lit * 0.42
              waveMix = M.min(1, sBoost > lBoost ? sBoost : lBoost)

              const left = c > 0 ? heightArr[cell - 1] : here
              const right = c < cols - 1 ? heightArr[cell + 1] : here
              const above = hasAbove ? heightArr[cell - cols] : here
              const below = hasBelow ? heightArr[cell + cols] : here
              const gx = (right - left) * inv2CellW
              const gy = (below - above) * inv2CellH
              const s2 = (gx * gx + gy * gy) * slopeScaleSq
              let g = strength * 0.78
              if (s2 > g * g && s2 > prismThSq) g = M.sqrt(s2)
              if (g > prismThreshold) {
                const amt = smooth((g - prismThreshold) * invPrismSpan)
                const level = M.round(amt * PRISM_LEVELS)
                if (level > 0) {
                  let hue = M.atan2(gy, gx + 1e-6) * bandScale + fTanh(here * 2.4) * 0.3
                  hue -= M.floor(hue)
                  packed = (level << 5) | (M.floor(hue * HUE_LEVELS) & 31)
                }
              }
            }

            alpha *= edge[cell] * themeScale
            const at = cell << 2
            data[at] = glyphs[cell]
            data[at + 1] = alpha < (isGpu && lit === 0 ? 0.001 : INVISIBLE_ALPHA) ? 0 : alpha >= 1 ? 255 : (alpha * 255 + 0.5) | 0
            data[at + 2] = lit > 0 ? M.max(1, (waveMix * 255 + 0.5) | 0) : 0
            data[at + 3] = packed
          }
        }
        glowing = brightest > 0
        if (!glowing && !waveActive) glow.fill(0)
        stale = false
      }

      computeNebulaLobes(seconds, cols * RIPPLE.cellWidth, rows * RIPPLE.cellHeight, !allowMotion, nebulaState)
      const auraOn = as.active && as.f > 0.005
      renderer.draw(
        {
          font: fontFamily,
          dark: themeColors.dark,
          specCode: themeColors.specCode,
          ink: themeColors.ink,
          wave: themeColors.wave,
          ambient: ambIntensity,
          prismStrength: ambIntensity,
          auraX: auraOn ? as.x : 0,
          auraY: auraOn ? as.y : 0,
          auraStrength: auraOn ? as.f : 0,
          auraPhase: (now * 0.0006) % 1,
          nebula: nebulaState,
          cloudDriftPx: seconds * RIPPLE.cloudDrift,
          breathSinW: bs,
          breathCosW: bc,
        },
        dpr,
        uploadCells
      )

      if (allowMotion && (waveActive || glowing || auraRec)) {
        rafId = requestAnimationFrame(paint)
      } else {
        lastDraw = 0
      }
    }

    function onPointerMove(event) {
      if (!allowPointer || document.hidden || event.pointerType === "touch" || !waves) return
      const now = performance.now()
      const x = event.clientX
      const y = event.clientY
      if (x < 0 || y < 0 || x > width || y > height) {
        lx = ly = null
        carry = 0
        if (as.active) {
          as.active = false
          as.f = 0
          schedulePaint()
        }
        return
      }
      if (lx !== null && ly !== null) {
        const dist = M.hypot(x - lx, y - ly)
        const spd = dist / M.max(0.004, (now - lsa) / 1000)
        const minSpd = isSubtleMotion ? 260 : 180
        const carryStep = isSubtleMotion ? 56 : 37
        if (spd >= minSpd) {
          carry += dist
          if (carry >= carryStep) {
            carry = M.min(20, carry - carryStep)
            const speedNorm = M.max(0.08, M.min(1, (spd - minSpd) / 1500)) * (isSubtleMotion ? 0.66 : 1)
            waves.skimmer(M.floor(x / RIPPLE.cellWidth), M.floor(y / RIPPLE.cellHeight), speedNorm)
          }
        } else {
          carry *= 0.85
        }
      }
      lx = x
      ly = y
      if (!as.active || !rafId) aWk = now
      lsa = now
      as.x = x
      as.y = y
      as.active = true
      schedulePaint()
    }

    function onPointerLeave() {
      lx = ly = null
      carry = 0
      if (as.active) {
        as.active = false
        as.f = 0
        schedulePaint()
      }
    }

    function onPointerDown(event) {
      if (event.button !== 0 || !allowMotion || document.hidden || !waves) return
      const now = performance.now()
      const x = event.clientX
      const y = event.clientY
      if (event.pointerType !== "touch") {
        if (!as.active || !rafId) aWk = now
        lsa = now
        as.x = x
        as.y = y
        as.active = true
      }
      waves.disturb(M.floor(x / RIPPLE.cellWidth), M.floor(y / RIPPLE.cellHeight), {
        amplitudeScale: isSubtleMotion ? 0.56 : 0.84,
        radiusScale: 1.05,
        duration: 0.34,
        frequency: RIPPLE.sourceFrequency,
      })
      schedulePaint()
    }

    let resizeTimer = 0
    function onResize() {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        initField()
        schedulePaint()
      }, 120)
    }

    function onVisibility() {
      if (!document.hidden) {
        stale = true
        schedulePaint()
      }
    }

    initField()
    paint(performance.now())

    window.addEventListener("resize", onResize, { passive: true })
    document.addEventListener("visibilitychange", onVisibility, { passive: true })
    if (allowMotion) {
      if (allowPointer) {
        document.addEventListener("pointermove", onPointerMove, { passive: true })
        document.documentElement.addEventListener("mouseleave", onPointerLeave, { passive: true })
      }
      document.addEventListener("pointerdown", onPointerDown, { passive: true })
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      clearTimeout(resizeTimer)
      window.removeEventListener("resize", onResize)
      document.removeEventListener("visibilitychange", onVisibility)
      document.removeEventListener("pointermove", onPointerMove)
      document.documentElement.removeEventListener("mouseleave", onPointerLeave)
      document.removeEventListener("pointerdown", onPointerDown)
      renderer?.dispose?.()
    }
  }, [enabled, theme, palette, accent, ambientNum, motion])

  if (!enabled) return null
  return <canvas ref={canvasRef} className="obsidian-backdrop-canvas" aria-hidden="true" />
}
