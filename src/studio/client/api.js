const initialUrl = new URL(window.location.href)
const token = initialUrl.searchParams.get("token") || ""

export const initialTopic = initialUrl.searchParams.get("topic")

export function topicPath(topicId, suffix = "") {
  return "/api/topics/" + encodeURIComponent(topicId) + suffix
}

export async function request(url, { method = "GET", body } = {}) {
  const headers = { "X-MLS-Token": token }
  if (body !== undefined) headers["Content-Type"] = "application/json"
  const response = await fetch(url, { method, headers, body: JSON.stringify(body) })
  const data = await response.json()
  if (!response.ok || data.ok === false) {
    const detail = data.validation?.errors?.[0]?.message
    throw new Error(detail || data.error || "请求失败（" + response.status + "）")
  }
  return data
}

export function openEvents() {
  return new EventSource("/api/events?" + new URLSearchParams({ token }))
}

export function exportUrl(entry, format, appearance = null) {
  const query = new URLSearchParams({ token, version: entry.version })
  if (format === "html" && appearance) {
    if (appearance.theme) query.set("theme", appearance.theme)
    if (appearance.palette) query.set("palette", appearance.palette)
    if (appearance.accent) query.set("accent", appearance.accent)
  }
  return topicPath(entry.topicId, "/export/" + format + "?" + query)
}

export function rememberTopic(topicId) {
  const url = new URL(window.location.href)
  if (url.searchParams.get("topic") === topicId) return
  url.searchParams.set("topic", topicId)
  url.hash = ""
  window.history.replaceState(null, "", url)
}
