import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  ExternalLink,
  LogOut,
  Calendar,
  Users,
  Clock,
  Wallet,
  Sliders,
  Receipt,
  CheckCircle2,
  Play,
} from 'lucide-react';
import { ScheduleControlTab } from '../components/admin/ScheduleControlTab';
import { PaymentsQueueTab } from '../components/admin/PaymentsQueueTab';
import { SquadBoardTab } from '../components/admin/SquadBoardTab';
import { NgajiAdminSection } from '../components/ngaji/NgajiAdminSection';
import { signOutAdmin, useAdminAuth } from '../lib/adminAuth';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  addSimulatedTicket,
  subscribeStoreError,
  deleteTicket,
  formatRupiah,
  getGameById,
  loadNgajiSession,
  loadNgajiTickets,
  loadSession,
  loadTickets,
  saveSession,
  subscribeStore,
  toggleTicketTeam,
  updateTicketStatus,
} from '../lib/mabarStore';
import type {
  MabarSession,
  ParticipantTicket,
  SessionStatus,
  TicketStatus,
} from '../types/mabar';

type AdminTab = 'jadwal' | 'verifikasi' | 'skuad';

const STATUS_LABEL_MAP: Record<SessionStatus, string> = {
  unscheduled: 'Belum Dijadwalkan',
  open_registration: 'Pendaftaran Dibuka',
  checkin_10m: 'Timer 10 Menit',
  playing: 'Auto-Play Live',
  finished: 'Selesai',
};

