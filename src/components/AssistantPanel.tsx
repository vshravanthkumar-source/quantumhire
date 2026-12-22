import { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  MessageSquare,
  Send,
  Square,
  Copy,
  Check,
  Trash2,
  Plus,
  RotateCcw,
  X,
  Minimize2,
} from 'lucide-react';
import type { AppSettings, ChatConversation, ChatMessage } from '../../shared/types.ts';
import { api, ApiError, streamChatMessage } from '../lib/api.ts';
import { useToast } from './ToastProvider.tsx';

interface AssistantPanelProps {
  mode: 'floating' | 'page';
  settings: AppSettings;
  pageContext?: { page?: string; jobId?: string; candidateId?: string };
  queuedPrompt?: string | null;
  onConsumeQueuedPrompt?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const SUGGESTION_CHIPS_EN = [
  'Who is the top candidate for the React Frontend role and why?',
  'Compare the top 2 shortlisted candidates.',
  'Draft a polite interview invite email for Ananya Deshmukh.',
  'Generate 5 technical interview questions for Rohan Varma based on missing skills.',
];

const SUGGESTION_CHIPS_TE = [
  'React Frontend role కి అత్యుత్తమ అభ్యర్థి ఎవరు? ఎందుకు?',
  'Top 2 shortlisted candidates ని compare చేయండి.',
  'Ananya Deshmukh కి polite interview invite email రాయండి.',
];

export function AssistantPanel({
  mode,
  settings,
  pageContext,
  queuedPrompt,
  onConsumeQueuedPrompt,
  open = false,
  onOpenChange,
}: AssistantPanelProps) {
  const { notify } = useToast();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [statusText, setStatusText] = useState('');
  const [activeTools, setActiveTools] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const isVisible = mode === 'page' || open;

  const assistantName = settings.assistantName || 'Quanta';
  const chips = settings.assistantLanguage === 'te' ? SUGGESTION_CHIPS_TE : SUGGESTION_CHIPS_EN;

  const loadConversations = useCallback(async () => {
    try {
      const { conversations: list } = await api.listConversations();
      setConversations(list);
      if (!activeConvId && list.length > 0) {
        setActiveConvId(list[0].id);
      }
    } catch {
      // Ignore silent load errors when drawer closed
    }
  }, [activeConvId]);

  useEffect(() => {
    if (isVisible) {
      loadConversations();
    }
  }, [isVisible, loadConversations]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    api
      .listMessages(activeConvId)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [activeConvId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, statusText]);

  const sendMessage = useCallback(
    async (textToSend: string) => {
      const content = textToSend.trim();
      if (!content || streaming) return;
      setErrorMsg(null);
      setInput('');
      setStreaming(true);
      setStreamingText('');
      setStatusText('Thinking…');
      setActiveTools([]);

      let convId = activeConvId;
      try {
        if (!convId) {
          const { conversation } = await api.createConversation(content.slice(0, 48));
          convId = conversation.id;
          setConversations((prev) => [conversation, ...prev]);
          setActiveConvId(conversation.id);
        }

        const controller = new AbortController();
        abortRef.current = controller;

        await streamChatMessage(
          convId,
          content,
          pageContext,
          {
            onUserMessage: (msg) => setMessages((prev) => [...prev, msg]),
            onStatus: (text) => setStatusText(text),
            onTool: (tool) => setActiveTools((prev) => (prev.includes(tool) ? prev : [...prev, tool])),
            onDelta: (chunk) => setStreamingText((prev) => prev + chunk),
            onDone: ({ message, conversation }) => {
              setMessages((prev) => [...prev, message]);
              setStreamingText('');
              setStatusText('');
              setActiveTools([]);
              setConversations((prev) => [
                conversation,
                ...prev.filter((c) => c.id !== conversation.id),
              ]);
            },
            onError: (msg) => {
              setErrorMsg(msg);
              setStatusText('');
              setStreamingText('');
            },
          },
          controller.signal
        );
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setErrorMsg(err instanceof ApiError ? err.message : 'Unable to reach assistant.');
        }
      } finally {
        setStreaming(false);
        setStatusText('');
        abortRef.current = null;
      }
    },
    [activeConvId, pageContext, streaming]
  );

