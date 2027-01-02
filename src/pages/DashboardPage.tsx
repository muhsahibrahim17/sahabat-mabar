import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  MapPin,
  Calendar,
  QrCode,
  Timer,
  Bot,
  X,
  CalendarClock,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { GameCard } from '../components/dashboard/GameCard';
import { UpcomingMatchRow } from '../components/dashboard/UpcomingMatchRow';
import { QrisPaymentModal } from '../components/payment/QrisPaymentModal';
import { NgajiRegisterModal } from '../components/ngaji/NgajiRegisterModal';
import { GAMES_CATALOG } from '../data/games';
import {
  getCheckinPhase,
  isCheckinClosedPhase,
  useLobbyCountdown,
} from '../hooks/useLobbyCountdown';
import {
  clearMyNgajiTicket,
  clearMyTicket,
  subscribeStoreError,
  getGameById,
  loadMyNgajiTicket,
  loadMyTicket,
  loadNgajiSession,
  loadSession,
  subscribeStore,
  upsertMyTicket,
} from '../lib/mabarStore';
import type {
  GameItem,
  MabarSession,
  ParticipantTicket,
} from '../types/mabar';

export function DashboardPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<MabarSession>(() => loadSession());
  const [activeTicket, setActiveTicket] = useState<ParticipantTicket | null>(
    () => loadMyTicket(),
  );
  const [ngajiSession, setNgajiSession] = useState<MabarSession>(() =>
    loadNgajiSession(),
  );
  const [myNgajiTicket, setMyNgajiTicket] = useState<ParticipantTicket | null>(
    () => loadMyNgajiTicket(),
  );
  const [isQrisOpen, setIsQrisOpen] = useState(false);
  const [isNgajiModalOpen, setIsNgajiModalOpen] = useState(false);
  const [lockedGame, setLockedGame] = useState<GameItem | null>(null);

  const [selectedActivity, setSelectedActivity] = useState('all');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [selectedSchedule, setSelectedSchedule] = useState('all');

  useEffect(() => {
    const unsubStore = subscribeStore(() => {
      setSession(loadSession());
      setActiveTicket(loadMyTicket());
      setNgajiSession(loadNgajiSession());
      setMyNgajiTicket(loadMyNgajiTicket());
    });
    const unsubErr = subscribeStoreError((msg) => {
      window.alert(msg);
    });
    return () => {
      unsubStore();
      unsubErr();
    };
  }, []);

  const isSessionActive = session.status !== 'unscheduled';
  const countdown = useLobbyCountdown(isSessionActive ? session.kickoffAt : '');
  const checkinPhase = getCheckinPhase(session.status, countdown);
  const isRegistrationClosed = isSessionActive && isCheckinClosedPhase(checkinPhase);
  const hasApprovedTicket = activeTicket?.status === 'approved';
  const canEnterLobby = hasApprovedTicket && isSessionActive;

  const registrationClosedAlert =
    checkinPhase === 'finished'
      ? 'Pertandingan sudah selesai. Pendaftaran untuk sesi ini sudah ditutup.'
      : checkinPhase === 'live'
        ? 'Pertandingan sedang berlangsung (Auto-Play Live). Pendaftaran baru sudah ditutup.'
        : 'Pendaftaran & Check-In sudah ditutup otomatis (sisa waktu ≤ 04:00).';

  const isNgajiActive = ngajiSession.status !== 'unscheduled';
  const hasApprovedNgajiTicket = myNgajiTicket?.status === 'approved';

  const handleOpenJoinModal = () => {
    if (activeTicket) {
      setIsQrisOpen(true);
      return;
    }
    if (!isSessionActive) {
      setLockedGame(getGameById(session.gameId));
      return;
    }
    if (isRegistrationClosed) {
      window.alert(registrationClosedAlert);
      return;
    }
    setIsQrisOpen(true);
  };

  const handleOpenNgajiModal = () => {
    if (myNgajiTicket) {
      setIsNgajiModalOpen(true);
      return;
    }
    if (!isNgajiActive) {
      setLockedGame(getGameById('ngaji'));
      return;
    }
    if (ngajiSession.status === 'finished') {
      window.alert('Sesi mengaji sudah selesai — tunggu sesi selanjutnya.');
      return;
    }
    setIsNgajiModalOpen(true);
  };

  const filteredGames = useMemo(() => {
    return GAMES_CATALOG.filter((game) => {
      if (selectedActivity !== 'all' && game.id !== selectedActivity) {
        return false;
      }
      const isPlayable =
        game.id === 'ngaji'
          ? isNgajiActive
          : game.id === session.gameId && isSessionActive;
      if (selectedSchedule === 'active' && !isPlayable) {
        return false;
      }
      if (selectedSchedule === 'unscheduled' && isPlayable) {
        return false;
      }
      return true;
    });
  }, [
    selectedActivity,
    selectedSchedule,
    isSessionActive,
    isNgajiActive,
    session.gameId,
  ]);

  const upcomingLockedPreviews = useMemo(() => {
    return GAMES_CATALOG.filter(
      (game) =>
        game.id !== session.gameId && !(isNgajiActive && game.id === 'ngaji'),
    ).slice(0, 2);
  }, [session.gameId, isNgajiActive]);

  const handleSaveTicket = (ticket: ParticipantTicket) => {
    upsertMyTicket(ticket);
    setActiveTicket(ticket);
    setSession(loadSession());
  };


  const handleResetTicket = () => {
    clearMyTicket();
    setActiveTicket(null);
    setSession(loadSession());
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedRoom = roomCodeInput.trim().toUpperCase();
    if (cleanedRoom) {
      navigate(`/room/${cleanedRoom}`);
      return;
    }
    const section = document.getElementById('kegiatan');
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleMainCtaClick = () => {
    if (canEnterLobby) {
      navigate(`/room/${session.roomCode}`);
      return;
    }
    handleOpenJoinModal();
  };

  const mainButtonLabel = canEnterLobby
    ? checkinPhase === 'live'
      ? 'Tonton Live'
      : checkinPhase === 'finished'
        ? 'Lihat Lobi'
        : 'Masuk ke Check-In'
    : activeTicket
      ? 'Lihat Tiket'
      : checkinPhase === 'finished'
        ? 'Sesi Selesai'
        : checkinPhase === 'live'
          ? 'Laga Sedang Live'
          : isRegistrationClosed
            ? 'Daftar Ditutup'
            : 'Gabung Mabar / Login';

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100">
      <Navbar
        onJoinMainClick={handleMainCtaClick}
        mainButtonLabel={mainButtonLabel}
      />

      <main className="mx-auto max-w-7xl space-y-12 px-4 pb-16 sm:px-6">
        <section
          id="beranda"
          className="relative scroll-mt-24 overflow-hidden pb-2 pt-12 text-center sm:pt-16"
        >
          <div className="pointer-events-none absolute left-1/2 top-0 h-64 w-[520px] -translate-x-1/2 rounded-full bg-orange-500/10 blur-3xl" />

          <div className="relative mx-auto max-w-3xl space-y-4">
            <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
              SaHaBat <span className="text-orange-400">Mabar</span>
            </h1>
            <p className="mx-auto max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Temukan Teman Bermain &amp; Olahraga Bersama Kami!
              <br className="hidden sm:inline" /> Gabung mabar seru kapan saja,
              di mana saja.
            </p>
          </div>

          <form
            id="cari-mabar"
            onSubmit={handleSearchSubmit}
            className="relative mx-auto mt-8 flex max-w-3xl flex-col gap-2 rounded-2xl border border-slate-700/80 bg-[#131a26]/95 p-2 shadow-2xl shadow-black/50 sm:flex-row sm:items-center sm:gap-1"
          >
            <div className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2 sm:rounded-none sm:border-r sm:border-slate-800">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <select
                aria-label="Pilih Kegiatan"
                value={selectedActivity}
                onChange={(e) => setSelectedActivity(e.target.value)}
                className="w-full bg-transparent text-base font-semibold text-slate-100 focus:outline-none sm:text-sm"
              >
                <option value="all" className="bg-[#131a26] text-white">
                  Pilih Kegiatan (Semua)
                </option>
                {GAMES_CATALOG.map((game) => (
                  <option
                    key={game.id}
                    value={game.id}
                    className="bg-[#131a26] text-white"
                  >
                    {game.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2 sm:rounded-none sm:border-r sm:border-slate-800">
              <MapPin className="h-4 w-4 shrink-0 text-orange-400" />
              <input
                type="text"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                maxLength={8}
                placeholder={`Lokasi / Kode Room (${session.roomCode})`}
                className="w-full bg-transparent text-base font-semibold uppercase tracking-wide text-white placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2">
              <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
              <select
                aria-label="Tanggal dan Jam"
                value={selectedSchedule}
                onChange={(e) => setSelectedSchedule(e.target.value)}
                className="w-full bg-transparent text-base font-semibold text-slate-100 focus:outline-none sm:text-sm"
              >
                <option value="all" className="bg-[#131a26] text-white">
                  Tanggal &amp; Jam (Semua)
                </option>
                <option value="active" className="bg-[#131a26] text-white">
                  Sedang Dibuka
                </option>
                <option value="unscheduled" className="bg-[#131a26] text-white">
                  Belum Dijadwalkan
                </option>
              </select>
            </div>

            <button
              type="submit"
              className="shrink-0 rounded-xl bg-orange-500 px-6 py-3 text-xs font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-400 sm:text-sm"
            >
              {roomCodeInput.trim() ? 'Masuk Room' : 'Cari Jadwal'}
            </button>
          </form>
        </section>

        <section id="kegiatan" className="scroll-mt-24 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
              Pilih Kegiatan Mabar Populer
            </h2>
            {(selectedActivity !== 'all' || selectedSchedule !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSelectedActivity('all');
                  setSelectedSchedule('all');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:border-orange-400 hover:text-orange-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filter
              </button>
            )}
          </div>

          {filteredGames.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-10 text-center">
              <p className="text-sm font-bold text-slate-200">
                Tidak ada cabang yang cocok dengan filter tersebut.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedActivity('all');
                  setSelectedSchedule('all');
                }}
                className="mt-4 rounded-xl bg-orange-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-orange-400"
              >
                Tampilkan Semua 8 Cabang
              </button>
            </div>
          ) : (
            <>
            {ngajiSession.status === 'finished' && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-gradient-to-r from-[#10201d] to-[#111820] px-4 py-3 text-xs text-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-200">
                    Selesai
                  </span>
                  <span className="font-bold text-white">
                    Sesi Halaqah Mengaji telah selesai — tunggu sesi selanjutnya.
                  </span>
                  {ngajiSession.ngajiBookmark && (
                    <span className="text-[11px] text-amber-200">
                      &bull; Bookmark terakhir: {ngajiSession.ngajiBookmark}
                    </span>
                  )}
                </div>
                {hasApprovedNgajiTicket && (
                  <button
                    type="button"
                    onClick={() => navigate(`/room/${ngajiSession.roomCode}`)}
                    className="rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-extrabold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    Lihat Ringkasan &amp; Catatan
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {filteredGames.map((game) => {
                const isNgajiCard = game.id === 'ngaji';
                return (
                  <div key={game.id} className="flex h-full flex-col">
                  <GameCard
                    game={game}
                    session={isNgajiCard ? ngajiSession : session}
                    hasApprovedTicket={
                      isNgajiCard ? hasApprovedNgajiTicket : hasApprovedTicket
                    }
                    hasExistingTicket={
                      isNgajiCard
                        ? Boolean(myNgajiTicket)
                        : Boolean(activeTicket)
                    }
                    onJoinActive={
                      isNgajiCard ? handleOpenNgajiModal : handleOpenJoinModal
                    }
                    onEnterLobby={() =>
                      navigate(
                        `/room/${isNgajiCard ? ngajiSession.roomCode : session.roomCode}`,
                      )
                    }
                    onSelectLocked={(selected) => setLockedGame(selected)}
                  />
                  {isNgajiCard && ngajiSession.status === 'finished' && (
                    <div className="mt-2 rounded-xl border border-emerald-500/35 bg-[#101c1a] px-3 py-1.5 text-center text-[11px] font-bold text-emerald-200">
                      Selesai &mdash; Tunggu sesi selanjutnya
                    </div>
                  )}
                  </div>
                );
              })}
            </div>
            </>
          )}
        </section>

        <UpcomingMatchRow
          session={session}
          activeTicket={activeTicket}
          lockedPreviews={upcomingLockedPreviews}
          onJoinClick={handleOpenJoinModal}
          onEnterLobby={() => navigate(`/room/${session.roomCode}`)}
          onSelectLocked={(selected) => setLockedGame(selected)}
        />

        <section
          id="komunitas"
          className="grid scroll-mt-24 gap-3 sm:grid-cols-3"
        >
          <div className="flex items-start gap-3 rounded-2xl border border-slate-800/80 bg-[#131a26]/70 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-white">
                1. Bayar QRIS &amp; 3 Digit Unik
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Scan GoPay QRIS sesuai nominal unik, klik &ldquo;Saya Sudah
                Bayar&rdquo;, tunggu ACC Admin.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-800/80 bg-[#131a26]/70 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Timer className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-white">
                2. Waktu Tunggu Login 10 Menit
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Masuk ke room saat timer 10 menit dibuka dan pilih slot Tim A
                atau Tim B sebelum kick-off.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-800/80 bg-[#131a26]/70 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-white">
                3. Auto-Play + Bot AI
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Tepat saat waktu tunggu habis, laga langsung jalan dan slot
                kosong otomatis diisi Bot AI. Admin berperan sebagai Wasit.
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-dashed border-slate-700 bg-[#131a26]/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-400">
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              <span>
                Jadwal, harga tiket QRIS, timer 10 menit, dan ACC peserta
                sekarang dikontrol langsung dari{' '}
                <strong className="text-slate-200">Panel Admin</strong>.
              </span>
            </p>
            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-bold text-amber-300 transition hover:bg-amber-500 hover:text-slate-950"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Buka Panel Admin</span>
            </Link>
          </div>
        </section>
      </main>

      <footer
        id="tentang"
        className="border-t border-slate-800/80 bg-[#080b12] pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 text-center text-xs text-slate-500"
      >
        <p className="font-bold text-slate-300">
          SaHaBat <span className="text-orange-400">Mabar</span>
        </p>
        <p className="mt-1">
          Ayo temukan sahabat mabar dan berkembang bersama
        </p>
        <p className="mt-1.5 text-[11px] font-medium text-slate-400">
          by Muh.Sahib.R
        </p>
      </footer>

      {isQrisOpen && (
        <QrisPaymentModal
          session={session}
          existingTicket={activeTicket}
          onClose={() => setIsQrisOpen(false)}
          onTicketCreated={handleSaveTicket}
          onResetTicket={handleResetTicket}
        />
      )}

      {isNgajiModalOpen && (
        <NgajiRegisterModal
          session={ngajiSession}
          existingTicket={myNgajiTicket}
          onClose={() => setIsNgajiModalOpen(false)}
          onTicketCreated={(ticket) => {
            upsertMyTicket(ticket);
            setMyNgajiTicket(ticket);
            setNgajiSession(loadNgajiSession());
          }}
          onResetTicket={() => {
            clearMyNgajiTicket();
            setMyNgajiTicket(null);
            setNgajiSession(loadNgajiSession());
          }}
          onEnterLobby={() => navigate(`/room/${ngajiSession.roomCode}`)}
        />
      )}

      {lockedGame && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#131a26] p-5 text-center shadow-2xl">
            <button
              type="button"
              onClick={() => setLockedGame(null)}
              aria-label="Tutup informasi"
              className="ml-auto flex rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700 bg-[#0b0f17] text-lg font-black text-orange-300">
              {lockedGame.emoji}
            </div>
            <h3 className="mt-3 text-lg font-extrabold text-white">
              {lockedGame.name}
            </h3>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <CalendarClock className="h-3.5 w-3.5" />
              {lockedGame.id === 'ngaji'
                ? 'Halaqah Belum Dibuka'
                : 'Mabar Belum Dijadwalkan'}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              {lockedGame.id === 'ngaji'
                ? 'Sesi halaqah mengaji belum dibuka oleh Admin / Ustadz. Pantau terus halaman utama saat jadwal baru tersedia.'
                : 'Cabang ini belum dibuka oleh Admin SaHaBat Mabar. Pantau terus halaman utama saat jadwal dan sesi room baru tersedia.'}
            </p>
            <button
              type="button"
              onClick={() => setLockedGame(null)}
              className="mt-5 w-full rounded-xl bg-orange-500 py-2.5 text-xs font-extrabold text-white transition hover:bg-orange-400"
            >
              Oke, Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}