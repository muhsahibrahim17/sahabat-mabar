import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { MessageSquare, Send, ShieldCheck } from 'lucide-react';
import type { LobbyChatMessage } from '../../types/mabar';

interface LobbyQuickChatProps {
  messages: LobbyChatMessage[];
  myTicketCode: string | null;
  onSendMessage: (text: string) => void;
}

const QUICK_PHRASES = [
  'Assalamu’alaikum!',
  'Siap mabar!',
  'Gass kick-off!',
  'Mantap Wasit!',
  'Semangat tim!',
];

export function LobbyQuickChat({
  messages,
  myTicketCode,
  onSendMessage,
}: LobbyQuickChatProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendMessage(draft);
    setDraft('');
  };

  return (
    <section className="flex flex-col rounded-2xl border border-slate-800 bg-[#131a26] p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-white sm:text-base">
          <MessageSquare className="h-4 w-4 text-orange-400" />
          <span>Obrolan Cepat Lobi</span>
        </h2>
        <span className="text-[11px] font-semibold text-slate-400">
          {messages.length} pesan
        </span>
      </div>

      {/* Daftar pesan scrollable */}
      <div
        ref={listRef}
        className="max-h-60 flex-1 space-y-2 overflow-y-auto overscroll-contain rounded-xl border border-slate-800/80 bg-[#0b0f17] p-3"
      >
        {messages.map((msg) => {
          const isSystem = msg.senderRole === 'system';
          const isAdmin = msg.senderRole === 'admin';
          const isMine = Boolean(
            myTicketCode && msg.ticketCode && msg.ticketCode === myTicketCode,
          );

          if (isSystem) {
            return (
              <div
                key={msg.id}
                className="rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-center text-[11px] text-amber-200/90"
              >
                {msg.text}
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`rounded-xl border px-3 py-2 text-xs ${
                isAdmin
                  ? 'border-amber-500/35 bg-amber-500/10'
                  : isMine
                    ? 'ml-6 border-orange-500/35 bg-orange-500/10'
                    : 'mr-6 border-slate-800 bg-[#131a26]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${
                    isAdmin
                      ? 'text-amber-300'
                      : isMine
                        ? 'text-orange-300'
                        : 'text-sky-300'
                  }`}
                >
                  {isAdmin && <ShieldCheck className="h-3 w-3" />}
                  {msg.senderName}
                </span>
                <span className="font-mono text-[9px] text-slate-500">
                  {new Date(msg.createdAt).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="mt-0.5 break-words text-slate-200">{msg.text}</p>
            </div>
          );
        })}
      </div>

      {/* Tombol sorakan cepat ramah HP */}
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {QUICK_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => onSendMessage(phrase)}
            className="shrink-0 rounded-full border border-slate-700 bg-[#0b0f17] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-orange-400 hover:text-orange-300"
          >
            {phrase}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-2.5 flex gap-2">
        <input
          type="text"
          maxLength={120}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Tulis pesan singkat untuk teman mabar..."
          className="min-h-[42px] flex-1 rounded-xl border border-slate-700 bg-[#0b0f17] px-3.5 py-2 text-base text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none sm:text-sm"
        />
        <button
          type="submit"
          aria-label="Kirim pesan lobi"
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-xl bg-orange-500 px-4 text-white transition hover:bg-orange-400"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}