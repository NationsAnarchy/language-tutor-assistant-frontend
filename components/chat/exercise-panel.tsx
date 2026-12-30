'use client'

import { useState, useRef } from 'react'
import { RefreshCcw, Send, BookOpen, Loader2, AlertCircle, CheckCircle2, CircleX, X, Lightbulb } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Dialog } from '@base-ui/react/dialog'
import { Button } from '@/components/ui/button'
import { AudioPlayButton } from '../audio/audio-play-button'
import { cn, handleEnterKey } from '@/lib/utils'
import { markdownComponents } from '../ui/markdown-config'
import { ANSWER_PLACEHOLDERS, type Language } from '@/lib/types'
import { type GradeStatus, type PracticeType } from '@/lib/api'
import { PracticeModePicker } from './practice-mode-picker'

interface ExercisePanelProps {
  language: Language
  onSubmitAnswer: (answer: string) => void
  onRequestNew: () => void
  onEnd?: () => void
  onRequestHint?: () => void
  practiceType: PracticeType
  onPracticeTypeChange: (type: PracticeType) => void
  isLoading: boolean
  currentExercise?: {
    prompt: string
    grade?: GradeStatus
    audioUrl?: string
    feedback?: string
    feedbackAudioUrl?: string
  }
  /** Error message to display inline (e.g. from failed exercise generation). */
  error?: string | null
  /** Clear the error. */
  onDismissError?: () => void
  /** Whether the drawer is open. */
  isOpen: boolean
  /** Close the drawer without submitting. */
  onClose: () => void
}

