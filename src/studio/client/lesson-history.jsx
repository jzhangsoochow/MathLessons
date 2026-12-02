import { useEffect, useState } from "react"
import { Clock3, Ellipsis, Play, RotateCcw, Star } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { request, topicPath } from "./api"
import { ErrorNotice, formatDate } from "./common"

const sourceLabels = {
  builtin: "内置课例", "codex-generate": "Codex 生成", "codex-update": "Codex 修改",
  manual: "手动编辑", restore: "版本恢复",
}

const processLabels = { added: "新增环节", removed: "删除环节", modified: "修改环节" }
const slideLabels = { added: "新增课件", removed: "删除课件", moved: "课件调序", modified: "修改课件" }

function SummaryPair({ before, after }) {
  const hasBefore = before != null && String(before).trim() !== ""
  const hasAfter = after != null && String(after).trim() !== ""
  if (!hasBefore && !hasAfter) return null
  return (
    <div className="diff-pair">
      {hasBefore && <div className="diff-before"><strong>修改前</strong><p>{before}</p></div>}
      {hasAfter && <div className="diff-after"><strong>{hasBefore ? "修改后" : "新增内容"}</strong><p>{after}</p></div>}
    </div>
  )
}

function textOf(value) {
  if (value == null) return null
  if (Array.isArray(value)) return value.join("\n")
  return typeof value === "object" ? JSON.stringify(value) : String(value)
}

function DiffResult({ diff, versions, onRestore }) {
  if (diff.identical) return <p className="panel-note">所选版本内容一致。</p>
  return (
    <div className="diff-results">
      <p className="diff-summary">{diff.summary}</p>
      {(diff.designChanges || []).map((change) => (
        <article className="diff-entry" key={change.field || change.label}>
          <h3>{change.label}</h3>
          <SummaryPair before={textOf(change.before)} after={textOf(change.after)} />
        </article>
      ))}
      {(diff.procChanges || []).map((change) => (
        <article className="diff-entry" key={"process:" + change.id}>
          <div className="diff-heading">
            <h3><Badge variant="secondary">{processLabels[change.status] || change.status}</Badge>{change.stage}</h3>
            {change.before && (
              <Button size="sm" variant="outline"
                onClick={() => onRestore(Number(versions.from), { kind: "process", id: change.id }, change.stage)}>
                <RotateCcw aria-hidden="true" />恢复此环节
              </Button>
            )}
          </div>
          <SummaryPair
            before={change.before && (change.before.minutes + " 分钟 · " + change.before.teacher)}
            after={change.after && (change.after.minutes + " 分钟 · " + change.after.teacher)}
          />
        </article>
      ))}
      {(diff.slideChanges || []).map((change) => (
        <article className="diff-entry" key={"slide:" + change.id}>
          <div className="diff-heading">
            <h3><Badge variant="secondary">{slideLabels[change.status] || change.status}</Badge>{change.title || change.id}</h3>
            {change.before && (
              <Button size="sm" variant="outline"
                onClick={() => onRestore(Number(versions.from), { kind: "slide", id: change.id }, change.title)}>
                <RotateCcw aria-hidden="true" />恢复此页
              </Button>
            )}
          </div>
          {change.changedFields?.length > 0 && <p className="panel-note">改动字段 · {change.changedFields.join("、")}</p>}
        </article>
      ))}
    </div>
  )
}

function ChangeLog({ changes }) {
  if (!changes.length) return <p className="panel-note">暂无修改记录。</p>
  return (
    <div className="diff-results">
      {changes.map((change, index) => (
        <article className="diff-entry" key={index}>
          <div className="diff-heading">
            <h3><Badge variant="secondary">v{change.version}</Badge>{change.label || change.path}</h3>
            <small>{change.actor} · {formatDate(change.ts)}</small>
          </div>
          {change.reason && <p className="panel-note">{change.reason}</p>}
          <SummaryPair before={textOf(change.before)?.slice(0, 240)} after={textOf(change.after)?.slice(0, 240)} />
        </article>
      ))}
    </div>
  )
}

