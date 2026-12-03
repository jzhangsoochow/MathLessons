import { useCallback, useEffect, useMemo, useState } from "react"

export const STORAGE_KEY = "math-lesson-studio-appearance"
const LEGACY_THEME_KEY = "math-lesson-studio-theme"

export const THEME_PRESETS = [
  {
    id: "obsidian-dark",
    label: "Obsidian Dark",
    zhLabel: "黑曜石深色",
    caption: "冷中性深邃黑曜石",
    theme: "dark",
    palette: "obsidian",
    preview: { sidebar: "#09090B", bg: "#0E0E11", card: "#16161C", accent: "#D4D7E0", text: "#F2F2F5" },
  },
  {
    id: "warm-charcoal",
    label: "Warm Charcoal",
    zhLabel: "暖炭黑",
    caption: "低蓝光陶土暖暗色",
    theme: "dark",
    palette: "warm",
    preview: { sidebar: "#10100F", bg: "#141413", card: "#1D1B19", accent: "#D97757", text: "#F2EFE9" },
  },
  {
    id: "daylight-crystal",
    label: "Daylight Crystal",
    zhLabel: "日光水晶",
    caption: "澄净冷白与石板蓝",
    theme: "light",
    palette: "obsidian",
    preview: { sidebar: "#E8EEF6", bg: "#F4F7FB", card: "#FFFFFF", accent: "#2563EB", text: "#0F172A" },
  },
  {
    id: "warm-alabaster",
    label: "Warm Alabaster",
    zhLabel: "暖雪花石膏",
    caption: "柔和纸感与暖赭色",
    theme: "light",
    palette: "warm",
    preview: { sidebar: "#EBE6DC", bg: "#F6F4EE", card: "#FFFFFF", accent: "#C25934", text: "#1C1814" },
  },
]

export const ACCENT_TONES = [
  { id: "auto", label: "跟随主题", en: "Auto", swatchDark: "conic-gradient(from 45deg, #4285F4, #9B72CB, #EA4335, #FBBC04, #4285F4)", swatchLight: "conic-gradient(from 45deg, #2563EB, #7C3AED, #D97706, #C25934, #2563EB)" },
  { id: "cobalt", label: "钴蓝", en: "Cobalt", swatchDark: "#669DF6", swatchLight: "#2563EB" },
  { id: "iris", label: "鸢尾紫", en: "Iris", swatchDark: "#A58AF8", swatchLight: "#7C3AED" },
  { id: "amber", label: "琥珀金", en: "Amber", swatchDark: "#F2B84B", swatchLight: "#D97706" },
  { id: "mono", label: "石墨单色", en: "Mono", swatchDark: "#D4D7E0", swatchLight: "#334155" },
]

export const CORNER_SCALES = [
  { id: "sharp", label: "利落" },
  { id: "balanced", label: "均衡" },
  { id: "soft", label: "柔润" },
]

export const AMBIENT_LEVELS = [
  { id: "0", label: "关闭" },
  { id: "0.35", label: "微弱" },
  { id: "0.7", label: "标准" },
  { id: "1", label: "明亮" },
]

export const MOTION_LEVELS = [
  { id: "standard", label: "阻尼弹簧" },
  { id: "subtle", label: "精简" },
  { id: "off", label: "关闭" },
]

export const DEFAULT_APPEARANCE = {
  themeMode: "system",
  palette: "obsidian",
  accent: "auto",
  corners: "balanced",
  ambient: "0.7",
  motion: "standard",
  companion: true,
}

const VALID_THEME_MODES = new Set(["system", "dark", "light"])
const VALID_PALETTES = new Set(["obsidian", "warm"])
const VALID_ACCENTS = new Set(["auto", "cobalt", "iris", "amber", "mono"])
const VALID_CORNERS = new Set(["sharp", "balanced", "soft"])
const VALID_AMBIENT = new Set(["0", "0.35", "0.7", "1"])
const VALID_MOTION = new Set(["standard", "subtle", "off"])