  useEffect(() => {
    if (queuedPrompt && isVisible && !streaming) {
      const prompt = queuedPrompt;
      onConsumeQueuedPrompt?.();
      sendMessage(prompt);
    }
  }, [queuedPrompt, isVisible, streaming, onConsumeQueuedPrompt, sendMessage]);

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setStatusText('');
  };

  const handleNewChat = async () => {
    try {
      const { conversation } = await api.createConversation('New conversation');
      setConversations((prev) => [conversation, ...prev]);
      setActiveConvId(conversation.id);
      setMessages([]);
      setErrorMsg(null);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not create conversation.', 'error');
    }
  };

  const handleDeleteChat = async (id: string) => {
    try {
      await api.deleteConversation(id);
      const next = conversations.filter((c) => c.id !== id);
      setConversations(next);
      if (activeConvId === id) {
        setActiveConvId(next[0]?.id ?? null);
        setMessages([]);
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete chat.', 'error');
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify('Copy failed.', 'error');
    }
  };

  const handleRegenerate = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) sendMessage(lastUser.content);
  };

  if (!settings.chatbotEnabled) return null;

  // Floating pulsing 3D aqua-violet orb launcher
  if (mode === 'floating' && !open) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange?.(true)}
        aria-label={`Open ${assistantName} AI Assistant`}
        title={`Ask ${assistantName}`}
        className="qh-quanta-orb fixed bottom-20 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full text-[#10061f] transition-transform hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7ff3e1] md:bottom-6 md:right-6"
      >
        <MessageSquare className="h-5 w-5 drop-shadow-sm" />
      </button>
    );
  }

  const chatBody = (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--qh-border)] px-4 py-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-[var(--qh-text)]">{assistantName}</h3>
          <p className="truncate text-[11px] text-[var(--qh-text-subtle)]">
            Context-aware recruitment assistant · {settings.assistantLanguage === 'te' ? 'Telugu' : 'English'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleNewChat}
            title="New chat"
            aria-label="New conversation"
            className="rounded-lg p-1.5 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)] hover:text-[var(--qh-text)]"
          >
            <Plus className="h-4 w-4" />
          </button>
          {activeConvId && (
            <button
              type="button"
              onClick={() => handleDeleteChat(activeConvId)}
              title="Clear conversation"
              aria-label="Delete current conversation"
              className="rounded-lg p-1.5 text-[var(--qh-text-muted)] hover:bg-rose-500/10 hover:text-rose-500"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {mode === 'floating' && (
            <button
              type="button"
              onClick={() => onOpenChange?.(false)}
              aria-label="Minimize assistant"
              className="rounded-lg p-1.5 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)] hover:text-[var(--qh-text)]"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 && !streaming && (
          <div className="space-y-4 py-4">
            <p className="text-sm text-[var(--qh-text-muted)]">
              Ask about live job openings, candidate scores, comparisons, interview questions, or outreach emails.
            </p>
            <div className="flex flex-col gap-2">
              {chips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendMessage(chip)}
                  className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3.5 py-2.5 text-left text-xs text-[var(--qh-text)] transition-colors hover:border-[var(--qh-accent)]"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[var(--qh-accent)] text-[var(--qh-accent-contrast)]'
                  : 'border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] text-[var(--qh-text)]'
              }`}
            >
              {msg.role === 'assistant' ? (
                <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1.5 prose-ul:my-1.5 prose-ol:my-1.5 prose-pre:rounded-lg prose-pre:bg-black/30 prose-table:text-xs">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                </div>
              ) : (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              )}
            </div>
            {msg.role === 'assistant' && (
              <div className="mt-1.5 flex items-center gap-3 px-1 text-[11px] text-[var(--qh-text-subtle)]">
                <button
                  type="button"
                  onClick={() => handleCopy(msg.id, msg.content)}
                  className="inline-flex items-center gap-1 hover:text-[var(--qh-text)]"
                >
                  {copiedId === msg.id ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <span>Used: {msg.toolsUsed.map((t) => t.replaceAll('_', ' ')).join(', ')}</span>
                )}
              </div>
            )}
          </div>
        ))}

        {streaming && (
          <div className="flex flex-col items-start">
            <div className="max-w-[90%] rounded-2xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-4 py-3 text-sm text-[var(--qh-text)]">
              {streamingText ? (
                <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1.5">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingText}</ReactMarkdown>
                </div>
              ) : (
                <p className="text-xs text-[var(--qh-text-muted)]">
                  {statusText || 'Checking workspace data…'}
                </p>
              )}
              {activeTools.length > 0 && (
                <p className="mt-2 text-[11px] text-[var(--qh-text-subtle)]">
                  Data queried: {activeTools.map((t) => t.replaceAll('_', ' ')).join(', ')}
                </p>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-300">
            <div className="flex items-start justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="border-t border-[var(--qh-border)] p-3"
      >
        <div className="flex items-end gap-2 rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] p-2">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder={
              settings.assistantLanguage === 'te'
                ? 'తెలుగు లేదా English లో అడగండి...'
                : `Ask ${assistantName} about jobs or candidates...`
            }
            className="max-h-28 flex-1 resize-none bg-transparent px-2 py-1 text-sm text-[var(--qh-text)] placeholder:text-[var(--qh-text-subtle)] focus:outline-none"
          />
          {streaming ? (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Stop generating"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <>
              {messages.some((m) => m.role === 'user') && (
                <button
                  type="button"
                  onClick={handleRegenerate}
                  title="Regenerate last answer"
                  aria-label="Regenerate last answer"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface)] hover:text-[var(--qh-text)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--qh-accent)] text-[var(--qh-accent-contrast)] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );

  if (mode === 'floating') {
    return (
      <div
        role="dialog"
        aria-label={`${assistantName} chat panel`}
        className="fixed bottom-20 right-4 z-50 flex h-[540px] max-h-[calc(100vh-8rem)] w-[calc(100vw-2rem)] max-w-[410px] flex-col overflow-hidden rounded-2xl qh-glass shadow-2xl md:bottom-6 md:right-6"
      >
        {chatBody}
      </div>
    );
  }

  // Full-page /assistant layout with conversation history sidebar
  return (
    <div className="grid h-[calc(100vh-9.5rem)] min-h-[540px] grid-cols-1 gap-4 lg:grid-cols-12">
      <aside className="hidden flex-col overflow-hidden rounded-2xl qh-card lg:col-span-3 lg:flex">
        <div className="flex items-center justify-between border-b border-[var(--qh-border)] px-4 py-3">
          <span className="text-xs font-semibold text-[var(--qh-text)]">Conversations</span>
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--qh-accent)] hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[var(--qh-text-subtle)]">
              No saved chats yet.
            </p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors ${
                  activeConvId === conv.id
                    ? 'bg-[var(--qh-accent-soft)] font-medium text-[var(--qh-text)]'
                    : 'text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveConvId(conv.id)}
                  className="min-w-0 flex-1 truncate text-left"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteChat(conv.id)}
                  aria-label="Delete conversation"
                  className="opacity-60 hover:text-rose-500 hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl qh-card lg:col-span-9">
        {chatBody}
      </section>
    </div>
  );
}
