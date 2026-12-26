"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Send, BookOpen, Sparkles, Loader2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TopBar } from "../layout/top-bar";
import { ChatMessageList } from "./chat-message-list";
import { ExercisePanel } from "./exercise-panel";
import { MistakesPanel } from "./mistakes-panel";
import { endExercise, type ActiveExercise, type Completion, type GradeStatus, type PracticeType } from "@/lib/api";
import type { Language, Level, User, Message } from "@/lib/types";
import { CHAT_PLACEHOLDERS } from "@/lib/types";
import { STARTER_PROMPTS } from "./chat-helpers";
import { useChatWorkflow } from "./use-chat-workflow";

const MarkdownEditor = dynamic(() => import('./markdown-editor'), {
  ssr: false,
  loading: () => <div className="h-32 p-3 text-sm text-muted-foreground" role="status">Loading message editor…</div>,
})


interface ChatScreenProps {
  user: User;
  language: Language;
  level: Level;
  sessionId: string | null;
  initialMessages?: Message[];
  initialExercise?: ActiveExercise | null;
  inputValue: string;
  setInputValue: (value: string) => void;
  onSwitchLanguage: () => void;
  onSignOut: () => void;
  onLoadingChange?: (loading: boolean) => void;
  /** Callback to toggle the session sidebar on mobile. */
  onToggleSidebar?: () => void;
  /** Whether the sidebar is currently open. */
  sidebarOpen?: boolean;
}

