import { useEffect, useId, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import {
  ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, CircleAlert, CircleCheck, Clock3,
  Download, FileText, History, LibraryBig, Moon, PanelLeft, Plus, Presentation,
  Printer, Search, SlidersHorizontal, Star, Sun,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { exportUrl } from "./api"
import { useAppearance } from "./appearance"
import { AppearancePanel } from "./appearance-panel"
import { ActionDialog, ErrorNotice } from "./common"
import { LessonDesign, stageId } from "./lesson-design"
import { LessonHistory } from "./lesson-history"
import { LessonSlides } from "./lesson-slides"
import { PixelCompanion } from "./pixel-companion"
import { mountPrismRim } from "./prism-rim"
import { useStudio } from "./use-studio"

const views = [
  ["design", "教学设计", FileText],
  ["slides", "互动课件", Presentation],
  ["history", "历史与对比", History],
]

function TopicLibrary({ studio, query, onQuery, onSelect, onImport, searchRef, presetLabel, onOpenAppearance }) {
  const queryId = useId()
  const keyword = query.trim().toLocaleLowerCase()
  const matches = (item) => !keyword || [item.topic, item.textbook, item.grade]
    .some((value) => String(value || "").toLocaleLowerCase().includes(keyword))
  const topics = studio.library.topics.filter(matches)
  const builtins = studio.library.builtins.filter(matches)

  return (
    <div className="library">
      <div className="brand">
        <div className="brand-mark"><BookOpen aria-hidden="true" size={18} /></div>
        <div>
          <div className="brand-name">数学备课工坊</div>
          <div className="brand-caption">Math Lesson Studio</div>
        </div>
      </div>

      <label className="library-search" htmlFor={queryId}>
        <Search aria-hidden="true" size={14} />
        <Input
          ref={searchRef}
          id={queryId}
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              onQuery("")
              event.currentTarget.blur()
            }
          }}
          aria-label="搜索课题"
          placeholder="搜索课题"
          autoComplete="off"
        />
        {!query && <kbd className="prism-kbd search-kbd" aria-hidden="true">/</kbd>}
      </label>

      <div className="library-list">
        <section aria-label="我的课题">
          <h2>我的课题</h2>
          {!topics.length && (
            <p className="library-empty">{!studio.ready ? "正在读取…" : keyword ? "没有匹配的课题。" : "从下方打开课例，或在 Codex 中备一节新课。"}</p>
          )}
          <ul>
            {topics.map((topic) => (
              <li key={topic.id}>
                <Button
                  variant="ghost"
                  className="topic-link"
                  disabled={studio.busy}
                  aria-current={studio.entry?.topicId === topic.id ? "page" : undefined}
                  onClick={() => onSelect(topic.id)}
                >
                  <span className="topic-link-copy">
                    <strong>{topic.topic}</strong>
                    <span className="topic-link-meta">
                      <Badge variant="secondary" title={[topic.textbook, topic.grade].filter(Boolean).join(" · ")}>
                        {topic.textbook || topic.grade}
                      </Badge>
                      <small>{topic.slideCount || 0} 页{topic.hasDraft ? " · 草稿" : ""}</small>
                    </span>
                  </span>
                  <span className="topic-versions">
                    <Badge variant="outline" className="version-chip">v{topic.currentVersion}</Badge>
                    {topic.pinnedCount > 0 && <Star className="topic-star" aria-label="含加星版本" />}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </section>

        {builtins.length > 0 && (
          <details className="builtin-group" open>
            <summary><span>内置课例</span><span>{builtins.length} <ChevronDown aria-hidden="true" size={14} /></span></summary>
            <ul>
              {builtins.map((item) => (
                <li key={item.key}>
                  <Button
                    variant="ghost"
                    className="builtin-link"
                    disabled={studio.busy}
                    onClick={() => onImport(item.key)}
                    aria-label={"打开课例 " + item.topic}
                  >
                    <span>{item.topic}</span><Plus aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="library-footer">
        <button type="button" className="appearance-dock-btn" onClick={onOpenAppearance}>
          <span className="appearance-dock-left">
            <span className="appearance-dock-dot" aria-hidden="true" />
            <span>外观与光学</span>
          </span>
          <span className="appearance-dock-tag">{presetLabel}</span>
        </button>
      </div>
    </div>
  )
}

function ThemeSwitch({ theme, onTheme }) {
  return (
    <div
      className="theme-switch segmented"
      role="group"
      aria-label="明暗主题快捷切换"
      style={{ "--segments": 2, "--segment": theme === "dark" ? 1 : 0 }}
    >
      <button
        type="button"
        aria-pressed={theme === "light"}
        aria-label="切换到明亮主题"
        title="明亮主题"
        onClick={() => onTheme("light")}
      >
        <Sun aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-pressed={theme === "dark"}
        aria-label="切换到深色主题"
        title="深色主题"
        onClick={() => onTheme("dark")}
      >
        <Moon aria-hidden="true" />
      </button>
    </div>
  )
}

function ViewSwitch({ view }) {
  return (
    <TabsList
      aria-label="课题工作区"
      className="workspace-tablist segmented"
      style={{ "--segments": views.length, "--segment": Math.max(0, views.findIndex(([id]) => id === view)) }}
    >
      {views.map(([id, label, Icon]) => (
        <TabsTrigger key={id} value={id}>
          <Icon aria-hidden="true" />{label}
        </TabsTrigger>
      ))}
    </TabsList>
  )
}

function ExportActions({ entry, appearance }) {
  const label = entry?.isDraft ? "导出已保存的第 " + entry.version + " 版" : "导出离线 HTML 课件"
  return (
    <div className="export-actions">
      {entry
        ? (
          <Button asChild className="export-primary" title={label}>
            <a href={exportUrl(entry, "html", appearance)} aria-label="导出课件">
              <Download aria-hidden="true" /><span>导出课件</span>
            </a>
          </Button>
        )
        : (
          <Button disabled className="export-primary">
            <Download aria-hidden="true" /><span>导出课件</span>
          </Button>
        )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="export-more" size="icon" aria-label="更多导出选项" title="更多导出选项" disabled={!entry}>
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        {entry && (
          <DropdownMenuContent align="end" className="export-menu">
            <DropdownMenuItem asChild><a href={exportUrl(entry, "docx")}><FileText />Word 教案</a></DropdownMenuItem>
            <DropdownMenuItem asChild><a href={exportUrl(entry, "print")} target="_blank" rel="noopener"><Printer />打印 / PDF</a></DropdownMenuItem>
          </DropdownMenuContent>
        )}
      </DropdownMenu>
    </div>
  )
}

function Connection({ state }) {
  const label = { connecting: "连接中", online: "已连接", offline: "连接中断" }[state]
  return (
    <span className="connection" data-state={state} role="status" title={label}>
      <i aria-hidden="true" /><span className="sr-only">{label}</span>
    </span>
  )
}

function LessonOverview({ lesson, onStage }) {
  const stages = lesson.design.process || []
  const total = stages.reduce((sum, stage) => sum + (Number(stage.minutes) || 0), 0)
  return (
    <section className="lesson-banner" data-prism-rim="" aria-label="课堂信息">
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
          <div className="rhythm-track" aria-label="课堂各环节时长">
            {stages.map((stage, index) => (
              <button
                type="button"
                key={stage.id}
                data-tone={index % 6}
                onClick={() => onStage(stage.id)}
                style={{ flexGrow: Math.max(1, stage.minutes) }}
                aria-label={stage.stage + "，" + stage.minutes + " 分钟"}
                title={stage.stage + " · " + stage.minutes + " 分钟"}
              >
                {stage.minutes}
              </button>
            ))}
          </div>
          <div className="rhythm-ends"><span>{stages[0].stage}</span><span>{stages.at(-1).stage}</span></div>
        </div>
      )}
    </section>
  )
}

function HomeState({ studio, onImport }) {
  if (!studio.ready) return <div className="loading-panel" role="status"><div className="loading-line" />正在读取课题库…</div>
  if (studio.loadError) return <ErrorNotice onRetry={studio.boot}>课题库读取失败 · {studio.loadError}</ErrorNotice>
  return (
    <section className="empty-workspace" data-prism-rim="">
      <div className="empty-mark"><LibraryBig aria-hidden="true" size={26} /></div>
      <h2>开始备课</h2>
      <p>从左侧课题库打开已有教案，或点击下方内置精品课例快速进入教学设计与互动课件舞台。</p>
      <ul className="empty-lessons">
        {studio.library.builtins.map((item) => (
          <li key={item.key}>
            <Button variant="ghost" disabled={studio.busy} onClick={() => onImport(item.key)}>
              <span>{item.topic}</span><ArrowUpRight aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Studio() {
  const studio = useStudio()
  const appearance = useAppearance()
  const [query, setQuery] = useState("")
  const [view, setView] = useState("design")
  const [page, setPage] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [action, setAction] = useState(null)
  const desktopSearchRef = useRef(null)
  const { entry } = studio

  useEffect(() => {
    const rich = window.MathLessonRich
    rich.ensureKatex(() => rich.hydrateMath(document.getElementById("studio-root")))
  }, [])

  useEffect(() => mountPrismRim(), [])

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
      stage?.scrollIntoView({ block: "start" })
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
    <div className="studio-shell">
      <a className="skip-navigation" href="#studio-content">跳到工作区</a>
      <aside className="desktop-library" aria-label="课题库">
        <TopicLibrary {...libraryProps} searchRef={desktopSearchRef} />
      </aside>
      <main className="studio-workspace" id="studio-content" tabIndex={-1}>
        <Tabs value={view} onValueChange={switchView} id="lesson-tabs" className="workspace-tabs">
          <header className="workbench-bar" data-prism-rim="">
            <div className="workbench-inner" data-has-lesson={Boolean(entry)}>
              <div className="workbench-identity">
                <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
                  <DialogTrigger asChild>
                    <Button className="library-toggle" variant="outline" size="icon" aria-label="打开课题库">
                      <PanelLeft aria-hidden="true" />
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="library-drawer">
                    <DialogTitle className="sr-only">课题库</DialogTitle>
                    <DialogDescription className="sr-only">查找并打开教案与课件</DialogDescription>
                    <TopicLibrary {...libraryProps} />
                  </DialogContent>
                </Dialog>
                <div className="workbench-title">
                  <div className="title-line">
                    <h1 title={entry?.lesson.topic}>{entry?.lesson.topic || "备课工作台"}</h1>
                    {entry && (
                      <Badge className="banner-version" variant="secondary">
                        {entry.historical ? "预览 · " : ""}v{entry.version}{entry.isDraft ? " · 草稿" : ""}
                      </Badge>
                    )}
                  </div>
                  {entry && <p>{[entry.lesson.textbook, entry.lesson.grade].filter(Boolean).join(" · ")}</p>}
                </div>
              </div>
              {entry && <ViewSwitch view={view} />}
              <div className="workbench-actions">
                <ThemeSwitch theme={appearance.theme} onTheme={appearance.selectTheme} />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="appearance-trigger"
                  aria-label="外观与光学设置"
                  title={"外观设置 · " + appearance.preset.zhLabel}
                  onClick={() => setAppearanceOpen(true)}
                >
                  <SlidersHorizontal aria-hidden="true" size={14} />
                </Button>
                <ExportActions entry={entry} appearance={appearance} />
                <Connection state={studio.connection} />
              </div>
            </div>
          </header>

          <div className="workspace-inner">
            {entry ? (
              <>
                {entry.historical && (
                  <div className="historical-banner">
                    <History aria-hidden="true" size={17} /><span>正在预览历史版本</span>
                    <Button size="sm" variant="outline" disabled={studio.busy} onClick={() => changeTopic(entry.topicId)}>
                      <ArrowLeft aria-hidden="true" />返回当前版本
                    </Button>
                  </div>
                )}
                <TabsContent value="design" className="workspace-panel">
                  <LessonOverview lesson={entry.lesson} onStage={jumpToStage} />
                  <LessonDesign studio={studio} onSlide={jumpToSlide} onAction={setAction} />
                </TabsContent>
                <TabsContent value="slides" className="workspace-panel">
                  <LessonSlides
                    studio={studio}
                    entry={entry}
                    page={page}
                    onPage={setPage}
                    saveAnnotations={studio.saveAnnotations}
                    appearance={appearance}
                    onAction={setAction}
                  />
                </TabsContent>
                <TabsContent value="history" className="workspace-panel">
                  <LessonHistory
                    key={entry.topicId}
                    studio={studio}
                    onAction={setAction}
                    onPreview={(version) => changeTopic(entry.topicId, version)}
                  />
                </TabsContent>
              </>
            ) : (
              <HomeState studio={studio} onImport={importTopic} />
            )}
          </div>
        </Tabs>
      </main>

      <AppearancePanel open={appearanceOpen} onOpenChange={setAppearanceOpen} appearance={appearance} />
      {action && <ActionDialog key={action.title} action={action} onClose={() => setAction(null)} />}
      <PixelCompanion enabled={appearance.companion} />

      <div className="notice-space" aria-live="polite" aria-atomic="true">
        {studio.notice && (
          <div className="notice" data-kind={studio.notice.kind}>
            {studio.notice.kind === "error" ? <CircleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
            <span>{studio.notice.text}</span>
          </div>
        )}
      </div>
    </div>
  )
}

createRoot(document.getElementById("studio-root")).render(<Studio />)