export function ExercisePanel({
  language,
  onSubmitAnswer,
  onRequestNew,
  onEnd,
  onRequestHint,
  practiceType,
  onPracticeTypeChange,
  isLoading,
  currentExercise,
  error,
  onDismissError,
  isOpen,
  onClose,
}: ExercisePanelProps) {
  const [answer, setAnswer] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const grade = currentExercise?.grade
  const graded = grade === 'correct' || grade === 'incorrect'
  const canSubmit = !!answer.trim() && !!currentExercise?.prompt && !graded && !isLoading
  const feedbackIsCorrect = grade === 'correct'
  const handleSubmit = () => {
    if (canSubmit) onSubmitAnswer(answer.trim())
  }

  return (
    <div ref={panelRef}>
      <Dialog.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
        <Dialog.Portal container={panelRef}>
          {/* Backdrop */}
          <Dialog.Backdrop
            className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm transition-opacity duration-300 data-[state=open]:opacity-100 data-[state=closed]:opacity-0"
            aria-hidden="true"
          />

          {/* Drawer panel */}
          <Dialog.Popup
            aria-label="Exercise drawer"
            className="fixed bottom-0 left-0 right-0 z-50 flex flex-col max-h-[55vh] bg-card border-t border-border rounded-t-2xl shadow-2xl transition-transform duration-300 ease-out data-[state=open]:translate-y-0 data-[state=closed]:translate-y-full focus:outline-none"
          >
        {/* Drag handle / header row */}
        <div className="flex items-center justify-between px-4 pt-3.5 pb-2 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-foreground">Exercise</h3>
            <span className="text-xs text-muted-foreground capitalize">{practiceType === 'mistake_review' ? 'Recent mistakes' : practiceType}</span>
            {isLoading && (
              <Loader2 className="size-3.5 text-muted-foreground animate-spin" aria-hidden="true" />
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {onRequestHint && (
              <button
                type="button"
                onClick={onRequestHint}
                disabled={isLoading || !currentExercise?.prompt || graded}
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md px-2 py-1 hover:bg-accent"
                aria-label="Request a hint"
              >
                <Lightbulb className="size-3.5" aria-hidden="true" />
                Hint
              </button>
            )}
            <button
              type="button"
              onClick={() => { setAnswer(''); onRequestNew() }}
              disabled={isLoading}
              className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md px-2 py-1 hover:bg-accent"
              aria-label="Request a new exercise"
            >
              <RefreshCcw className={`size-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              New exercise
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close exercise drawer"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Inline error */}
        {error && (
          <div
            role="alert"
            className="mx-4 mb-2 flex items-start gap-2 px-3 py-2.5 rounded-xl border border-destructive/30 bg-destructive/5 text-xs text-destructive"
          >
            <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="flex-1 leading-relaxed">{error}</span>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                className="text-[11px] opacity-70 hover:opacity-100 underline underline-offset-2 hover:no-underline shrink-0"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* Scrollable content area */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-3">
          <div className="mb-3">
            <PracticeModePicker value={practiceType} onChange={onPracticeTypeChange} disabled={isLoading} />
          </div>
          {/* Exercise prompt card */}
          {currentExercise ? (
            <div className="space-y-3">
              <div
                className="rounded-xl border border-border bg-background px-4 py-3.5 flex gap-3 items-start shadow-xs"
                role="region"
                aria-label="Exercise prompt"
              >
                <div className="flex-1 min-w-0 text-sm text-foreground leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                    {currentExercise.prompt || 'This older exercise has no saved prompt. End it or start a new exercise.'}
                  </ReactMarkdown>
                </div>
                {currentExercise.audioUrl && (
                  <AudioPlayButton
                    audioUrl={currentExercise.audioUrl}
                    className="shrink-0 mt-0.5"
                  />
                )}
              </div>
              {onEnd && !graded && (
                <Button variant="outline" size="sm" onClick={onEnd} disabled={isLoading}>End exercise</Button>
              )}
              {grade === 'unavailable' && <p role="alert">{currentExercise.feedback}</p>}
              {graded && currentExercise.feedback && (
                <div
                  className={cn(
                    'rounded-xl border px-4 py-3.5 text-sm leading-relaxed shadow-xs',
                    feedbackIsCorrect ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-amber-500/30 bg-amber-500/5',
                  )}
                  role="status"
                  aria-label={feedbackIsCorrect ? 'Correct answer feedback' : 'Answer feedback'}
                >
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                    {feedbackIsCorrect ? <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" /> : <CircleX className="size-4 text-amber-600" aria-hidden="true" />}
                    {feedbackIsCorrect ? 'Correct' : 'Keep practicing'}
                  </div>
                  <div className="markdown-agent text-foreground">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {currentExercise.feedback}
                    </ReactMarkdown>
                  </div>
                  {currentExercise.feedbackAudioUrl && <AudioPlayButton audioUrl={currentExercise.feedbackAudioUrl} className="mt-2" />}
                </div>
              )}
            </div>
          ) : (
            <div
              className="rounded-xl border border-dashed border-border/60 bg-muted/20 p-4 flex items-center justify-center min-h-18"
              aria-live="polite"
            >
              {isLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Generating exercise...</span>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center">
                  Press{' '}
                  <button
                    type="button"
                    onClick={() => { setAnswer(''); onRequestNew() }}
                    className="underline underline-offset-2 hover:no-underline text-foreground/70 hover:text-foreground transition-colors"
                  >
                    New exercise
                  </button>{' '}
                  to get started.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Answer input + submit */}
        <div className="flex gap-2.5 items-end px-4 pb-4 pt-2 border-t border-border/60 shrink-0">
          {graded ? (
            <p className="flex-1 text-sm text-muted-foreground">Choose <span className="font-medium text-foreground">New exercise</span> when you&apos;re ready for another question.</p>
          ) : (
            <>
              <textarea
                ref={textareaRef}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                onKeyDown={(e) => handleEnterKey(e, handleSubmit)}
                placeholder={ANSWER_PLACEHOLDERS[language]}
                rows={2}
                disabled={!currentExercise?.prompt || isLoading}
                aria-label="Your answer"
                className="flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-all disabled:opacity-50 leading-relaxed shadow-xs"
              />
              <Button
                size="sm"
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="h-19 px-3 rounded-xl shrink-0 flex-col gap-1"
                aria-label={grade === 'unavailable' ? 'Try again' : 'Submit answer'}
              >
                {grade === 'unavailable' ? 'Try again' : <Send className="size-4" aria-hidden="true" />}
              </Button>
            </>
          )}
        </div>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
</div>
  )
}
