'use client'

import { backendAudioUrl } from './config'
import { authenticatedRequest } from './client'
import type { SessionWithHistory } from './sessions'
import { ApiError } from './errors'

export type PracticeType = 'grammar' | 'vocabulary' | 'reading' | 'writing' | 'translation' | 'mistake_review'
export type GradeStatus = 'correct' | 'incorrect' | 'unavailable'
export interface ActiveExercise {
  prompt: string | null
  practice_type: PracticeType | null
}
export interface Completion {
  intent: string
  turn_id?: string
  grade_status?: GradeStatus | null
  active_exercise?: ActiveExercise | null
  practice_type?: PracticeType | null
}
export interface ChatStreamEvent extends Partial<Completion> {
  type: 'token' | 'done' | 'error'
  content?: string
  message?: string
}
export interface ChatStreamOptions {
  practiceType?: PracticeType
  hintRequest?: boolean
  turnId?: string
  signal?: AbortSignal
}

async function readStream(response: Response, turnId: string, onEvent: (event: ChatStreamEvent) => void) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Missing stream')
  const decoder = new TextDecoder()
  let reply = ''
  let buffer = ''

  function consume(frame: string) {
    const data = frame.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n')
    if (!data) return
    const event: ChatStreamEvent = JSON.parse(data)
    if (event.type === 'error') throw new ApiError(500, event.message || 'Stream error.', 'server', true)
    if (event.type === 'token' && typeof event.content === 'string') {
      reply += event.content
      onEvent(event)
      return
    }
    if (event.type !== 'done' || !event.intent || (event.turn_id && event.turn_id !== turnId)) {
      throw new Error('Invalid chat event')
    }
    onEvent(event)
    return { ...event, intent: event.intent, reply }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = done ? '' : frames.pop() || ''
      for (const frame of frames) {
        const result = consume(frame)
        if (result) return result
      }
      if (done) throw new Error('Missing completion event')
    }
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function sendChatStream(
  sessionId: string,
  message: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
  options: Omit<ChatStreamOptions, 'signal'> = {},
): Promise<Completion & { reply: string }> {
  const turnId = options.turnId ?? crypto.randomUUID()
  const body = {
    session_id: sessionId, message, turn_id: turnId,
    practice_type: options.practiceType, hint_request: options.hintRequest,
  }
  try {
    const response = await authenticatedRequest('/chat', { method: 'POST', body: JSON.stringify(body), signal })
    return await readStream(response, turnId, onEvent)
  } catch (error) {
    if (signal?.aborted || (error instanceof ApiError && !['network', 'timeout'].includes(error.code))) throw error
    // The backend persists the full reply before emitting the first token.
    // Bypass the session cache to reconcile an interrupted stream.
    const session: SessionWithHistory | null = await authenticatedRequest('/session/' + sessionId, { signal })
      .then(response => response.json()).catch(() => null)
    signal?.throwIfAborted()
    const saved = session?.chat_history.find(entry => entry.role === 'assistant' && entry.turn_id === turnId)
    if (saved?.completion) return { ...saved.completion, reply: saved.content }
    throw new ApiError(0, 'The reply was interrupted. Please retry.', 'network', true)
  }
}

export async function synthesizeAudio(sessionId: string, messageContent: string, signal?: AbortSignal): Promise<string | null> { const response = await authenticatedRequest(`/session/${sessionId}/tts`, { method: 'POST', body: JSON.stringify({ content: messageContent }), signal }); return URL.createObjectURL(await response.blob()) }
export function audioUrl(filename: string | null): string | null { return filename ? backendAudioUrl(filename) : null }
export function getCachedAudioUrl(audioHash: string): string | null { return audioUrl(`${audioHash}.mp3`) }
