import { useEffect, useId, useState } from "react"
import { createRoot } from "react-dom/client"
import {
  ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, ChevronRight, CircleAlert, CircleCheck,
  Clock3, Download, FileCode2, FileText, History, LibraryBig, PanelLeft, Plus, Presentation, Printer, Search,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { exportUrl } from "./api"
import { ActionDialog, ErrorNotice } from "./common"
import { LessonDesign, stageId } from "./lesson-design"
import { LessonHistory } from "./lesson-history"
import { LessonSlides } from "./lesson-slides"
import { useStudio } from "./use-studio"

const views = [
  ["design", "教学设计", FileText],
  ["slides", "互动课件", Presentation],
  ["history", "历史与对比", History],
]

function TopicLibrary({ studio, query, onQuery, onSelect, onImport }) {
  const queryId = useId()
  const keyword = query.trim().toLocaleLowerCase()
  const matches = (item) => !keyword || [item.topic, item.textbook, item.grade]
    .some((value) => String(value || "").toLocaleLowerCase().includes(keyword))
  const topics = studio.library.topics.filter(matches)
  const builtins = studio.library.builtins.filter(matches)

  return (
    <div className="library">
      <div className="brand">
        <div className="brand-mark"><BookOpen aria-hidden="true" size={19} /></div>
        <div><div className="brand-name">数学备课工坊</div><div className="brand-caption">课题库</div></div>
      </div>

      <label className="library-search" htmlFor={queryId}>
        <Search aria-hidden="true" size={16} />
        <Input id={queryId} type="search" value={query} onChange={(event) => onQuery(event.target.value)}
          aria-label="搜索课题" placeholder="搜索课题" autoComplete="off" />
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
                <Button variant="ghost" className="topic-link" disabled={studio.busy}
                  aria-current={studio.entry?.topicId === topic.id ? "page" : undefined} onClick={() => onSelect(topic.id)}>
                  <span className="topic-link-copy">
                    <strong>{topic.topic}</strong>
                    <small>{[topic.grade || topic.textbook, topic.slideCount + " 页", topic.hasDraft && "草稿"].filter(Boolean).join(" · ")}</small>
                  </span>
                  <ChevronRight aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </section>

        {builtins.length > 0 && (
          <section aria-label="内置课例">
            <h2>内置课例</h2>
            <ul>
              {builtins.map((item) => (
                <li key={item.key}>
                  <Button variant="ghost" className="builtin-link" disabled={studio.busy}
                    onClick={() => onImport(item.key)} aria-label={"打开课例 " + item.topic}>
                    <span>{item.topic}</span><Plus aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

function ExportMenu({ entry }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="export-trigger" disabled={!entry}
          title={entry?.isDraft ? "导出已保存的第 " + entry.version + " 版" : undefined}>
          <Download aria-hidden="true" />导出<ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      {entry && (
        <DropdownMenuContent align="end" className="export-menu">
          <DropdownMenuItem asChild><a href={exportUrl(entry, "docx")}><FileText />Word 教案</a></DropdownMenuItem>
          <DropdownMenuItem asChild><a href={exportUrl(entry, "html")}><FileCode2 />离线 HTML 课件</a></DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={exportUrl(entry, "print")} target="_blank" rel="noopener"><Printer />打印 / PDF</a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      )}
    </DropdownMenu>
  )
}

function Connection({ state }) {
  const label = { connecting: "连接中", online: "已连接", offline: "连接中断" }[state]
  return <span className="connection" data-state={state} role="status" title={label}>
    <i aria-hidden="true" /><span>{label}</span>
  </span>
}

function LessonBanner({ entry, onStage }) {
  const { lesson, version, isDraft, historical } = entry
  const stages = lesson.design.process || []
  const total = stages.reduce((sum, stage) => sum + (Number(stage.minutes) || 0), 0)
  return (
    <header className="lesson-banner">
      <div className="banner-title">
        <h1>{lesson.topic}</h1>
        <div className="lesson-meta">
          <span><Clock3 />{lesson.duration} 分钟</span>
          <span><Presentation />{lesson.slides.length} 页课件</span>
          <span>{lesson.type}</span>
          <Badge className="banner-version">{historical ? "预览" : ""}第 {version} 版{isDraft ? " · 草稿" : ""}</Badge>
        </div>
      </div>
      {stages.length > 0 && total > 0 && (
        <div className="rhythm">
          <div className="rhythm-caption"><span>课堂节奏</span><span>{total} 分钟</span></div>
          <div className="rhythm-track" aria-label="课堂各环节时长">
            {stages.map((stage, index) => (
              <button type="button" key={stage.id} data-tone={index % 6} onClick={() => onStage(stage.id)}
                style={{ flexGrow: Math.max(1, stage.minutes) }}
                aria-label={stage.stage + "，" + stage.minutes + " 分钟"}
                title={stage.stage + " · " + stage.minutes + " 分钟"}>
                {stage.minutes}
              </button>
            ))}
          </div>
          <div className="rhythm-ends"><span>{stages[0].stage}</span><span>{stages.at(-1).stage}</span></div>
        </div>
      )}
    </header>
  )
}

function HomeState({ studio, onImport }) {
  if (!studio.ready) return <div className="loading-panel" role="status"><div className="loading-line" />正在读取课题库…</div>
  if (studio.loadError) return <ErrorNotice onRetry={studio.boot}>课题库读取失败 · {studio.loadError}</ErrorNotice>
  return (
    <section className="empty-workspace">
      <div className="empty-mark"><LibraryBig aria-hidden="true" size={28} /></div>
      <h1>开始备课</h1>
      <p>从课题库打开已有教案，或从内置课例开始。</p>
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
  const [query, setQuery] = useState("")
  const [view, setView] = useState("design")
  const [page, setPage] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [action, setAction] = useState(null)
  const { entry } = studio

  useEffect(() => {
    const rich = window.MathLessonRich
    rich.ensureKatex(() => rich.hydrateMath(document.getElementById("studio-root")))
  }, [])

  useEffect(() => { setPage(0) }, [entry?.topicId])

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
      setView("design")
      window.scrollTo({ top: 0 })
    } catch (error) {
      studio.notify(error.message, "error")
    }
  }

  function jumpToSlide(index) {
    setPage(index)
    setView("slides")
    requestAnimationFrame(() => document.getElementById("lesson-tabs")?.scrollIntoView({ block: "start" }))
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
    studio, query, onQuery: setQuery, onSelect: changeTopic, onImport: importTopic,
  }

  return (
    <div className="studio-shell">
      <a className="skip-navigation" href="#studio-content">跳到工作区</a>
      <aside className="desktop-library" aria-label="课题库"><TopicLibrary {...libraryProps} /></aside>
      <main className="studio-workspace" id="studio-content" tabIndex={-1}>
        <div className="workbench-bar">
          <div className="workbench-inner">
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
            <div className="breadcrumb" aria-label="课程位置">
              {entry ? <>
                <span>{entry.lesson.textbook}</span>
                {entry.lesson.grade && <><ChevronRight aria-hidden="true" /><strong>{entry.lesson.grade}</strong></>}
              </> : <strong>备课工作台</strong>}
            </div>
            <div className="workbench-actions">
              <Connection state={studio.connection} />
              <ExportMenu entry={entry} />
            </div>
          </div>
        </div>

        <div className="workspace-inner">
          {entry ? (
            <>
              <LessonBanner entry={entry} onStage={jumpToStage} />
              {entry.historical && (
                <div className="historical-banner">
                  <History aria-hidden="true" size={18} /><span>正在预览历史版本。可在历史记录中恢复此版。</span>
                  <Button size="sm" variant="outline" disabled={studio.busy} onClick={() => changeTopic(entry.topicId)}>
                    <ArrowLeft aria-hidden="true" />返回当前版本
                  </Button>
                </div>
              )}
              <Tabs value={view} onValueChange={setView} id="lesson-tabs" className="workspace-tabs">
                <div className="tabs-rail">
                  <TabsList variant="line" aria-label="课题工作区" className="workspace-tablist">
                    {views.map(([id, label, Icon]) => (
                      <TabsTrigger key={id} value={id}><Icon aria-hidden="true" />{label}</TabsTrigger>
                    ))}
                  </TabsList>
                </div>
                <TabsContent value="design" className="workspace-panel">
                  <LessonDesign studio={studio} onSlide={jumpToSlide} onAction={setAction} />
                </TabsContent>
                <TabsContent value="slides" className="workspace-panel">
                  <LessonSlides entry={entry} page={page} onPage={setPage} saveAnnotations={studio.saveAnnotations} />
                </TabsContent>
                <TabsContent value="history" className="workspace-panel">
                  <LessonHistory key={entry.topicId} studio={studio} onAction={setAction}
                    onPreview={(version) => changeTopic(entry.topicId, version)} />
                </TabsContent>
              </Tabs>
            </>
          ) : <HomeState studio={studio} onImport={importTopic} />}
        </div>
      </main>

      {action && <ActionDialog key={action.title} action={action} onClose={() => setAction(null)} />}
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
