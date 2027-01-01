import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { ArrowLeft, MessageSquare, Send } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { ChatMessage } from '../types/marketplace';
import { PageGuideBanner } from './PageGuideBanner';

export interface ActiveChatTarget {
  recipientId: string;
  recipientName: string;
  productId?: string;
  productTitle?: string;
}

interface MessagesViewProps {
  user: User | null;
  messages: ChatMessage[];
  initialTarget: ActiveChatTarget | null;
  onSignIn: () => Promise<void>;
  onBack: () => void;
}

function buildThreadId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

function toMillis(val: unknown): number {
  return (val as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
}

export function MessagesView({
  user,
  messages,
  initialTarget,
  onSignIn,
  onBack,
}: MessagesViewProps) {
  const [selectedTarget, setSelectedTarget] = useState<ActiveChatTarget | null>(initialTarget);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialTarget) setSelectedTarget(initialTarget);
  }, [initialTarget]);

  const threads = useMemo(() => {
    if (!user) return [];
    const map = new Map<
      string,
      {
        threadId: string;
        otherId: string;
        otherName: string;
        lastText: string;
        lastMs: number;
        unread: number;
        productTitle?: string;
      }
    >();

    for (const msg of messages) {
      const otherId = msg.senderId === user.uid ? msg.recipientId : msg.senderId;
      const otherName = msg.senderId === user.uid ? msg.recipientName : msg.senderName;
      const ms = toMillis(msg.createdAt);
      const isUnread = msg.recipientId === user.uid && !msg.readBy?.includes(user.uid);
      const existing = map.get(msg.threadId);
      if (!existing) {
        map.set(msg.threadId, {
          threadId: msg.threadId,
          otherId,
          otherName,
          lastText: msg.text,
          lastMs: ms,
          unread: isUnread ? 1 : 0,
          productTitle: msg.productTitle,
        });
      } else {
        if (ms >= existing.lastMs) {
          existing.lastText = msg.text;
          existing.lastMs = ms;
          if (msg.productTitle) existing.productTitle = msg.productTitle;
        }
        if (isUnread) existing.unread += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastMs - a.lastMs);
  }, [messages, user]);

  const activeThreadId =
    user && selectedTarget ? buildThreadId(user.uid, selectedTarget.recipientId) : null;

  const threadMessages = useMemo(() => {
    if (!activeThreadId) return [];
    return messages
      .filter((m) => m.threadId === activeThreadId)
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
  }, [messages, activeThreadId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages.length, activeThreadId]);

  // Mark unread messages in open thread as read
  useEffect(() => {
    if (!user || !activeThreadId) return;
    const unread = threadMessages.filter(
      (m) => m.recipientId === user.uid && !m.readBy?.includes(user.uid),
    );
    unread.forEach((m) => {
      void updateDoc(doc(db, 'messages', m.id), {
        readBy: Array.from(new Set([...(m.readBy || []), user.uid])).slice(0, 2),
      }).catch(() => {});
    });
  }, [user, activeThreadId, threadMessages]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand/10 text-brand">
          <MessageSquare className="size-7" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">Messages</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Sign in with Google to chat in real time with buyers and sellers.
        </p>
        <button
          type="button"
          onClick={() => void onSignIn()}
          className="mt-6 h-11 rounded-xl bg-brand px-6 text-sm font-bold text-white"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTarget) return;
    const text = draft.trim().slice(0, 1000);
    if (!text) return;
    setSending(true);
    setError('');
    try {
      const threadId = buildThreadId(user.uid, selectedTarget.recipientId);
      const participants = [user.uid, selectedTarget.recipientId].sort();
      const payload: Record<string, unknown> = {
        threadId,
        participants,
        senderId: user.uid,
        senderName: (user.displayName || user.email?.split('@')[0] || 'Kisakye Member').slice(0, 100),
        recipientId: selectedTarget.recipientId,
        recipientName: selectedTarget.recipientName.slice(0, 100) || 'Kisakye Shop',
        text,
        readBy: [user.uid],
        createdAt: serverTimestamp(),
      };
      if (selectedTarget.productId) payload.productId = selectedTarget.productId.slice(0, 128);
      if (selectedTarget.productTitle) payload.productTitle = selectedTarget.productTitle.slice(0, 120);
      await addDoc(collection(db, 'messages'), payload);
      setDraft('');
    } catch (err) {
      setError('Could not send message. Please try again.');
      handleFirestoreError(err, OperationType.CREATE, 'messages');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-brand"
      >
        <ArrowLeft className="size-3.5" /> Back
      </button>
      <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900">Messages</h1>
      <p className="mt-0.5 text-xs text-slate-500">
        Direct real-time chat between buyers and sellers on KISAKYE DIGITAL GADGETS.
      </p>

      <PageGuideBanner
        id="messages"
        className="mt-4"
        tone="blue"
        title="Tips for safe marketplace chat"
        description="Use Messages to talk directly with shops before paying or after placing an order."
        steps={[
          'Ask about exact availability, warranty, or wholesale bulk discounts.',
          'Confirm delivery fees and expected pickup or courier times.',
          'Keep your order reference handy so sellers can reply faster.',
        ]}
      />

      <div className="mt-5 grid gap-4 md:grid-cols-[280px_1fr]">
        {/* Conversation list */}
        <div className="rounded-2xl bg-white p-2 ring-1 ring-slate-200">
          {threads.length === 0 && !selectedTarget ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No conversations yet. Tap &ldquo;Contact seller&rdquo; on any product or order to start a chat.
            </div>
          ) : (
            <div className="space-y-1">
              {selectedTarget && !threads.some((t) => t.threadId === activeThreadId) && (
                <button
                  type="button"
                  onClick={() => setSelectedTarget(selectedTarget)}
                  className="w-full rounded-xl bg-brand/5 p-3 text-left ring-1 ring-brand/20"
                >
                  <p className="truncate text-xs font-bold text-brand">
                    {selectedTarget.recipientName}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    New conversation{selectedTarget.productTitle ? ` · ${selectedTarget.productTitle}` : ''}
                  </p>
                </button>
              )}
              {threads.map((t) => {
                const active = t.threadId === activeThreadId;
                return (
                  <button
                    key={t.threadId}
                    type="button"
                    onClick={() =>
                      setSelectedTarget({
                        recipientId: t.otherId,
                        recipientName: t.otherName,
                        productTitle: t.productTitle,
                      })
                    }
                    className={`w-full rounded-xl p-3 text-left transition ${
                      active ? 'bg-brand text-white' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold">{t.otherName}</p>
                      {t.unread > 0 && (
                        <span className="rounded-full bg-brand-orange px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {t.unread}
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-0.5 truncate text-[11px] ${
                        active ? 'text-white/80' : 'text-slate-500'
                      }`}
                    >
                      {t.lastText}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active chat panel */}
        <div className="flex min-h-[420px] flex-col rounded-2xl bg-white ring-1 ring-slate-200">
          {!selectedTarget ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-slate-500">
              <MessageSquare className="mb-2 size-8 text-slate-300" />
              Select a conversation to view messages.
            </div>
          ) : (
            <>
              <div className="border-b border-slate-100 px-4 py-3">
                <p className="font-display text-sm font-bold text-slate-900">
                  {selectedTarget.recipientName}
                </p>
                {selectedTarget.productTitle && (
                  <p className="text-[11px] text-slate-500">Re: {selectedTarget.productTitle}</p>
                )}
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-4 max-h-[360px]">
                {threadMessages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    Say hello to start your conversation.
                  </p>
                ) : (
                  threadMessages.map((m) => {
                    const mine = m.senderId === user.uid;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                            mine
                              ? 'bg-brand text-white'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          <p>{m.text}</p>
                          <p
                            className={`mt-1 text-[10px] ${
                              mine ? 'text-white/70' : 'text-slate-400'
                            }`}
                          >
                            {toMillis(m.createdAt)
                              ? new Date(toMillis(m.createdAt)).toLocaleTimeString('en-UG', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'Sending…'}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={handleSend} className="border-t border-slate-100 p-3">
                {error && <p className="mb-1.5 text-xs text-rose-600">{error}</p>}
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={1000}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Write a message…"
                    className="h-10 flex-1 rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-brand"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-50"
                  >
                    <Send className="size-3.5" /> Send
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
