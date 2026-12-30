import { useEffect, useId, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import {
  ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, CircleAlert, CircleCheck, Clock3,
  Download, FileText, History, LibraryBig, Moon, PanelLeft, PanelLeftClose, PanelLeftOpen, Plus, Presentation,
  Printer, SlidersHorizontal, Star, Sun,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  Button, Glass, Menu, Modal, SearchField, Sidebar, SidebarContent,
  SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, Toolbar,
} from "glisse"
import { exportUrl } from "./api"
import { allowsGlassMotion, GlassList, GlassSegments, GlassTrack, playGlassFeedback } from "./glass-list"
import { useAppearance } from "./appearance"
import { AppearancePanel } from "./appearance-panel"
import { ActionDialog, ErrorNotice } from "./common"
import { LessonDesign, stageId } from "./lesson-design"
import { LessonHistory } from "./lesson-history"
import { LessonSlides } from "./lesson-slides"
import { ObsidianBackdrop } from "./obsidian-backdrop"
import { PixelCompanion } from "./pixel-companion"
import { useStudio } from "./use-studio"

const views = [
  { value: "design", label: <><FileText aria-hidden="true" />教学设计</> },
  { value: "slides", label: <><Presentation aria-hidden="true" />互动课件</> },
  { value: "history", label: <><History aria-hidden="true" />历史与对比</> },
]

const themes = [
  { value: "light", label: <span title="明亮主题"><Sun aria-hidden="true" /><span className="sr-only">切换到明亮主题</span></span> },
  { value: "dark", label: <span title="深色主题"><Moon aria-hidden="true" /><span className="sr-only">切换到深色主题</span></span> },
]

const SIDEBAR_DEFAULT_WIDTH = 256
const SIDEBAR_MIN_WIDTH = 204
const SIDEBAR_MAX_WIDTH = 420

function clampSidebarWidth(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return SIDEBAR_DEFAULT_WIDTH
  const viewportMax = typeof window !== "undefined"
    ? Math.max(SIDEBAR_MIN_WIDTH, Math.floor(window.innerWidth * 0.42))
    : SIDEBAR_MAX_WIDTH
  return Math.round(Math.min(Math.min(SIDEBAR_MAX_WIDTH, viewportMax), Math.max(SIDEBAR_MIN_WIDTH, num)))
}

function TopicLibrary({
  studio, query, onQuery, onSelect, onImport, searchRef, presetLabel, onOpenAppearance, onCollapseSidebar,
}) {
  const queryId = useId()
  const keyword = query.trim().toLocaleLowerCase()
  const matches = (item) => !keyword || [item.topic, item.textbook, item.grade]
    .some((value) => String(value || "").toLocaleLowerCase().includes(keyword))
  const topics = studio.library.topics.filter(matches)
  const builtins = studio.library.builtins.filter(matches)
  const activeTopic = studio.entry?.topicId

  return (
    <div className="library">
      <SidebarHeader className="library-header">
        <div className="brand">
          <div className="brand-mark"><BookOpen aria-hidden="true" size={18} /></div>
          <div className="brand-copy">
            <div className="brand-name">数学备课工坊</div>
            <div className="brand-caption">Math Lesson Studio</div>
          </div>
          {onCollapseSidebar && (
            <Button
              type="button"
              className="sidebar-collapse-btn"
              size="sm"
              icon={<PanelLeftClose aria-hidden="true" />}
              aria-expanded={true}
              aria-label="收起课题库侧边栏"
              title="收起侧边栏"
              onClick={onCollapseSidebar}
            />
          )}
        </div>
        <div className="library-search">
          <SearchField
            ref={searchRef}
            id={queryId}
            size="lg"
            value={query}
            onValueChange={onQuery}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.preventDefault()
                onQuery("")
                event.currentTarget.blur()
              }
            }}
            trailing={!query && <kbd className="prism-kbd" aria-hidden="true">/</kbd>}
            aria-label="搜索课题"
            placeholder="搜索课题"
            autoComplete="off"
          />
        </div>
      </SidebarHeader>

      <SidebarContent className="library-list">
        <SidebarGroup aria-label="我的课题">
          <SidebarGroupContent>
            <h2>我的课题</h2>
            {!topics.length && (
              <p className="library-empty">{!studio.ready ? "正在读取…" : keyword ? "没有匹配的课题。" : "从下方打开课例，或在 Codex 中备一节新课。"}</p>
            )}
            <GlassList as={SidebarMenu} active={activeTopic} className="topic-track">
              {topics.map((topic) => (
                <SidebarMenuItem key={topic.id}>
                  <SidebarMenuButton
                    className="topic-link"
                    size="lg"
                    disabled={studio.busy}
                    isActive={activeTopic === topic.id}
                    data-glass-option={activeTopic === topic.id ? "selected" : ""}
                    onClick={() => onSelect(topic.id)}
                  >
                    <span className="topic-link-copy">
                      <strong title={topic.topic}>{topic.topic}</strong>
                      <span className="topic-link-meta">
                        <Badge variant="secondary" title={[topic.textbook, topic.grade].filter(Boolean).join(" · ")}>
                          {topic.variant || topic.textbook || topic.grade}
                        </Badge>
                        <small>{topic.slideCount || 0} 页{topic.hasDraft ? " · 草稿" : ""}</small>
                      </span>
                    </span>
                    <span className="topic-versions">
                      <Badge variant="outline" className="version-chip">v{topic.currentVersion}</Badge>
                      {topic.pinnedCount > 0 && <Star className="topic-star" aria-label="含加星版本" />}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </GlassList>
          </SidebarGroupContent>
        </SidebarGroup>

        {builtins.length > 0 && (
          <SidebarGroup className="builtin-group">
            <details open>
              <summary><span>内置互动课例</span><span>{builtins.length} <ChevronDown aria-hidden="true" size={14} /></span></summary>
              <SidebarGroupContent>
                <SidebarMenu>
                  {builtins.map((item) => (
                    <SidebarMenuItem key={item.key}>
                      <SidebarMenuButton
                        className="builtin-link"
                        disabled={studio.busy}
                        onClick={() => onImport(item.key)}
                        title="如有同名课题，单独打开课堂示例，保留原有备课"
                        aria-label={"打开课例 " + item.topic}
                      >
                        <span>{item.topic}</span><Plus aria-hidden="true" />
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </details>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="library-footer">
        <Button size="lg" className="appearance-dock-btn" onClick={onOpenAppearance}>
          <span className="appearance-dock-left">
            <span className="appearance-dock-dot" aria-hidden="true" />
            <span>外观与光学</span>
          </span>
          <span className="appearance-dock-tag">{presetLabel}</span>
        </Button>
      </SidebarFooter>
    </div>
  )
}

function ExportActions({ entry, appearance }) {
  const label = entry?.isDraft ? "导出已保存的第 " + entry.version + " 版" : "导出离线 HTML 课件"
  return (
    <div className="export-actions">
      {entry ? (
        <a href={exportUrl(entry, "html", appearance)} className="export-primary" title={label} aria-label="导出课件">
          <Glass className="export-material" aria-hidden="true" />
          <Download aria-hidden="true" /><span>导出课件</span>
        </a>
      ) : (
        <Button size="md" variant="filled" disabled className="export-primary" aria-label="导出课件" icon={<Download aria-hidden="true" />}>
          <span>导出课件</span>
        </Button>
      )}
      {entry ? (
        <Menu
          className="export-more"
          aria-label="更多导出选项"
          icon={<ChevronDown aria-hidden="true" />}
          align="end"
          items={[
            { label: "学生版 HTML", icon: <Presentation aria-hidden="true" />, onSelect: () => location.assign(exportUrl(entry, "html", appearance) + "&audience=student") },
            { label: "Word 教案", icon: <FileText aria-hidden="true" />, onSelect: () => location.assign(exportUrl(entry, "docx")) },
            { label: "打印 / PDF", icon: <Printer aria-hidden="true" />, onSelect: () => window.open(exportUrl(entry, "print"), "_blank", "noopener") },
          ]}
        />
      ) : (
        <Button size="md" disabled aria-label="更多导出选项" icon={<ChevronDown aria-hidden="true" />} />
      )}
    </div>
  )
}

function LessonOverview({ lesson, onStage }) {
  const stages = lesson.design.process || []
  const [chosenStage, setChosenStage] = useState(null)
  const activeStage = stages.find((stage) => stage.id === chosenStage) || stages[0]
  const total = stages.reduce((sum, stage) => sum + (Number(stage.minutes) || 0), 0)
  return (
    <Glass className="lesson-banner" variant="regular" role="region" aria-label="课堂信息">
      <div className="banner-title">
        <h2>课堂安排</h2>
        <div className="lesson-meta">
          <span><Clock3 aria-hidden="true" />{lesson.duration} 分钟</span>
          <span><Presentation aria-hidden="true" />{lesson.slides.length} 页课件</span>
          <span>{lesson.type}</span>
        </div>
      </div>
      {stages.length > 0 && total > 0 && (
        <div className="rhythm">
          <div className="rhythm-caption"><span>课堂节奏</span><span>合计 {total} 分钟</span></div>
          <GlassTrack
            className="rhythm-track"
            active={activeStage?.id}
          >
            <div className="rhythm-options" role="group" aria-label="课堂各环节时长">
              {stages.map((stage, index) => (
                <button
                  type="button"
                  key={stage.id}
                  data-tone={index % 6}
                  data-glass-option={activeStage?.id === stage.id ? "selected" : ""}
                  aria-pressed={activeStage?.id === stage.id}
                  onClick={() => {
                    setChosenStage(stage.id)
                    onStage(stage.id)
                  }}
                  style={{ flexGrow: Math.max(1, stage.minutes) }}
                  aria-label={stage.stage + "，" + stage.minutes + " 分钟"}
                  title={stage.stage + " · " + stage.minutes + " 分钟"}
                >
                  <span>{stage.minutes}</span>
                </button>
              ))}
            </div>
          </GlassTrack>
          <div className="rhythm-ends"><span>{stages[0].stage}</span><span>{stages.at(-1).stage}</span></div>
        </div>
      )}
    </Glass>
  )
}

function HomeState({ studio, onImport }) {
  if (!studio.ready) return <div className="loading-panel" role="status"><div className="loading-line" />正在读取课题库…</div>
  if (studio.loadError) return <ErrorNotice onRetry={studio.boot}>课题库读取失败 · {studio.loadError}</ErrorNotice>
  return (
    <Glass className="empty-workspace" variant="regular">
      <div className="empty-mark"><LibraryBig aria-hidden="true" size={26} /></div>
      <h2>开始备课</h2>
      <p>从左侧课题库打开已有教案，或点击下方内置精品课例快速进入教学设计与互动课件舞台。</p>
      <ul className="empty-lessons">
        {studio.library.builtins.map((item) => (
          <li key={item.key}>
            <Button size="lg" disabled={studio.busy} onClick={() => onImport(item.key)}>
              <span>{item.topic}</span><ArrowUpRight aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </Glass>
  )
}

function Studio() {
  const studio = useStudio()
  const appearance = useAppearance()
  const [query, setQuery] = useState("")
  const [view, setView] = useState("design")
  const [page, setPage] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try { return localStorage.getItem("mls-sidebar-open") !== "0" } catch { return true }
  })
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = localStorage.getItem("mls-sidebar-width")
      return saved ? clampSidebarWidth(saved) : SIDEBAR_DEFAULT_WIDTH
    } catch {
      return SIDEBAR_DEFAULT_WIDTH
    }
  })
  const [resizingSidebar, setResizingSidebar] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [action, setAction] = useState(null)
  const desktopSearchRef = useRef(null)
  const sidebarWidthRef = useRef(sidebarWidth)
  sidebarWidthRef.current = sidebarWidth
  const { entry } = studio

  function toggleSidebar() {
    setSidebarOpen((open) => {
      const next = !open
      try { localStorage.setItem("mls-sidebar-open", next ? "1" : "0") } catch {}
      return next
    })
  }

  function persistSidebarWidth(next) {
    const clamped = clampSidebarWidth(next)
    setSidebarWidth(clamped)
    try { localStorage.setItem("mls-sidebar-width", String(clamped)) } catch {}
  }

  function startSidebarResize(event) {
    if (event.button !== 0 || !sidebarOpen) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = sidebarWidthRef.current
    setResizingSidebar(true)
    const previousCursor = document.body.style.cursor
    document.body.style.cursor = "col-resize"

    function onPointerMove(moveEvent) {
      setSidebarWidth(clampSidebarWidth(startWidth + (moveEvent.clientX - startX)))
    }

    function finish() {
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerup", finish)
      window.removeEventListener("pointercancel", finish)
      document.body.style.cursor = previousCursor
      setResizingSidebar(false)
      try { localStorage.setItem("mls-sidebar-width", String(sidebarWidthRef.current)) } catch {}
    }

    window.addEventListener("pointermove", onPointerMove)
    window.addEventListener("pointerup", finish)
    window.addEventListener("pointercancel", finish)
  }

  function onSidebarResizerKeyDown(event) {
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      persistSidebarWidth(sidebarWidthRef.current - 16)
    } else if (event.key === "ArrowRight") {
      event.preventDefault()
      persistSidebarWidth(sidebarWidthRef.current + 16)
    } else if (event.key === "Home" || event.key === "Enter") {
      event.preventDefault()
      persistSidebarWidth(SIDEBAR_DEFAULT_WIDTH)
    }
  }

  useEffect(() => {
    const rich = window.MathLessonRich
    rich.ensureKatex(() => rich.hydrateMath(document.getElementById("studio-root")))
  }, [])

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return
      const tag = event.target?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable) return
      const input = desktopSearchRef.current
      if (input && input.offsetParent !== null) {
        event.preventDefault()
        input.focus()
        input.select()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  useEffect(() => { setPage(0) }, [entry?.topicId])
  useEffect(() => {
    if (entry && page >= entry.lesson.slides.length) setPage(Math.max(0, entry.lesson.slides.length - 1))
  }, [entry, page])

  function switchView(next) {
    setView(next)
    if (next !== view) window.scrollTo({ top: 0 })
  }

  async function changeTopic(id, version = null) {
    try {
      await studio.selectTopic(id, version)
      setDrawerOpen(false)
      setPage(0)
      if (version !== null) setView("slides")
      window.scrollTo({ top: 0 })
    } catch (error) {
      studio.notify(error.message, "error")
    }
  }

  async function importTopic(key) {
    try {
      await studio.importTopic(key)
      setDrawerOpen(false)
      setPage(0)
      switchView("design")
    } catch (error) {
      studio.notify(error.message, "error")
    }
  }

  function jumpToSlide(index) {
    setPage(index)
    switchView("slides")
  }

  function jumpToStage(id) {
    setView("design")
    requestAnimationFrame(() => {
      const stage = document.getElementById(stageId(id))
      stage?.focus({ preventScroll: true })
      stage?.scrollIntoView({ block: "start", behavior: allowsGlassMotion() ? "smooth" : "auto" })
    })
  }

  const libraryProps = {
    studio,
    query,
    onQuery: setQuery,
    onSelect: changeTopic,
    onImport: importTopic,
    presetLabel: appearance.preset.zhLabel,
    onOpenAppearance: () => {
      setDrawerOpen(false)
      setAppearanceOpen(true)
    },
  }

  return (
    <SidebarProvider
      className="studio-shell"
      shortcut={false}
      onClickCapture={playGlassFeedback}
      data-companion={appearance.companion ? "" : undefined}
      data-sidebar-collapsed={sidebarOpen ? undefined : "true"}
      data-sidebar-resizing={resizingSidebar ? "true" : undefined}
      style={{ "--sidebar-open-w": sidebarWidth + "px" }}
    >
      <div className="studio-backdrop" data-glisse-backdrop="" aria-hidden="true">
        <div className="studio-backdrop-light" />
        <div className="studio-backdrop-ambient" />
      </div>
      <ObsidianBackdrop
        theme={appearance.theme}
        palette={appearance.palette}
        accent={appearance.accent}
        ambient={appearance.ambient}
        motion={appearance.motion}
      />
      <a className="skip-navigation" href="#studio-content">跳到工作区</a>
      <aside className="desktop-library" inert={!sidebarOpen}>
        <Sidebar className="library-panel" collapsible="none" aria-label="课题库">
          <TopicLibrary {...libraryProps} searchRef={desktopSearchRef} onCollapseSidebar={toggleSidebar} />
        </Sidebar>
        <div
          className="sidebar-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="拖动调节侧边栏宽度（双击重置）"
          aria-valuemin={SIDEBAR_MIN_WIDTH}
          aria-valuemax={SIDEBAR_MAX_WIDTH}
          aria-valuenow={sidebarWidth}
          tabIndex={sidebarOpen ? 0 : -1}
          title="拖动调节宽度 · 双击重置"
          onPointerDown={startSidebarResize}
          onDoubleClick={() => persistSidebarWidth(SIDEBAR_DEFAULT_WIDTH)}
          onKeyDown={onSidebarResizerKeyDown}
        />
      </aside>
      <SidebarInset className="studio-workspace" id="studio-content" tabIndex={-1}>
        <header className="workbench-bar">
          <Glass className="workbench-material" variant="regular" aria-hidden="true" />
          <Toolbar
            className="workbench-inner"
            aria-label="工作台"
            data-has-lesson={Boolean(entry)}
            items={[
              <div className="workbench-identity">
                {!sidebarOpen && (
                  <Button
                    className="sidebar-toggle"
                    icon={<PanelLeftOpen aria-hidden="true" />}
                    aria-expanded={false}
                    aria-label="展开课题库侧边栏"
                    title="展开侧边栏"
                    onClick={toggleSidebar}
                  />
                )}
                <Button
                  className="library-toggle"
                  size="md"
                  icon={<PanelLeft aria-hidden="true" />}
                  aria-label="打开课题库"
                  aria-haspopup="dialog"
                  aria-expanded={drawerOpen}
                  onClick={() => setDrawerOpen(true)}
                />
                <div className="workbench-title">
                  <div className="title-line">
                    <h1 title={entry?.lesson.topic}>{entry ? [entry.lesson.topic,entry.lesson.variant].filter(Boolean).join(" · ") : "备课工作台"}</h1>
                    {entry && (
                      <Badge className="banner-version" variant="secondary">
                        {entry.historical ? "预览 · " : ""}v{entry.version}{entry.isDraft ? " · 草稿" : ""}
                      </Badge>
                    )}
                  </div>
                  {entry && <p>{[entry.lesson.textbook, entry.lesson.grade].filter(Boolean).join(" · ")}</p>}
                </div>
              </div>,
              entry ? (
                <GlassSegments
                  className="workspace-tablist"
                  size="lg"
                  aria-label="课题工作区"
                  items={views}
                  value={view}
                  onValueChange={switchView}
                />
              ) : null,
              <div className="workbench-actions">
                <GlassSegments
                  className="theme-switch"
                  size="sm"
                  aria-label="明暗主题快捷切换"
                  items={themes}
                  value={appearance.theme}
                  onValueChange={appearance.selectTheme}
                />
                <Button
                  className="appearance-trigger"
                  size="md"
                  icon={<SlidersHorizontal aria-hidden="true" />}
                  aria-label="外观与光学设置"
                  title={"外观设置 · " + appearance.preset.zhLabel}
                  onClick={() => setAppearanceOpen(true)}
                />
                <ExportActions entry={entry} appearance={appearance} />
              </div>,
            ].filter(Boolean)}
          />
        </header>

        <div className="workspace-inner">
          {entry ? (
            <>
              {entry.historical && (
                <Glass className="historical-banner" variant="regular">
                  <History aria-hidden="true" size={17} /><span>正在预览历史版本</span>
                  <Button size="sm" icon={<ArrowLeft aria-hidden="true" />} disabled={studio.busy} onClick={() => changeTopic(entry.topicId)}>
                    返回当前版本
                  </Button>
                </Glass>
              )}
              {view === "design" && <div className="workspace-panel">
                <LessonOverview key={entry.topicId} lesson={entry.lesson} onStage={jumpToStage} />
                <LessonDesign studio={studio} onSlide={jumpToSlide} onAction={setAction} />
              </div>}
              {view === "slides" && <div className="workspace-panel">
                <LessonSlides
                  studio={studio}
                  entry={entry}
                  page={page}
                  onPage={setPage}
                  saveAnnotations={studio.saveAnnotations}
                  appearance={appearance}
                  onAction={setAction}
                />
              </div>}
              {view === "history" && <div className="workspace-panel">
                <LessonHistory
                  key={entry.topicId}
                  studio={studio}
                  onAction={setAction}
                  onPreview={(version) => changeTopic(entry.topicId, version)}
                />
              </div>}
            </>
          ) : (
            <HomeState studio={studio} onImport={importTopic} />
          )}
        </div>
      </SidebarInset>

      <Modal className="library-drawer" title="课题库" closeButton={false} open={drawerOpen} onOpenChange={setDrawerOpen}>
        <Modal.Header className="library-drawer-heading">
          <Modal.Title>课题库</Modal.Title>
          <Modal.Close aria-label="关闭课题库" />
        </Modal.Header>
        <Modal.Body>
          <TopicLibrary {...libraryProps} />
        </Modal.Body>
      </Modal>
      <AppearancePanel open={appearanceOpen} onOpenChange={setAppearanceOpen} appearance={appearance} />
      {action && <ActionDialog key={action.title} action={action} onClose={() => setAction(null)} />}
      <PixelCompanion enabled={appearance.companion} />

      <div className="notice-space" aria-live="polite" aria-atomic="true">
        {studio.notice && (
          <Glass className="notice" variant="regular" data-kind={studio.notice.kind}>
            {studio.notice.kind === "error" ? <CircleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
            <span>{studio.notice.text}</span>
          </Glass>
        )}
      </div>
    </SidebarProvider>
  )
}

createRoot(document.getElementById("studio-root")).render(<Studio />)
