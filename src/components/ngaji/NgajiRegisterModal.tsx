import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Heart,
  QrCode,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  MabarSession,
  ParticipantGender,
  ParticipantTicket,
} from '../../types/mabar';

interface NgajiRegisterModalProps {
  session: MabarSession;
  existingTicket: ParticipantTicket | null;
  onClose: () => void;
  onTicketCreated: (ticket: ParticipantTicket) => void;
  onResetTicket: () => void;
  onEnterLobby: () => void;
}

const QRIS_IMAGE_PATH = '/qris.png';

function createNgajiTicketCode(): string {
  const ts = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = Math.floor(10 + Math.random() * 89);
  return `NGJ-${ts}${rand}`;
}

export function NgajiRegisterModal({
  session,
  existingTicket,
  onClose,
  onTicketCreated,
  onResetTicket,
  onEnterLobby,
}: NgajiRegisterModalProps) {
  const [playerName, setPlayerName] = useState(existingTicket?.playerName ?? '');
  const [whatsapp, setWhatsapp] = useState(existingTicket?.whatsapp ?? '');
  const [gender, setGender] = useState<ParticipantGender>(
    existingTicket?.participantGender ?? 'L',
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [qrisError, setQrisError] = useState(false);
  const [zoomQris, setZoomQris] = useState(false);

  const isFinished = session.status === 'finished';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = playerName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Nama jamaah minimal 2 karakter.');
      return;
    }
    if (cleanName.length > 40) {
      setErrorMsg('Nama jamaah maksimal 40 karakter.');
      return;
    }
    setErrorMsg('');

    const ticket: ParticipantTicket = {
      ticketCode: createNgajiTicketCode(),
      sessionId: session.id,
      roomCode: session.roomCode,
      playerName: cleanName,
      whatsapp: whatsapp.trim(),
      jerseyNumber: 1,
      preferredTeam: gender === 'P' ? 'B' : 'A',
      preferredRole: 'inti',
      basePrice: 0,
      uniqueCode: 0,
      totalAmount: 0,
      status: 'pending_acc',
      participantGender: gender,
      createdAt: new Date().toISOString(),
    };
    onTicketCreated(ticket);
  };

  const renderInfaqBox = (compact = false) => (
    <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5">
      <div className="flex items-start gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
          <Heart className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold text-amber-200">
            Infaq terbaik untuk pengembangan komunitas
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/80">
            Pendaftaran mengaji <strong>GRATIS (Rp 0)</strong> dan tetap melalui ACC Admin. Infaq bersifat 100% sukarela (tidak wajib &amp; tidak menghambat ACC).
          </p>
        </div>
      </div>

      {!qrisError ? (
        <div className={`mt-3 flex ${compact ? 'flex-row items-center gap-3' : 'flex-col items-center gap-2'}`}>
          <button
            type="button"
            onClick={() => setZoomQris(true)}
            aria-label="Perbesar QRIS infaq"
            className="overflow-hidden rounded-xl bg-white p-1.5 shadow transition hover:scale-[1.02]"
          >
            <img
              src={QRIS_IMAGE_PATH}
              alt="QRIS Infaq Terbaik Komunitas SaHaBat Mabar"
              onError={() => setQrisError(true)}
              className={compact ? 'h-24 w-24 object-contain' : 'h-40 w-40 object-contain'}
            />
          </button>
          <div className={compact ? 'space-y-1.5' : 'text-center'}>
            <a
              href={QRIS_IMAGE_PATH}
              download="QRIS-Infaq-SaHaBat-Mabar.png"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-[#0b0f17] px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Simpan QRIS</span>
            </a>
            <p className="text-[10px] text-amber-100/70">
              Ketuk gambar untuk memperbesar atau simpan ke galeri HP.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[11px] text-slate-400">
          <QrCode className="h-4 w-4 shrink-0 text-amber-300" />
          <span>QRIS infaq dapat ditanyakan langsung ke Admin / Ustadz.</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/80 p-4 backdrop-blur-sm">
      <div className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#11191d] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-[#0c1417] px-5 py-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-300">
              Halaqah Mengaji • Room {session.roomCode}
            </span>
            <h2 className="mt-1.5 truncate text-base font-black text-white">
              {session.title}
            </h2>
            <p className="text-[11px] text-slate-400">
              {session.ngajiTarget ? `${session.ngajiTarget} • ` : ''}
              {session.scheduledLabel || 'Pendaftaran Jamaah'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela pendaftaran mengaji"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[80vh] space-y-4 overflow-y-auto p-5">
          {existingTicket ? (
            <div className="space-y-4">
              {existingTicket.status === 'approved' ? (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-center">
                  <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-400" />
                  <h3 className="mt-2 text-sm font-black text-white">
                    Alhamdulillah, Pendaftaran Disetujui!
                  </h3>
                  <p className="mt-1 text-xs text-emerald-200/85">
                    {existingTicket.playerName} (
                    {existingTicket.participantGender === 'P' ? 'Akhwat' : 'Ikhwan'})
                    &bull; Kode <span className="font-mono font-bold">{existingTicket.ticketCode}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEnterLobby();
                    }}
                    className="mt-4 w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
                  >
                    Masuk Surau 3D Sekarang
                  </button>
                </div>
              ) : existingTicket.status === 'rejected' ? (
                <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-center">
                  <XCircle className="mx-auto h-9 w-9 text-rose-400" />
                  <h3 className="mt-2 text-sm font-black text-white">
                    Pendaftaran Belum Disetujui
                  </h3>
                  <p className="mt-1 text-xs text-rose-200/80">
                    Silakan hubungi Admin / Ustadz atau ajukan pendaftaran ulang.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-center">
                  <Clock className="mx-auto h-9 w-9 text-amber-300" />
                  <h3 className="mt-2 text-sm font-black text-white">
                    Menunggu ACC Admin / Ustadz
                  </h3>
                  <p className="mt-1 text-xs text-slate-200">
                    {existingTicket.playerName} (
                    {existingTicket.participantGender === 'P' ? 'Akhwat' : 'Ikhwan'})
                    &bull; Kode{' '}
                    <span className="font-mono font-bold text-amber-300">
                      {existingTicket.ticketCode}
                    </span>
                  </p>
                  <p className="mt-2 text-[11px] text-slate-300">
                    Biaya pendaftaran: <strong className="text-emerald-300">GRATIS (Rp 0)</strong>. Halaman ini otomatis berubah begitu di-ACC.
                  </p>
                </div>
              )}

              {renderInfaqBox(true)}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onResetTicket}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 text-xs font-bold text-slate-300 hover:border-slate-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Daftar Ulang</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-white hover:bg-slate-700"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-emerald-200">
                  Biaya Halaqah
                </span>
                <span className="font-black text-emerald-300">
                  GRATIS (Rp 0) • ACC Admin
                </span>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-200">
                  Nama Lengkap Jamaah *
                </span>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Contoh: Ahmad Fauzi / Aisyah"
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-200">
                  Nomor WhatsApp (Opsional)
                </span>
                <input
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="0812xxxxxxxx (untuk konfirmasi Ustadz)"
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <div className="space-y-1.5 text-xs">
                <span className="font-bold text-slate-200">
                  Kategori Jamaah *
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGender('L')}
                    className={`rounded-xl border px-3 py-2.5 text-center text-xs font-extrabold transition ${
                      gender === 'L'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    Ikhwan (Laki-laki)
                  </button>
                  <button
                    type="button"
                    onClick={() => setGender('P')}
                    className={`rounded-xl border px-3 py-2.5 text-center text-xs font-extrabold transition ${
                      gender === 'P'
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                        : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    Akhwat (Perempuan)
                  </button>
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>
                    Bila Ikhwan &amp; Akhwat sama-sama hadir, tirai sutra pemisah (satir) otomatis dipasang di Surau 3D.
                  </span>
                </p>
              </div>

              {renderInfaqBox(true)}

              {errorMsg && (
                <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={isFinished}
                className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-extrabold text-slate-950 shadow-lg shadow-emerald-950/50 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isFinished
                  ? 'Sesi Sudah Selesai'
                  : 'Daftar Halaqah (Gratis — Tunggu ACC Admin)'}
              </button>
            </form>
          )}
        </div>
      </div>

      {zoomQris && (
        <div
          onClick={() => setZoomQris(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-6"
        >
          <div className="max-w-sm rounded-2xl bg-white p-4 text-center shadow-2xl">
            <img
              src={QRIS_IMAGE_PATH}
              alt="QRIS Infaq Terbaik Komunitas"
              className="mx-auto max-h-[70vh] w-full object-contain"
            />
            <p className="mt-2 text-xs font-bold text-slate-800">
              Infaq terbaik untuk pengembangan komunitas
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Ketuk di mana saja untuk menutup
            </p>
          </div>
        </div>
      )}
    </div>
  );
}