export function ChatScreen({
  user,
  language,
  level,
  sessionId,
  initialMessages = [],
  initialExercise,
  inputValue,
  setInputValue,
  onSwitchLanguage,
  onSignOut,
  onLoadingChange,
  onToggleSidebar,
  sidebarOpen,
}: ChatScreenProps) {
  const router = useRouter();
  const [editorReady, setEditorReady] = useState(Boolean(inputValue));
  const [isExerciseDrawerOpen, setIsExerciseDrawerOpen] = useState(false);
  const [currentExercise, setCurrentExercise] = useState<
    { prompt: string; grade?: GradeStatus; audioUrl?: string; feedback?: string; feedbackAudioUrl?: string } | undefined
  >(undefined);
  const [isExerciseLoading, setIsExerciseLoading] = useState(false);
  const [practiceType, setPracticeType] = useState<PracticeType>("grammar");
  /** Exercise-panel-local error (shown inline, not as a toast). */
  const [exerciseError, setExerciseError] = useState<string | null>(null);
  /** Whether the mistakes review panel is visible. */
  const [showMistakes, setShowMistakes] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const onResult = useCallback((result: Completion & { reply: string }) => {
    const active = result.active_exercise;
    if (result.grade_status) {
      const grade = result.grade_status;
      setCurrentExercise(previous => previous && { ...previous, grade, feedback: result.reply });
    } else if (result.intent === "exercise_request") {
      if (active?.prompt) {
        setCurrentExercise({ prompt: active.prompt });
        setPracticeType(active.practice_type ?? "grammar");
        setIsExerciseDrawerOpen(true);
      } else {
        setExerciseError("The tutor couldn't start an exercise. Please try again.");
      }
    }
  }, []);
  const { messages, isLoading, messageErrors, audioFailures, audioLoadingId, clearExerciseRetries, submit, requestPractice, requestHint, retryAudio, dismissError } = useChatWorkflow({ sessionId, language, initialMessages, router, onResult });

  useEffect(() => {
    setCurrentExercise(initialExercise ? { prompt: initialExercise.prompt ?? "" } : undefined);
    setPracticeType(initialExercise?.practice_type ?? "grammar");
    setExerciseError(null);
  }, [initialExercise]);

  const handleEndExercise = async () => {
    if (!sessionId || isLoading || isExerciseLoading) return;
    setIsExerciseLoading(true);
    try {
      if (sessionId !== "demo-session") await endExercise(sessionId);
      clearExerciseRetries();
      setCurrentExercise(undefined);
      setExerciseError(null);
      setIsExerciseDrawerOpen(false);
    } catch {
      setExerciseError("Could not end the exercise. Please try again.");
    } finally {
      setIsExerciseLoading(false);
    }
  };

  // Auto-scroll to bottom on new messages.
  // Use instant scroll during active streaming (tokens arrive faster than a smooth
  // animation can complete, causing jank) and smooth for completed responses.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: isLoading ? "instant" : "smooth",
    });
  }, [messages, isLoading]);

  // Notify parent of loading state (Issue #35)
  useEffect(() => {
    onLoadingChange?.(isLoading);
  }, [isLoading, onLoadingChange]);

  // Wire markdown editor value changes to input state.
  const handleEditorChange = useCallback((value?: string) => {
    setInputValue(value || "");
  }, [setInputValue]);

  const sendMessage = useCallback(
    async (content: string, retryOfId?: string) => {
      if (!content.trim()) return;
      if (!retryOfId) setInputValue("");
      await submit(content, { retryOfId });
    },
    [submit, setInputValue],
  );

  const handleRetry = useCallback(
    (messageId: string) => {
      const errorInfo = messageErrors.get(messageId);
      if (!errorInfo) return;
      sendMessage(errorInfo.originalContent, messageId);
    },
    [messageErrors, sendMessage],
  );

  const handleDismissError = useCallback((messageId: string) => {
    dismissError(messageId);
  }, [dismissError]);

  const handleSend = useCallback(() => {
    if (!inputValue.trim() || isLoading) return;
    sendMessage(inputValue);
  }, [inputValue, isLoading, sendMessage]);

  // Ref to wrap MDEditor for Cmd/Ctrl+Enter keyboard capture
  const editorWrapRef = useRef<HTMLDivElement>(null);

  // Cmd/Ctrl+Enter to send, Enter & Shift+Enter for new line (IME-safe,
  // because modifier-qualified keypresses bypass IME composition)
  useEffect(() => {
    const container = editorWrapRef.current;
    if (!container) return;
    const handler = (e: KeyboardEvent) => {
      // Match handleEnterKey semantics (lib/utils.ts): Cmd (mac) or Ctrl
      // (other platforms) + Enter submits. Plain Enter and Shift+Enter fall
      // through to the textarea default (newline), so IME confirm with Enter
      // never accidentally sends.
      if (
        e.key === "Enter" &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey
      ) {
        e.preventDefault();
        handleSend();
      }
    };
    container.addEventListener("keydown", handler, true);
    return () => container.removeEventListener("keydown", handler, true);
  }, [handleSend]);

  const handleExerciseSubmit = async (answer: string) => {
    await submit(answer, {
      beforeSubmit: () => setExerciseError(null),
      onComplete: sessionId === "demo-session" ? setExerciseError : undefined,
      onAudio: (feedbackAudioUrl) => setCurrentExercise((previous) => previous ? { ...previous, feedbackAudioUrl } : previous),
      onError: setExerciseError,
      demoResponse: "Backend not available — start it with: uvicorn app.main:app --reload",
    });
  };

  const handleRequestNewExercise = useCallback(async (selectedType: PracticeType = practiceType) => {
    if (isLoading || isExerciseLoading) return;
    setIsExerciseLoading(true);
    setExerciseError(null);
    await requestPractice(selectedType, {
      onComplete: sessionId === "demo-session" ? (prompt) => setCurrentExercise({ prompt }) : undefined,
      onAudio: (audioUrl) => setCurrentExercise((previous) => previous ? { ...previous, audioUrl } : previous),
      onError: setExerciseError,
      demoResponse: language === "korean"
        ? '다음 문장을 한국어로 번역하세요: "I went to the market yesterday to buy vegetables."'
        : language === "japanese"
          ? '次の文章を日本語に訳してください: "I went to the market yesterday to buy vegetables."'
          : 'Translate the following sentence into your target language: "I went to the market yesterday to buy vegetables."',
    });
    setIsExerciseLoading(false);
  }, [isExerciseLoading, isLoading, language, practiceType, requestPractice, sessionId]);

  const handlePracticeMistakes = useCallback(() => {
    setPracticeType("mistake_review");
    setIsExerciseDrawerOpen(true);
    void handleRequestNewExercise("mistake_review");
  }, [handleRequestNewExercise]);

  const handleRequestHint = useCallback(async () => {
    if (isLoading || isExerciseLoading || !currentExercise) return;
    await requestHint({
      onError: setExerciseError,
    });
  }, [currentExercise, isExerciseLoading, isLoading, requestHint]);

  const isEmpty = messages.length === 0;

  return (
    <div className="flex flex-col h-full bg-background">
      <TopBar
        user={user}
        language={language}
        level={level}
        onSwitchLanguage={onSwitchLanguage}
        onSignOut={onSignOut}
        disabled={isLoading}
        onToggleSidebar={onToggleSidebar}
        sidebarOpen={sidebarOpen}
      />

      {/* Empty state — separate from scrollable message area to avoid any overflow */}
      {isEmpty ? (
        <main
          className="flex-1 flex flex-col items-center justify-center px-4 gap-6 text-center"
          aria-label="Conversation"
        >
          <div className="size-14 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Sparkles className="size-7 text-primary" aria-hidden="true" />
          </div>
          <div>
            <p className="font-bold text-foreground text-base">
              Ready to practice!
            </p>
            <p className="text-sm text-muted-foreground mt-1.5 max-w-xs leading-relaxed text-pretty">
              {language === "korean"
                ? "한국어로 말씀해 보세요. 틀려도 괜찮아요 — 함께 고쳐 나가겠습니다."
                : language === "japanese"
                  ? "日本語で話してみてください。間違えても大丈夫です。"
                  : "Say anything to get started — mistakes are welcome, your tutor will help."}
            </p>
          </div>
          <div
            className="flex flex-wrap gap-2 justify-center max-w-sm"
            aria-label="Suggested starters"
          >
            {STARTER_PROMPTS[language].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendMessage(prompt)}
                disabled={isLoading}
                className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-accent transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shadow-xs"
              >
                {prompt}
              </button>
            ))}
          </div>
        </main>
      ) : (
        <ChatMessageList messages={messages} audioLoadingId={audioLoadingId} audioFailures={audioFailures} errors={messageErrors} onRetry={handleRetry} onRetryAudio={retryAudio} onDismiss={handleDismissError} endRef={messagesEndRef} />
      )}

      {/* Mistakes review panel — collapsible inline section */}
      {showMistakes && sessionId && sessionId !== "demo-session" && (
        <div className="border-t border-border bg-card/50 shrink-0">
          <div className="max-w-3xl mx-auto">
            <div className="flex items-center justify-between px-4 pt-3">
              <h3 className="text-sm font-semibold text-foreground">Mistakes to Review</h3>
              <button
                type="button"
                onClick={() => setShowMistakes(false)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Close
              </button>
            </div>
            <MistakesPanel sessionId={sessionId} onRequestPractice={handlePracticeMistakes} />
          </div>
        </div>
      )}

      {/* Chat input — always visible */}
      <div className="px-3 py-3 sm:px-4 border-t border-border bg-card/70 backdrop-blur-sm shrink-0">
        <div className="flex flex-col gap-2 max-w-3xl mx-auto sm:flex-row sm:items-end sm:gap-2.5">
          <div className="order-2 flex gap-2 sm:order-none sm:contents">
            {/* These actions use their own row on phones so the editor retains useful width. */}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowMistakes((o) => !o)}
              disabled={isLoading}
              className="h-9 flex-1 rounded-xl shadow-xs sm:h-11 sm:w-11 sm:flex-none sm:rounded-2xl sm:p-0"
              aria-label={showMistakes ? "Close mistakes panel" : "Review mistakes"}
              title={showMistakes ? "Close mistakes" : "Review mistakes"}
            >
              <AlertTriangle className={`size-4 ${showMistakes ? 'text-amber-500' : ''}`} aria-hidden="true" />
              <span className="sm:hidden">Mistakes</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsExerciseDrawerOpen(true)}
              disabled={isLoading || isExerciseLoading}
              className="h-9 flex-1 rounded-xl shadow-xs sm:h-11 sm:w-11 sm:flex-none sm:rounded-2xl sm:p-0"
              aria-label={currentExercise ? "Resume exercise" : "Start a new exercise"}
              title={currentExercise ? "Resume exercise" : "New exercise"}
            >
              {isExerciseLoading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <BookOpen className="size-4" aria-hidden="true" />
              )}
              <span className="sm:hidden">{currentExercise ? "Resume exercise" : "Exercise"}</span>
            </Button>
          </div>

          <div className="order-1 flex flex-1 min-w-0 items-end gap-2 sm:order-none sm:gap-2.5">
            <div className="flex-1 min-w-0" ref={editorWrapRef}>
              <div className="md-editor-wrap rounded-2xl border border-input overflow-hidden focus-within:ring-2 focus-within:ring-ring transition-all shadow-xs">
                {editorReady ? (
                  <MarkdownEditor value={inputValue} disabled={isLoading} placeholder={CHAT_PLACEHOLDERS[language]} onChange={handleEditorChange} />
                ) : (
                  <button type="button" onClick={() => setEditorReady(true)} onFocus={() => setEditorReady(true)} className="h-24 w-full px-3 text-left text-sm text-muted-foreground sm:h-32" aria-label="Open message editor">
                    {CHAT_PLACEHOLDERS[language]}
                  </button>
                )}
              </div>
            </div>
            <Button
              size="sm"
              onClick={handleSend}
              disabled={!inputValue.trim() || isLoading}
              className="h-11 w-11 p-0 rounded-2xl shrink-0 shadow-xs"
              aria-label="Send message"
            >
              <Send className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          <span className="sm:hidden">Markdown supported · </span>
          <kbd className="font-mono text-[10px] px-1 py-0.5 rounded border border-border bg-muted">⌘/Ctrl+Enter</kbd> to send
          <span className="hidden sm:inline">
            {" "}·{" "}
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded border border-border bg-muted">Enter</kbd> for new line
            {" "}· Markdown supported
          </span>
        </p>
      </div>
      {/* Exercise drawer overlay — must be outside the flex column to avoid
          disrupting the main content layout and scroll behavior */}
      <ExercisePanel
        language={language}
        key={currentExercise?.prompt}
        onEnd={handleEndExercise}
        onSubmitAnswer={handleExerciseSubmit}
        onRequestNew={handleRequestNewExercise}
        onRequestHint={handleRequestHint}
        practiceType={practiceType}
        onPracticeTypeChange={setPracticeType}
        isLoading={isLoading || isExerciseLoading}
        currentExercise={currentExercise}
        error={exerciseError}
        onDismissError={() => setExerciseError(null)}
        isOpen={isExerciseDrawerOpen}
        onClose={() => setIsExerciseDrawerOpen(false)}
      />
    </div>
  );
}
