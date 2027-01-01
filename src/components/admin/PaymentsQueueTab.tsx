import { useMemo, useState } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  Copy,
  Check,
  UserPlus,
  MessageCircle,
  ArrowLeftRight,
} from 'lucide-react';
import { formatRupiah } from '../../lib/mabarStore';
import type {
  MabarSession,
  ParticipantTicket,
  TicketStatus,
} from '../../types/mabar';

interface PaymentsQueueTabProps {
  session: MabarSession;
  tickets: ParticipantTicket[];
  onUpdateStatus: (ticketCode: string, status: TicketStatus) => void;
  onToggleTeam: (ticketCode: string) => void;
  onDeleteTicket: (ticketCode: string) => void;
  onAddSimulated: () => void;
}

type StatusFilter = 'all' | TicketStatus;

function toWaLink(rawPhone: string, message: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const intl = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  return `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
}

function renderUniqueHighlight(ticket: ParticipantTicket) {
  if (ticket.totalAmount <= 0) {
    return <span className="font-bold text-emerald-300">GRATIS</span>;
  }
  const prefix = Math.floor(ticket.totalAmount / 1000).toLocaleString('id-ID');
  const suffix = String(ticket.totalAmount % 1000).padStart(3, '0');
  return (
    <span className="font-mono text-sm font-black text-white">
      Rp {prefix}.
      <span className="rounded bg-orange-500/25 px-1 text-orange-300">
        {suffix}
      </span>
    </span>
  );
}

export function PaymentsQueueTab({
  session,
  tickets,
  onUpdateStatus,
  onToggleTeam,
  onDeleteTicket,
  onAddSimulated,
}: PaymentsQueueTabProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [copiedRecap, setCopiedRecap] = useState(false);

  const counts = useMemo(() => {
    return {
      all: tickets.length,
      pending_acc: tickets.filter((t) => t.status === 'pending_acc').length,
      approved: tickets.filter((t) => t.status === 'approved').length,
      rejected: tickets.filter((t) => t.status === 'rejected').length,
    };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (filter !== 'all' && ticket.status !== filter) return false;
      if (!q) return true;
      return (
        ticket.playerName.toLowerCase().includes(q) ||
        ticket.ticketCode.toLowerCase().includes(q) ||
        String(ticket.uniqueCode).includes(q) ||
        String(ticket.totalAmount).includes(q) ||
        ticket.whatsapp.includes(q)
      );
    });
  }, [tickets, filter, query]);

  const handleCopyRecap = async () => {
    const approved = tickets.filter((t) => t.status === 'approved');
    const teamA = approved.filter((t) => t.preferredTeam === 'A');
    const teamB = approved.filter((t) => t.preferredTeam === 'B');
    const botCount = Math.max(0, session.maxSlots - approved.length);

    const lines = [
      `*REKAP MABAR - ${session.title.toUpperCase()}*`,
      `Room: ${session.roomCode} | Jadwal: ${session.scheduledLabel}`,
      `Tiket: ${formatRupiah(session.basePrice)} | Slot ACC: ${approved.length}/${session.maxSlots} (Bot AI: ${botCount})`,
      '',
      `*${session.teamAName} (${teamA.length})*`,
      ...(teamA.length > 0
        ? teamA.map(
            (p, idx) =>
              `${idx + 1}. ${p.playerName} (#${p.jerseyNumber} - ${p.preferredRole.toUpperCase()})`,
          )
        : ['- Belum ada pemain']),
      '',
      `*${session.teamBName} (${teamB.length})*`,
      ...(teamB.length > 0
        ? teamB.map(
            (p, idx) =>
              `${idx + 1}. ${p.playerName} (#${p.jerseyNumber} - ${p.preferredRole.toUpperCase()})`,
          )
        : ['- Belum ada pemain']),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedRecap(true);
      window.setTimeout(() => setCopiedRecap(false), 1800);
    } catch {
      // Abaikan jika clipboard diblokir browser
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#131a26] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, kode tiket (SHB-...), atau 3 digit unik GoPay..."
            className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-10 pr-3.5 text-xs text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none sm:text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onAddSimulated}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-orange-400 hover:text-orange-300"
          >
            <UserPlus className="h-4 w-4" />
            <span>+ Simulasi Peserta</span>
          </button>

          <button
            type="button"
            onClick={handleCopyRecap}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-orange-400"
          >
            {copiedRecap ? (
              <>
                <Check className="h-4 w-4" />
                <span>Rekap Disalin</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Salin Rekap WA</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `Semua (${counts.all})` },
            { id: 'pending_acc', label: `Menunggu ACC (${counts.pending_acc})` },
            { id: 'approved', label: `Lunas / ACC (${counts.approved})` },
            { id: 'rejected', label: `Ditolak (${counts.rejected})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              filter === item.id
                ? 'bg-orange-500 text-white'
                : 'border border-slate-800 bg-[#131a26] text-slate-300 hover:border-slate-600'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {filteredTickets.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-10 text-center text-xs text-slate-400">
          Tidak ada tiket yang cocok dengan filter atau pencarian saat ini.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTickets.map((ticket) => {
            const teamLabel =
              ticket.preferredTeam === 'A'
                ? session.teamAName
                : session.teamBName;
            const waText =
              ticket.status === 'approved'
                ? `Halo ${ticket.playerName}, tiket ${ticket.ticketCode} untuk ${session.title} (Room ${session.roomCode}) sudah DI-ACC. Siap masuk lobi!`
                : `Halo ${ticket.playerName}, konfirmasi tiket ${ticket.ticketCode} dengan nominal ${formatRupiah(ticket.totalAmount)} sedang dicek Admin SaHaBat Mabar.`;

            return (
              <div
                key={ticket.ticketCode}
                className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-[#131a26] p-4 transition hover:border-slate-700 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="grid flex-1 gap-3 sm:grid-cols-3 sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black tracking-wider text-orange-300">
                        {ticket.ticketCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ticket.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : ticket.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {ticket.status === 'approved' && (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {ticket.status === 'rejected' && (
                          <XCircle className="h-3 w-3" />
                        )}
                        {ticket.status === 'pending_acc' && (
                          <Clock className="h-3 w-3" />
                        )}
                        {ticket.status === 'approved'
                          ? 'Lunas / ACC'
                          : ticket.status === 'rejected'
                            ? 'Ditolak'
                            : 'Menunggu ACC'}
                      </span>
                    </div>
                    <p className="text-sm font-extrabold text-white">
                      {ticket.playerName}{' '}
                      <span className="font-mono text-xs font-semibold text-slate-400">
                        #{ticket.jerseyNumber}
                      </span>
                    </p>
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          ticket.preferredTeam === 'A'
                            ? 'bg-orange-500/15 text-orange-300'
                            : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {teamLabel}
                      </span>
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                        {ticket.preferredRole}
                      </span>
                    </div>
                    <a
                      href={toWaLink(ticket.whatsapp, waText)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>{ticket.whatsapp}</span>
                    </a>
                  </div>

                  <div className="space-y-0.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Cocokkan Mutasi GoPay
                    </p>
                    <div>{renderUniqueHighlight(ticket)}</div>
                    {ticket.uniqueCode > 0 && (
                      <p className="text-[10px] text-slate-500">
                        Tiket {formatRupiah(ticket.basePrice)} + unik{' '}
                        <strong className="text-orange-300">
                          {ticket.uniqueCode}
                        </strong>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3 lg:border-t-0 lg:pt-0">
                  {ticket.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(ticket.ticketCode, 'approved')}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>ACC</span>
                    </button>
                  )}

                  {ticket.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(ticket.ticketCode, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Tolak</span>
                    </button>
                  )}

                  {ticket.status !== 'pending_acc' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStatus(ticket.ticketCode, 'pending_acc')
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-[#0b0f17] px-2.5 py-2 text-xs font-semibold text-slate-300 hover:border-amber-400/60 hover:text-amber-300"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Pending</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleTeam(ticket.ticketCode)}
                    title="Pindahkan ke tim lawan"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0b0f17] p-2 text-slate-300 transition hover:border-sky-400/60 hover:text-sky-300"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTicket(ticket.ticketCode)}
                    title="Hapus tiket"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0b0f17] p-2 text-slate-400 transition hover:border-rose-500/60 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}