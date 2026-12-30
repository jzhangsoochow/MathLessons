import { withSlides } from "../../core/teaching.mjs"
import { useCallback, useEffect, useRef, useState } from "react"
import { initialTopic, openEvents, rememberTopic, request, topicPath } from "./api"

export function useStudio() {
  const [library, setLibrary] = useState({ topics: [], builtins: [] })
  const [entry, setEntry] = useState(null)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState("")
  const [connection, setConnection] = useState("connecting")
  const [editing, setEditing] = useState(false)
  const [draftStatus, setDraftStatus] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const active = useRef(null)
  const editingRef = useRef(false)
  const busyRef = useRef(false)
  const topicRequest = useRef(0)
  const libraryRequest = useRef(0)
  const noticeTimer = useRef(0)
  const draft = useRef({ timer: 0, next: null, timestamp: null, inFlight: Promise.resolve() })
  const inkWrites = useRef(new Map())

  const notify = useCallback((text, kind = "success") => {
    clearTimeout(noticeTimer.current)
    setNotice({ text, kind })
    noticeTimer.current = setTimeout(() => setNotice(null), kind === "error" ? 6500 : 3500)
  }, [])

  const toggleEditing = useCallback((value) => {
    editingRef.current = value
    setEditing(value)
  }, [])

  const refreshLibrary = useCallback(async () => {
    const sequence = ++libraryRequest.current
    const data = await request("/api/topics")
    if (sequence === libraryRequest.current) {
      setLibrary({ topics: data.topics || [], builtins: data.builtins || [] })
    }
    return data
  }, [])

  const loadTopic = useCallback(async (topicId, version = null, background = false) => {
    const previous = active.current
    const sequence = ++topicRequest.current
    const suffix = version == null ? "?draft=1" : "?draft=0&version=" + encodeURIComponent(version)
    const data = await request(topicPath(topicId, suffix))
    if (sequence !== topicRequest.current) return
    if (background && (active.current !== previous || editingRef.current || busyRef.current)) return

    const next = { ...data, topicId, historical: version !== null }
    active.current = next
    draft.current.timestamp = data.draftUpdatedAt ?? null
    setEntry(next)
    toggleEditing(false)
    setDraftStatus(next.isDraft ? "saved" : "")
    setLoadError("")
    rememberTopic(topicId)
  }, [toggleEditing])

  const flushDraft = useCallback(async () => {
    const queue = draft.current
    clearTimeout(queue.timer)
    const job = queue.next
    if (!job) return queue.inFlight

    queue.next = null
    const previous = queue.inFlight
    const write = previous.catch(() => {}).then(() =>
      request(topicPath(job.topicId, "/draft"), {
        method: "POST",
        body: { lesson: job.lesson, baseVersion: job.baseVersion ?? job.version, draftUpdatedAt: queue.timestamp },
      }).then(result=>{ queue.timestamp = result.updatedAt })
    )
    queue.inFlight = write
    try {
      await write
      if (active.current === job && !queue.next) setDraftStatus("saved")
    } catch (error) {
      if (active.current === job && !queue.next) {
        queue.next = job
        setDraftStatus("error")
      }
      throw error
    }
  }, [])

  const withBusy = useCallback(async (action) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await action()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  const boot = useCallback(async () => {
    setLoadError("")
    try {
      const data = await refreshLibrary()
      const topicId = initialTopic || data.topics?.[0]?.id
      if (topicId && !active.current) await loadTopic(topicId)
    } catch (error) {
      setLoadError(error.message)
    } finally {
      setReady(true)
    }
  }, [loadTopic, refreshLibrary])

  useEffect(() => {
    boot()
    const events = openEvents()
    events.onopen = () => setConnection("online")
    events.onerror = () => setConnection("offline")
    events.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data)
        if (!["focus", "topic_updated", "topic_deleted"].includes(message.type)) return
        await refreshLibrary()
        if (busyRef.current || editingRef.current || active.current?.isDraft) return

        if (message.type === "topic_deleted" && message.topicId === active.current?.topicId) {
          active.current = null
          setEntry(null)
          return
        }

        const current = active.current
        const sameTopic = !current || current.topicId === message.topicId
        if (message.topicId && message.type === "focus") {
          await loadTopic(message.topicId, null, true)
        } else if (message.topicId && message.type === "topic_updated"
          && sameTopic && !current?.historical && message.version !== current?.version) {
          await loadTopic(message.topicId, null, true)
          notify(message.version ? "已同步至第 " + message.version + " 版" : "课题已同步")
        }
      } catch {
        // An event can arrive while the local service is reconnecting.
      }
    }
    return () => {
      events.close()
      clearTimeout(noticeTimer.current)
      clearTimeout(draft.current.timer)
    }
  }, [boot, loadTopic, notify, refreshLibrary])

  // A lesson can be much larger than the browser's keepalive payload limit.
  // Start pending writes when the tab is hidden and guard any unfinished work.
  useEffect(()=>{
    if (draftStatus !== "saving" && draftStatus !== "error") return
    const onHide = ()=>{
      if (document.hidden && draftStatus === "saving") {
        flushDraft().catch(error=>notify("草稿保存失败 · "+error.message,"error"))
      }
    }
    const onLeave = event=>{
      event.preventDefault()
      event.returnValue = true
    }
    document.addEventListener("visibilitychange",onHide)
    window.addEventListener("beforeunload",onLeave)
    return ()=>{
      document.removeEventListener("visibilitychange",onHide)
      window.removeEventListener("beforeunload",onLeave)
    }
  },[draftStatus,flushDraft,notify])

  function selectTopic(topicId, version = null) {
    return withBusy(async () => {
      await flushDraft()
      await loadTopic(topicId, version)
    })
  }

  function importTopic(key) {
    return withBusy(async () => {
      await flushDraft()
      const result = await request("/api/topics/from-builtin", { method: "POST", body: { key, classroom: true } })
      await loadTopic(result.topicId)
      await refreshLibrary()
      notify(result.existed ? "已打开课题" : "课例已加入课题库")
    })
  }

  function queueLessonDraft(nextLesson) {
    const previous = active.current
    if (!previous || previous.historical || busyRef.current) return
    const next = { ...previous, isDraft: true, lesson: nextLesson }
    active.current = next
    setEntry(next)
    setDraftStatus("saving")

    const queue = draft.current
    queue.next = next
    clearTimeout(queue.timer)
    queue.timer = setTimeout(() => {
      flushDraft().catch((error) => notify("草稿保存失败 · " + error.message, "error"))
    }, 600)
  }

  function updateDesign(design) {
    const previous = active.current
    if (!previous) return
    queueLessonDraft({ ...previous.lesson, design })
  }

  function updateSlides(slides, binding) {
    const previous = active.current
    if (!previous) return
    queueLessonDraft(withSlides(previous.lesson, slides, binding))
  }

  function updateProfile(profile) {
    if (active.current) queueLessonDraft({ ...active.current.lesson, profile })
  }

  function downloadDraft() {
    const lesson = active.current?.lesson
    if (!lesson) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(lesson,null,2)],{type:"application/json"}))
    const link = document.createElement("a")
    link.href = url
    link.download = lesson.topic.replace(/[<>:"/\\|?*]/g,"") + "-教师草稿.json"
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }

  function retryDraft() {
    flushDraft().catch((error) => notify("草稿保存失败 · " + error.message, "error"))
  }

  function commitDraft(note) {
    return withBusy(async () => {
      const current = active.current
      await flushDraft()
      const result = await request(topicPath(current.topicId, "/save"), {
        method: "POST",
        body: { lesson: current.lesson, baseVersion: current.baseVersion ?? current.version, note, draftUpdatedAt: draft.current.timestamp },
      })
      await loadTopic(current.topicId)
      await refreshLibrary()
      notify("已保存为第 " + result.version + " 版")
    })
  }

  function discardDraft() {
    return withBusy(async () => {
      const topicId = active.current.topicId
      const queue = draft.current
      clearTimeout(queue.timer)
      queue.next = null
      await queue.inFlight.catch(() => {})
      queue.next = null
      queue.inFlight = Promise.resolve()
      await request(topicPath(topicId, "/draft"), { method: "DELETE", body: { draftUpdatedAt:queue.timestamp } })
      await loadTopic(topicId)
      await refreshLibrary()
      notify("草稿已放弃")
    })
  }

  function restoreVersion(topicId, version, scope) {
    return withBusy(async () => {
      await flushDraft()
      const result = await request(topicPath(topicId, "/restore"), {
        method: "POST",
        body: { version, scope },
      })
      await loadTopic(topicId)
      await refreshLibrary()
      notify("已恢复并保存为第 " + result.version + " 版" + (result.draftPreserved ? "，其他改动仍在草稿中" : ""))
    })
  }

  function pinVersion(topicId, version, pinned, note) {
    return withBusy(async () => {
      await request(topicPath(topicId, "/pin"), {
        method: "POST", body: { version, pinned, note },
      })
      await refreshLibrary()
      notify(pinned ? "已加星保护第 " + version + " 版" : "已取消加星")
    })
  }

  const saveAnnotations = useCallback((topicId, version, annotations) => {
    const current = active.current
    if (current?.topicId === topicId && current.version === version) {
      current.annotations = annotations
    }
    const url = topicPath(topicId, "/annotations?version=" + encodeURIComponent(version))
    const previous = inkWrites.current.get(url) || Promise.resolve()
    const write = previous.catch(() => {}).then(() =>
      request(url, { method: "PUT", body: { annotations } })
    )
    inkWrites.current.set(url, write)
    write.catch((error) => notify("批注保存失败 · " + error.message, "error")).finally(() => {
      if (inkWrites.current.get(url) === write) inkWrites.current.delete(url)
    })
  }, [notify])

  return {
    library, entry, ready, loadError, connection, editing, draftStatus, busy, notice,
    boot, selectTopic, importTopic, toggleEditing, updateDesign, updateSlides, updateProfile, commitDraft, discardDraft,
    restoreVersion, pinVersion, saveAnnotations, retryDraft, downloadDraft, notify,
  }
}
