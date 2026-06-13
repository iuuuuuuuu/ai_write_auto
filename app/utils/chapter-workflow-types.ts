export interface ChapterDirectionCandidate {
  title: string
  theme: string
  direction: string
  keyBeats: string[]
  riskNotes: string[]
}

export interface ChapterWorkflowStartPayload {
  candidate: ChapterDirectionCandidate | null
  idea: string
  title: string
}
