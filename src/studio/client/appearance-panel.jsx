import { Check, Monitor, RotateCcw, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import {
  ACCENT_TONES, AMBIENT_LEVELS, CORNER_SCALES, MOTION_LEVELS, THEME_PRESETS,
} from "./appearance"

function OptionSegmented({ label, options, value, onChange }) {
  const index = Math.max(0, options.findIndex((item) => item.id === value))
  return (
    <div className="appearance-control-row">
      <span className="appearance-control-label">{label}</span>
      <div
        className="segmented appearance-segmented"
        role="group"
        aria-label={label}
        style={{ "--segments": options.length, "--segment": index }}
      >
        {options.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === value}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function AppearancePanel({ open, onOpenChange, appearance }) {
  const { config, theme, preset, systemDark, update, selectPreset, toggleFollowSystem, reset } = appearance
  const followingSystem = config.themeMode === "system"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="appearance-dialog" data-prism-rim="">
        <DialogHeader className="appearance-header">
          <div className="appearance-title-wrap">
            <span className="appearance-icon" aria-hidden="true"><Sparkles size={16} /></span>
            <div>
              <DialogTitle>外观与光学设置</DialogTitle>
              <DialogDescription>实时同步至工作台、互动课件舞台与离线导出</DialogDescription>
            </div>
          </div>
          <Button type="button" size="sm" variant="ghost" className="appearance-reset" onClick={reset}>
            <RotateCcw aria-hidden="true" size={14} />恢复默认
          </Button>
        </DialogHeader>

        <div className="appearance-body">
          <section className="appearance-group" aria-labelledby="ap-themes-title">
            <div className="appearance-group-head">
              <h3 id="ap-themes-title">光学主题预设</h3>
              <button
                type="button"
                className="system-follow-pill"
                aria-pressed={followingSystem}
                onClick={() => toggleFollowSystem(!followingSystem)}
                title={followingSystem ? "当前跟随操作系统深浅模式" : "点击改为跟随操作系统深浅模式"}
              >
                <Monitor aria-hidden="true" size={13} />
                <span>跟随系统</span>
                <small>{followingSystem ? (systemDark ? "深" : "浅") : "关"}</small>
              </button>
            </div>

            <div className="theme-preset-grid" role="radiogroup" aria-label="选择光学主题预设">
              {THEME_PRESETS.map((item) => {
                const active = preset.id === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className="theme-preset-card"
                    data-active={active ? "true" : undefined}
                    onClick={() => selectPreset(item.id)}
                  >
                    <span
                      className="theme-mini-preview"
                      aria-hidden="true"
                      style={{
                        "--pv-side": item.preview.sidebar,
                        "--pv-bg": item.preview.bg,
                        "--pv-card": item.preview.card,
                        "--pv-accent": item.preview.accent,
                        "--pv-text": item.preview.text,
                      }}
                    >
                      <span className="pv-sidebar">
                        <i className="pv-bar active" />
                        <i className="pv-bar" />
                        <i className="pv-bar short" />
                      </span>
                      <span className="pv-main">
                        <span className="pv-top" />
                        <span className="pv-card">
                          <i className="pv-line strong" />
                          <i className="pv-line" />
                        </span>
                      </span>
                    </span>
                    <span className="theme-preset-meta">
                      <strong>
                        {item.zhLabel}
                        {active && <Check className="theme-preset-check" size={13} aria-hidden="true" />}
                      </strong>
                      <small>{item.label} · {item.caption}</small>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="appearance-group" aria-labelledby="ap-accent-title">
            <div className="appearance-group-head">
              <h3 id="ap-accent-title">强调色调</h3>
              <span className="appearance-hint">驱动主按钮、选中光条与棱镜光谱</span>
            </div>
            <div className="accent-tone-row" role="radiogroup" aria-label="选择强调色调">
              {ACCENT_TONES.map((tone) => {
                const active = config.accent === tone.id
                const swatch = theme === "dark" ? tone.swatchDark : tone.swatchLight
                return (
                  <button
                    key={tone.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className="accent-tone-btn"
                    data-active={active ? "true" : undefined}
                    onClick={() => update({ accent: tone.id })}
                  >
                    <span className="accent-swatch" style={{ background: swatch }} aria-hidden="true" />
                    <span>{tone.label}</span>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="appearance-group" aria-labelledby="ap-optics-title">
            <div className="appearance-group-head">
              <h3 id="ap-optics-title">几何与光学质感</h3>
            </div>
            <div className="appearance-controls">
              <OptionSegmented
                label="圆角比例"
                options={CORNER_SCALES}
                value={config.corners}
                onChange={(corners) => update({ corners })}
              />
              <OptionSegmented
                label="环境光与棱镜边"
                options={AMBIENT_LEVELS}
                value={config.ambient}
                onChange={(ambient) => update({ ambient })}
              />
              <OptionSegmented
                label="交互动效"
                options={MOTION_LEVELS}
                value={config.motion}
                onChange={(motion) => update({ motion })}
              />
            </div>
          </section>

          <section className="appearance-group" aria-labelledby="ap-egg-title">
            <div className="companion-toggle-card">
              <div className="companion-toggle-copy">
                <h3 id="ap-egg-title">Hello Kitty 像素宠物（轻彩蛋）</h3>
                <p>在工作台底部放养一只会自主漫步、眨眼打盹与切换表情的 Hello Kitty，按住拎起抛掷会受重力下坠弹跳，点击可互动，双击跳回右下角。</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.companion}
                aria-labelledby="ap-egg-title"
                className="prism-switch"
                onClick={() => update({ companion: !config.companion })}
              >
                <span className="prism-switch-thumb" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
