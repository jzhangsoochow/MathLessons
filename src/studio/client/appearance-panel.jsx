import { Monitor, RotateCcw } from "lucide-react"
import { Button, Modal, RadioGroup, Switch } from "glisse"
import { GlassSegments } from "./glass-list"
import {
  ACCENT_TONES, AMBIENT_LEVELS, CORNER_SCALES, MOTION_LEVELS, THEME_PRESETS,
} from "./appearance"

function OptionSegmented({ label, options, value, onChange }) {
  return (
    <div className="appearance-control-row">
      <span className="appearance-control-label">{label}</span>
      <GlassSegments
        className="appearance-segmented"
        aria-label={label}
        items={options.map(({ id, label }) => ({ value: id, label }))}
        value={value}
        onValueChange={onChange}
      />
    </div>
  )
}

export function AppearancePanel({ open, onOpenChange, appearance }) {
  const { config, theme, preset, systemDark, update, selectPreset, toggleFollowSystem, reset } = appearance
  const followingSystem = config.themeMode === "system"

  return (
    <Modal className="appearance-dialog" open={open} onOpenChange={onOpenChange}>
      <Modal.Header className="appearance-header">
        <Modal.Close aria-label="关闭外观设置" />
        <Modal.Title>外观与光学设置</Modal.Title>
        <Modal.Action>
          <Button size="sm" className="appearance-reset" icon={<RotateCcw aria-hidden="true" />} onClick={reset}>
            恢复默认
          </Button>
        </Modal.Action>
      </Modal.Header>

      <Modal.Body className="appearance-body">
        <p className="appearance-description">实时同步至工作台、互动课件舞台与离线导出</p>
        <section className="appearance-group" aria-labelledby="ap-themes-title">
          <div className="appearance-group-head">
            <h3 id="ap-themes-title">光学主题预设</h3>
            <Button
              size="sm"
              icon={<Monitor aria-hidden="true" />}
              className="system-follow-pill"
              aria-pressed={followingSystem}
              onClick={() => toggleFollowSystem(!followingSystem)}
              title={followingSystem ? "当前跟随操作系统深浅模式" : "点击改为跟随操作系统深浅模式"}
            >
              <span>跟随系统</span>
              <small>{followingSystem ? (systemDark ? "深" : "浅") : "关"}</small>
            </Button>
          </div>

          <RadioGroup
            className="theme-preset-grid"
            aria-label="选择光学主题预设"
            value={preset.id}
            onValueChange={selectPreset}
            items={THEME_PRESETS.map((item) => ({
              value: item.id,
              label: (
                <span className="theme-preset-card">
                  <span
                    className="theme-mini-preview"
                    aria-hidden="true"
                    style={{
                      "--pv-side": item.preview.sidebar,
                      "--pv-bg": item.preview.bg,
                      "--pv-card": item.preview.card,
                      "--pv-accent": item.preview.accent,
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
                    <strong>{item.zhLabel}</strong>
                    <small>{item.label} · {item.caption}</small>
                  </span>
                </span>
              ),
            }))}
          />
        </section>

        <section className="appearance-group appearance-accent-group" aria-labelledby="ap-accent-title">
          <div className="appearance-group-head">
            <h3 id="ap-accent-title">强调色调</h3>
            <span className="appearance-hint">驱动主按钮、选中光条与棱镜光谱</span>
          </div>
          <GlassSegments
            className="accent-tone-picker"
            size="lg"
            aria-label="选择强调色调"
            value={config.accent}
            onValueChange={(accent) => update({ accent })}
            items={ACCENT_TONES.map((tone) => ({
              value: tone.id,
              label: (
                <span className="accent-tone-option">
                  <span
                    className="accent-swatch"
                    style={{ background: theme === "dark" ? tone.swatchDark : tone.swatchLight }}
                    aria-hidden="true"
                  />
                  <span>{tone.label}</span>
                </span>
              ),
            }))}
          />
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
            <Switch
              checked={config.companion}
              aria-labelledby="ap-egg-title"
              onCheckedChange={(companion) => update({ companion })}
            />
          </div>
        </section>
      </Modal.Body>
    </Modal>
  )
}
