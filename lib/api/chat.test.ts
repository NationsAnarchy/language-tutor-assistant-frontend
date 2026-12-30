import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendChatStream } from './chat'
import { endExercise } from './sessions'
import { isAllowedProxyPath } from '../proxy-policy'

const token = 'data: {"type":"token","content":"Half"}\n\n'
const send = () => sendChatStream('lesson', 'hi', vi.fn(), undefined, { turnId: 'turn-1' })

afterEach(() => { vi.unstubAllGlobals() })

describe('chat completion', () => {
  it('requires a completed turn before returning a partial reply', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(token))
      .mockResolvedValueOnce(Response.json({ chat_history: [] }))
    vi.stubGlobal('fetch', fetch)
    await expect(send()).rejects.toMatchObject({ retryable: true, code: 'network' })
    expect(fetch.mock.calls[1][0]).toBe('/api/proxy/session/lesson')
    expect(JSON.parse(fetch.mock.calls[0][1].body).turn_id).toBe('turn-1')
  })

  it('recovers only the matching saved reply after an interrupted stream', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(token))
      .mockResolvedValueOnce(Response.json({ chat_history: [
        { role: 'assistant', turn_id: 'other', content: 'Wrong', completion: { intent: 'chat' } },
        { role: 'assistant', turn_id: 'turn-1', content: 'Half a dozen', completion: { intent: 'chat' } },
      ] })))
    await expect(send()).resolves.toMatchObject({ reply: 'Half a dozen' })
  })

  it('accepts grade status from a final event without a trailing newline', async () => {
    const done = { type: 'done', intent: 'answer_submission', grade_status: 'unavailable' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(token + 'data: ' + JSON.stringify(done))))
    await expect(send()).resolves.toMatchObject({ grade_status: 'unavailable', reply: 'Half' })
  })

  it('ends an exercise through the session proxy', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    await endExercise('lesson')
    expect(isAllowedProxyPath('/session/lesson/exercise')).toBe(true)
    expect(fetch).toHaveBeenCalledWith('/api/proxy/session/lesson/exercise', expect.objectContaining({ method: 'DELETE' }))
  })
})
