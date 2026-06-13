import type {
  ChapterDirectionCandidate,
  ChapterWorkflowStartPayload
} from './chapter-workflow-types'

export interface StoredChapterWorkflowStartPayload extends ChapterWorkflowStartPayload {
  token: string
  novelId: number
  chapterId: number
}

const STORAGE_PREFIX = 'chapter-workflow-start:'

export function createChapterWorkflowStartToken() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function formatChapterWorkflowCandidateIdea(
  candidate: ChapterDirectionCandidate | null,
  idea: string
) {
  if (!candidate) return idea.trim()
  return [
    `已选章节方向：${candidate.title}`,
    `主题：${candidate.theme}`,
    `剧情走向：${candidate.direction}`,
    candidate.keyBeats.length ?
      `关键节拍：${candidate.keyBeats.join('；')}`
    : '',
    candidate.riskNotes.length ?
      `风险提醒：${candidate.riskNotes.join('；')}`
    : '',
    idea.trim() ? `用户补充：${idea.trim()}` : ''
  ]
    .filter(Boolean)
    .join('\n')
}

export function saveChapterWorkflowStartPayload(
  payload: StoredChapterWorkflowStartPayload
) {
  if (!import.meta.client) return
  sessionStorage.setItem(
    `${STORAGE_PREFIX}${payload.token}`,
    JSON.stringify(payload)
  )
}

export function takeChapterWorkflowStartPayload(
  token: string | null | undefined
) {
  if (!import.meta.client || !token) return null
  const key = `${STORAGE_PREFIX}${token}`
  const raw = sessionStorage.getItem(key)
  sessionStorage.removeItem(key)
  if (!raw) return null

  try {
    return JSON.parse(raw) as StoredChapterWorkflowStartPayload
  } catch {
    return null
  }
}