function sanitize(raw) {
  const input = raw && typeof raw === "object" ? raw : {}
  return {
    themeMode: VALID_THEME_MODES.has(input.themeMode) ? input.themeMode : DEFAULT_APPEARANCE.themeMode,
    palette: VALID_PALETTES.has(input.palette) ? input.palette : DEFAULT_APPEARANCE.palette,
    accent: VALID_ACCENTS.has(input.accent) ? input.accent : DEFAULT_APPEARANCE.accent,
    corners: VALID_CORNERS.has(input.corners) ? input.corners : DEFAULT_APPEARANCE.corners,
    ambient: VALID_AMBIENT.has(String(input.ambient)) ? String(input.ambient) : DEFAULT_APPEARANCE.ambient,
    motion: VALID_MOTION.has(input.motion) ? input.motion : DEFAULT_APPEARANCE.motion,
    companion: typeof input.companion === "boolean" ? input.companion : DEFAULT_APPEARANCE.companion,
  }
}

function loadAppearance() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) return sanitize(JSON.parse(saved))
    const legacy = localStorage.getItem(LEGACY_THEME_KEY)
    if (legacy === "dark" || legacy === "light") {
      return { ...DEFAULT_APPEARANCE, themeMode: legacy }
    }
  } catch {
    // Fallback to defaults when storage is unavailable.
  }
  return { ...DEFAULT_APPEARANCE }
}

function persistAppearance(next) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    if (next.themeMode === "dark" || next.themeMode === "light") {
      localStorage.setItem(LEGACY_THEME_KEY, next.themeMode)
    } else {
      localStorage.removeItem(LEGACY_THEME_KEY)
    }
  } catch {
    // Session preference still applies.
  }
}

export function resolvePreset(theme, palette) {
  return THEME_PRESETS.find((p) => p.theme === theme && p.palette === palette) || THEME_PRESETS[0]
}

export function applyAppearanceToRoot({ theme, palette, accent, corners, ambient, motion }) {
  const root = document.documentElement
  root.dataset.studioTheme = theme
  root.dataset.theme = theme
  root.dataset.prismPalette = palette
  root.dataset.prismAccent = accent
  root.dataset.prismCorners = corners
  root.dataset.prismAmbient = ambient
  root.dataset.prismMotion = motion
}

export function useAppearance() {
  const [config, setConfig] = useState(loadAppearance)
  const [systemDark, setSystemDark] = useState(() =>
    typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)").matches : false
  )

  useEffect(() => {
    if (typeof matchMedia !== "function") return undefined
    const query = matchMedia("(prefers-color-scheme: dark)")
    const update = () => setSystemDark(query.matches)
    query.addEventListener("change", update)
    update()
    return () => query.removeEventListener("change", update)
  }, [])

  const theme = config.themeMode === "system" ? (systemDark ? "dark" : "light") : config.themeMode
  const preset = useMemo(() => resolvePreset(theme, config.palette), [theme, config.palette])

  useEffect(() => {
    applyAppearanceToRoot({
      theme,
      palette: config.palette,
      accent: config.accent,
      corners: config.corners,
      ambient: config.ambient,
      motion: config.motion,
    })
  }, [theme, config.palette, config.accent, config.corners, config.ambient, config.motion])

  const update = useCallback((patch) => {
    setConfig((previous) => {
      const next = sanitize({ ...previous, ...(typeof patch === "function" ? patch(previous) : patch) })
      persistAppearance(next)
      return next
    })
  }, [])

  const selectTheme = useCallback((nextTheme) => {
    if (nextTheme !== "dark" && nextTheme !== "light") return
    update({ themeMode: nextTheme })
  }, [update])

  const selectPreset = useCallback((presetId) => {
    const found = THEME_PRESETS.find((item) => item.id === presetId)
    if (!found) return
    update({ themeMode: found.theme, palette: found.palette })
  }, [update])

  const toggleFollowSystem = useCallback((follow) => {
    update((prev) => ({
      themeMode: follow ? "system" : (systemDark ? "dark" : "light"),
      palette: prev.palette,
    }))
  }, [systemDark, update])

  const reset = useCallback(() => {
    const next = { ...DEFAULT_APPEARANCE }
    setConfig(next)
    persistAppearance(next)
  }, [])

  return {
    config,
    theme,
    palette: config.palette,
    accent: config.accent,
    corners: config.corners,
    ambient: config.ambient,
    motion: config.motion,
    companion: config.companion,
    preset,
    systemDark,
    update,
    selectTheme,
    selectPreset,
    toggleFollowSystem,
    reset,
  }
}
