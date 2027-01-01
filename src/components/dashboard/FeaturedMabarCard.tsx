import {
  Calendar,
  Users,
  Timer,
  QrCode,
  ShieldCheck,
  Bot,
  Ticket,
  Play,
  Lock,
  Sparkles,
} from 'lucide-react';
import type { MabarSession, ParticipantTicket } from '../../types/mabar';
import { VISUAL_RENDER_SPECS } from '../../data/games';
import { useCountdown } from '../../hooks/useCountdown';

interface FeaturedMabarCardProps {
  session: MabarSession;
  activeTicket: ParticipantTicket | null;
  onJoinClick: () => void;
  onViewTicketClick: () => void;
  onEnterLobby: () => void;
}

export function FeaturedMabarCard({
  session,
  activeTicket,
  onJoinClick,
  onViewTicketClick,
  onEnterLobby,
}: FeaturedMabarCardProps) {
  const { formatted, isExpired } = useCountdown(session.kickoffAt);
  const slotPercent = Math.min(
    100,
    Math.round((session.paidSlots / session.maxSlots) * 100),
  );
  const remainingSlots = Math.max(0, session.maxSlots - session.paidSlots);
  const isUnscheduled = session.status === 'unscheduled';
  const isCheckin = session.status === 'checkin_10m';
  const isPlaying = session.status === 'playing' || (isCheckin && isExpired);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/70 p-6 shadow-2xl shadow-emerald-950/50 sm:p-8">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />

      <div className="relative grid gap-6 lg:grid-cols-12 lg:items-center">
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            {isUnscheduled && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300">
                <Lock className="h-3.5 w-3.5" />
                Mabar Belum Dijadwalkan
              </span>
            )}
            {session.status === 'open_registration' && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                Pendaftaran &amp; QRIS Dibuka
              </span>
            )}
            {isCheckin && !isExpired && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-300">
                <Timer className="h-3.5 w-3.5" />
                Waktu Tunggu Login 10 Menit
              </span>
            )}
            {isPlaying && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-300">
                <Play className="h-3.5 w-3.5 fill-current" />
                Sedang Main &bull; Auto-Play Aktif
              </span>
            )}
            <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-xs font-medium text-slate-300">
              {'\u26BD'} Unggulan Utama
            </span>
          </div>

          <div>
            <h2 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
              {session.title}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
              Format <strong className="text-white">{session.maxSlots} Slot Maksimal (7 vs 7)</strong> &mdash;{' '}
              {session.teamAName} (7 pemain) vs {session.teamBName}{' '}
              (7 pemain). Check-In ditutup otomatis pada sisa{' '}
              <strong className="text-amber-300">04:00</strong>; pemain yang belum
              Check-In maupun slot kosong otomatis diisi Bot AI saat <em>auto-play</em>.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/60 px-3 py-2 ring-1 ring-slate-800">
              <Calendar className="h-4 w-4 text-emerald-400" />
              {session.scheduledLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/60 px-3 py-2 ring-1 ring-slate-800">
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              Admin sebagai Wasit &amp; Operator
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/60 px-3 py-2 ring-1 ring-slate-800">
              <Bot className="h-4 w-4 text-sky-400" />
              Auto-Fill Bot AI
            </span>
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-800/80 bg-slate-950/45 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              Visual Arena: Lapangan Kampung 3D &amp; Penonton Pinggir Lapangan
            </p>
            <div className="flex flex-wrap gap-1.5">
              {VISUAL_RENDER_SPECS.map((spec) => (
                <span
                  key={spec}
                  className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                >
                  {spec}
                </span>
              ))}
            </div>
          </div>

          {!isUnscheduled && (
            <div className="max-w-lg space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                  <Users className="h-4 w-4 text-emerald-400" />
                  {session.paidSlots} / {session.maxSlots} Slot Terisi
                </span>
                <span className="text-slate-400">
                  Sisa {remainingSlots} slot (diisi Bot jika belum penuh)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-500"
                  style={{ width: `${slotPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-700/80 bg-slate-950/80 p-5 backdrop-blur lg:col-span-4">
          {isUnscheduled ? (
            <div className="space-y-3 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Status Saat Ini
              </p>
              <p className="text-lg font-extrabold text-slate-200">
                Menunggu Jadwal Admin
              </p>
              <p className="text-xs leading-relaxed text-slate-400">
                Begitu Admin membuka sesi dan menetapkan biaya tiket, tombol
                pembayaran QRIS otomatis muncul di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Biaya Tiket Mabar
                  </p>
                  <p className="mt-0.5 text-2xl font-black text-white">
                    {session.basePrice === 0
                      ? 'GRATIS'
                      : `Rp ${session.basePrice.toLocaleString('id-ID')}`}
                  </p>
                  {session.basePrice > 0 && (
                    <p className="text-[11px] text-amber-300/90">
                      + 3 digit kode unik GoPay QRIS
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Room
                  </p>
                  <p className="mt-0.5 rounded bg-slate-800 px-2 py-0.5 font-mono text-sm font-bold tracking-widest text-emerald-300">
                    {session.roomCode}
                  </p>
                </div>
              </div>

              {!isPlaying && (
                <div className="flex items-center justify-between rounded-xl bg-slate-900 px-3.5 py-2.5 ring-1 ring-slate-800">
                  <span className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Timer className="h-4 w-4 text-amber-400" />
                    {isCheckin ? 'Auto-Play Dalam' : 'Menuju Kick-off'}
                  </span>
                  <span
                    className={`font-mono text-base font-black ${
                      isCheckin ? 'text-amber-400' : 'text-white'
                    }`}
                  >
                    {formatted}
                  </span>
                </div>
              )}

              {activeTicket ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 font-bold text-white">
                        <Ticket className="h-3.5 w-3.5 text-emerald-400" />
                        {activeTicket.ticketCode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          activeTicket.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : activeTicket.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {activeTicket.status === 'approved'
                          ? 'Lunas / ACC'
                          : activeTicket.status === 'rejected'
                            ? 'Ditolak'
                            : 'Menunggu ACC'}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-400">
                      {activeTicket.playerName} &bull; No. {activeTicket.jerseyNumber} &bull;{' '}
                      {activeTicket.preferredTeam === 'A'
                        ? session.teamAName
                        : session.teamBName}
                    </p>
                  </div>

                  {activeTicket.status === 'approved' && (isCheckin || isPlaying) ? (
                    <button
                      type="button"
                      onClick={onEnterLobby}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      {isPlaying ? 'Masuk Arena Sekarang' : 'Masuk Lobi Tunggu'}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={onViewTicketClick}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
                  >
                    Lihat Detail Tiket &amp; QRIS
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onJoinClick}
                  disabled={remainingSlots === 0 && !isPlaying}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 px-4 py-3.5 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <QrCode className="h-4 w-4" />
                  {remainingSlots === 0
                    ? 'Kuota 24 Slot Penuh'
                    : isPlaying
                      ? 'Daftar Susulan (Ambil Alih Bot)'
                      : 'Gabung Mabar & Bayar QRIS'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}