export function AdminPanelPage() {
  const navigate = useNavigate();
  const [logoFailed, setLogoFailed] = useState(false);
  const [adminMode, setAdminMode] = useState<'sport' | 'ngaji'>('sport');
  const [activeTab, setActiveTab] = useState<AdminTab>('verifikasi');
  const [session, setSession] = useState<MabarSession>(() => loadSession());
  const [tickets, setTickets] = useState<ParticipantTicket[]>(() => loadTickets());
  const [ngajiSession, setNgajiSession] = useState<MabarSession>(() =>
    loadNgajiSession(),
  );
  const [ngajiTickets, setNgajiTickets] = useState<ParticipantTicket[]>(() =>
    loadNgajiTickets(),
  );
  const [toast, setToast] = useState('');

  const { auth } = useAdminAuth();

  useEffect(() => {
    const unsubStore = subscribeStore(() => {
      setSession(loadSession());
      setTickets(loadTickets());
      setNgajiSession(loadNgajiSession());
      setNgajiTickets(loadNgajiTickets());
    });
    const unsubErr = subscribeStoreError((msg) => {
      setToast(msg);
      window.setTimeout(() => {
        setToast((curr) => (curr === msg ? '' : curr));
      }, 4200);
    });
    return () => {
      unsubStore();
      unsubErr();
    };
  }, []);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? '' : curr));
    }, 2800);
  };

  const kpi = useMemo(() => {
    const approved = tickets.filter((t) => t.status === 'approved');
    const pending = tickets.filter((t) => t.status === 'pending_acc');
    const revenue = approved.reduce((sum, item) => sum + item.totalAmount, 0);
    return {
      approvedCount: approved.length,
      pendingCount: pending.length,
      botCount: Math.max(0, session.maxSlots - approved.length),
      revenue,
    };
  }, [tickets, session.maxSlots]);

  const activeGame = getGameById(session.gameId);

  const handleSaveSession = (next: MabarSession, message: string) => {
    const saved = saveSession(next);
    setSession(saved);
    showToast(message);
  };

  const handleUpdateTicketStatus = (ticketCode: string, status: TicketStatus) => {
    updateTicketStatus(ticketCode, status);
    const label =
      status === 'approved'
        ? 'di-ACC (Lunas)'
        : status === 'rejected'
          ? 'ditolak'
          : 'dikembalikan ke Menunggu ACC';
    showToast(`Tiket ${ticketCode} berhasil ${label}.`);
  };

  const handleToggleTeam = (ticketCode: string) => {
    toggleTicketTeam(ticketCode);
    showToast(`Tim peserta tiket ${ticketCode} berhasil ditukar.`);
  };

  const handleDeleteTicket = (ticketCode: string) => {
    deleteTicket(ticketCode);
    showToast(`Tiket ${ticketCode} dihapus.`);
  };

  const handleAddSimulated = () => {
    const created = addSimulatedTicket(session);
    showToast(
      `Peserta simulasi ${created.playerName} (${created.ticketCode}) ditambahkan.`,
    );
  };

  const handleLogout = () => {
    void signOutAdmin().finally(() => {
      navigate('/admin/login', { replace: true });
    });
  };

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b0f17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            {!logoFailed ? (
              <img
                src="/logo.png"
                alt="Logo SaHaBat Mabar"
                onError={() => setLogoFailed(true)}
                className="h-10 w-10 rounded-xl bg-slate-900 object-contain ring-1 ring-slate-700"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-sm font-black text-white">
                SM
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-white">
                  Panel <span className="text-orange-400">Admin</span>
                </h1>
                <span
                  className={`hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold sm:inline-flex ${
                    adminMode === 'ngaji'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {adminMode === 'ngaji' ? 'Ustadz & Moderator' : 'Wasit & Operator'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {auth?.email ?? 'Admin SaHaBat Mabar'} &bull; {isSupabaseConfigured ? 'Supabase Auth & Realtime Aktif' : 'Mode Fallback Lokal'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(adminMode === 'ngaji' ? ngajiSession.roomCode : session.roomCode) !== '-' && (
              <Link
                to={`/room/${adminMode === 'ngaji' ? ngajiSession.roomCode : session.roomCode}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  adminMode === 'ngaji'
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'border-slate-700 bg-[#131a26] text-slate-200 hover:border-orange-400/60 hover:text-orange-300'
                }`}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>
                  Room {adminMode === 'ngaji' ? ngajiSession.roomCode : session.roomCode}
                </span>
              </Link>
            )}

            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#131a26] px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-orange-400/60 hover:text-orange-300"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {toast && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Pemisah Mode Panel Admin: Olahraga vs Halaqah Mengaji */}
        <section className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-[#0d141e] p-2">
          <button
            type="button"
            onClick={() => setAdminMode('sport')}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:flex-none ${
              adminMode === 'sport'
                ? 'bg-orange-500 text-white shadow'
                : 'text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            <span>Olahraga &amp; Sepak Bola</span>
            {kpi.pendingCount > 0 && (
              <span className="rounded-full bg-black/35 px-2 py-0.5 font-mono text-[10px]">
                {kpi.pendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setAdminMode('ngaji')}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:flex-none ${
              adminMode === 'ngaji'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            <span>Halaqah Mengaji (Surau 3D)</span>
            {ngajiTickets.filter((t) => t.status === 'pending_acc').length > 0 && (
              <span className="rounded-full bg-black/25 px-2 py-0.5 font-mono text-[10px]">
                {ngajiTickets.filter((t) => t.status === 'pending_acc').length}
              </span>
            )}
          </button>
        </section>

        {adminMode === 'sport' ? (
        <>
        {/* KPI Ringkas */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Status Sesi</span>
              <Calendar className="h-4 w-4 text-orange-400" />
            </div>
            <p className="mt-2 truncate text-sm font-black text-white sm:text-base">
              {STATUS_LABEL_MAP[session.status]}
            </p>
            <p className="mt-1 truncate text-[11px] text-slate-400">
              {activeGame.name} &bull; Room{' '}
              <span className="font-mono font-bold text-orange-300">
                {session.roomCode}
              </span>
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Slot ACC / Kuota</span>
              <Users className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 font-mono text-xl font-black text-white">
              {kpi.approvedCount} / {session.maxSlots}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Sisa {kpi.botCount} slot otomatis Bot AI
            </p>
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-[#131a26] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Antrean ACC QRIS</span>
              <Clock className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 font-mono text-xl font-black text-amber-300">
              {kpi.pendingCount} Tiket
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Cocokkan 3 digit unik GoPay
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Kas Terverifikasi</span>
              <Wallet className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-2 font-mono text-base font-black text-white sm:text-xl">
              {formatRupiah(kpi.revenue)}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Harga dasar {formatRupiah(session.basePrice)}
            </p>
          </div>
        </section>

        {/* Tab Navigasi Panel Admin */}
        <section className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('verifikasi')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
              activeTab === 'verifikasi'
                ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/20'
                : 'border border-slate-800 bg-[#131a26] text-slate-300 hover:border-slate-600'
            }`}
          >
            <Receipt className="h-4 w-4" />
            <span>Verifikasi QRIS</span>
            {kpi.pendingCount > 0 && (
              <span className="rounded-full bg-slate-950/60 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                {kpi.pendingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('jadwal')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
              activeTab === 'jadwal'
                ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/20'
                : 'border border-slate-800 bg-[#131a26] text-slate-300 hover:border-slate-600'
            }`}
          >
            <Sliders className="h-4 w-4" />
            <span>Jadwal, Timer &amp; Wasit</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('skuad')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
              activeTab === 'skuad'
                ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/20'
                : 'border border-slate-800 bg-[#131a26] text-slate-300 hover:border-slate-600'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Skuad &amp; Bot AI</span>
          </button>
        </section>

        {activeTab === 'verifikasi' && (
          <PaymentsQueueTab
            session={session}
            tickets={tickets}
            onUpdateStatus={handleUpdateTicketStatus}
            onToggleTeam={handleToggleTeam}
            onDeleteTicket={handleDeleteTicket}
            onAddSimulated={handleAddSimulated}
          />
        )}

        {activeTab === 'jadwal' && (
          <ScheduleControlTab
            session={session}
            onSaveSession={handleSaveSession}
          />
        )}

        {activeTab === 'skuad' && (
          <SquadBoardTab
            session={session}
            tickets={tickets}
            onToggleTeam={handleToggleTeam}
          />
        )}
        </>
        ) : (
          <NgajiAdminSection
            session={ngajiSession}
            tickets={ngajiTickets}
            onNotify={showToast}
          />
        )}
      </main>
    </div>
  );
}