export function LessonHistory({ studio, onAction, onPreview }) {
  const { topicId, version: openVersion } = studio.entry
  const [history, setHistory] = useState(null)
  const [versions, setVersions] = useState({ from: "", to: "" })
  const [diff, setDiff] = useState(null)
  const [historyError, setHistoryError] = useState("")
  const [diffError, setDiffError] = useState("")
  const [revision, setRevision] = useState(0)

  function reload() {
    setRevision((previous) => previous + 1)
  }

  useEffect(() => {
    let live = true
    setHistoryError("")
    request(topicPath(topicId, "/history")).then((data) => {
      if (!live) return
      setHistory(data)
      const available = (data.versions || []).filter((version) => !version.pruned)
      setVersions((previous) => {
        const exists = (value) => available.some((version) => String(version.no) === value)
        return {
          from: exists(previous.from) ? previous.from : String(available[1]?.no ?? ""),
          to: exists(previous.to) ? previous.to : String(available[0]?.no ?? ""),
        }
      })
    }).catch((error) => { if (live) setHistoryError(error.message) })
    return () => { live = false }
  }, [topicId, openVersion, revision])

  useEffect(() => {
    let live = true
    setDiff(null)
    setDiffError("")
    if (!versions.from || !versions.to) return
    const query = new URLSearchParams({ a: versions.from, b: versions.to })
    request(topicPath(topicId, "/diff?" + query)).then((data) => {
      if (live) setDiff(data.diff)
    }).catch((error) => { if (live) setDiffError(error.message) })
    return () => { live = false }
  }, [topicId, versions, revision])

  function confirmRestore(version, scope, label) {
    onAction({
      title: scope ? "恢复所选内容" : "恢复整个版本",
      description: (scope ? "将「" + (label || scope.id) + "」恢复到" : "将教案和课件恢复到")
        + "第 " + version + " 版的内容，并保存为一个新版本。",
      label: "恢复为新版本",
      run: async () => { await studio.restoreVersion(topicId, version, scope); reload() },
    })
  }

  async function togglePin(version, note) {
    await studio.pinVersion(topicId, version.no, !version.pinned, note)
    reload()
  }

  function pin(version) {
    if (version.pinned) {
      togglePin(version).catch((error) => studio.notify(error.message, "error"))
      return
    }
    onAction({
      title: "加星保护第 " + version.no + " 版",
      description: "加星版本会保留在课题库中。",
      label: "加星保护", note: "", run: (note) => togglePin(version, note),
    })
  }

  if (historyError) return <ErrorNotice onRetry={reload}>{historyError}</ErrorNotice>
  if (!history) return <p className="panel-note" role="status">正在读取历史版本…</p>
  const available = (history.versions || []).filter((version) => !version.pruned)

  return (
    <div className="history-layout">
      <Tabs className="history-detail" defaultValue="compare">
        <div className="history-toolbar" data-prism-rim="mirror">
          <TabsList className="history-tabs" aria-label="历史详情">
            <TabsTrigger value="compare">版本对比</TabsTrigger>
            <TabsTrigger value="changes">修改记录</TabsTrigger>
          </TabsList>
          <span className="history-summary-meta">
            共 {history.versions?.length || 0} 个版本 · {history.changes?.length || 0} 条记录
          </span>
        </div>
        <TabsContent value="compare" className="history-pane" data-prism-rim="mirror">
          {available.length < 2 ? <p className="panel-note">保存两个版本后即可查看差异。</p> : (
            <>
              <div className="compare-fields">
                {[["from", "比较起点"], ["to", "比较终点"]].map(([key, label]) => (
                  <label className="field" key={key}><span>{label}</span>
                    <select value={versions[key]} onChange={(event) => setVersions({ ...versions, [key]: event.target.value })}>
                      {available.map((version) => <option key={version.no} value={version.no}>第 {version.no} 版</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {diffError ? <ErrorNotice onRetry={reload}>{diffError}</ErrorNotice>
                : diff ? <DiffResult diff={diff} versions={versions} onRestore={confirmRestore} />
                  : <p className="panel-note" role="status">正在计算版本差异…</p>}
            </>
          )}
        </TabsContent>
        <TabsContent value="changes" className="history-pane" data-prism-rim="mirror">
          <ChangeLog changes={history.changes || []} />
        </TabsContent>
      </Tabs>

      <Card className="version-panel" data-prism-rim="mirror">
        <div className="history-heading">
          <h2>版本时间线</h2>
          <span>{history.versions?.length || 0} 版</span>
        </div>
        <ol className="version-list">
          {(history.versions || []).map((version) => (
            <li className="version-row" data-current={version.no === history.currentVersion ? "" : undefined} key={version.no}>
              <div className="version-name">
                <strong>第 {version.no} 版</strong>
                {version.no === history.currentVersion && <Badge variant="secondary">当前</Badge>}
              </div>
              <small className="version-time">
                <Clock3 size={11} aria-hidden="true" />
                <span>{formatDate(version.createdAt)}</span>
              </small>
              {version.pruned ? <span className="panel-note">已归档摘要</span> : (
                <div className="version-actions">
                  <Button variant="ghost" size="icon-sm" aria-pressed={Boolean(version.pinned)}
                    aria-label={(version.pinned ? "取消加星第 " : "加星保护第 ") + version.no + " 版"}
                    title={version.pinned ? "取消加星" : "加星保护"} disabled={studio.busy} onClick={() => pin(version)}>
                    <Star aria-hidden="true" className={version.pinned ? "version-star" : undefined} />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" disabled={studio.busy}
                        aria-label={"第 " + version.no + " 版操作"}>
                        <Ellipsis aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onPreview(version.no)}><Play />查看此版</DropdownMenuItem>
                      {version.no !== history.currentVersion && (
                        <DropdownMenuItem onSelect={() => confirmRestore(version.no)}><RotateCcw />整版恢复</DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}
