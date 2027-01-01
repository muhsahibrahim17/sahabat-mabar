import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  QrCode,
  Download,
  Copy,
  Check,
  Maximize2,
  CheckCircle2,
  Clock,
  XCircle,
  User,
  Phone,
  Hash,
  Shield,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  RotateCcw,
  ImageOff,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Play,
} from 'lucide-react';
import { formatRupiah, generateRoomCode } from '../../lib/mabarStore';
import type { MabarSession, ParticipantTicket } from '../../types/mabar';

interface QrisPaymentModalProps {
  session: MabarSession;
  existingTicket: ParticipantTicket | null;
  onClose: () => void;
  onTicketCreated: (ticket: ParticipantTicket) => void;
  onSimulateApprove: () => void;
  onResetTicket: () => void;
}

const QRIS_IMAGE_PATH = '/qris.png';

function copyTextFallback(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function renderAmountHighlight(totalAmount: number) {
  if (totalAmount <= 0) {
    return (
      <span className="font-mono text-2xl font-black text-emerald-400">
        GRATIS
      </span>
    );
  }
  const prefix = Math.floor(totalAmount / 1000).toLocaleString('id-ID');
  const suffix = String(totalAmount % 1000).padStart(3, '0');
  return (
    <span className="font-mono text-2xl font-black tracking-tight text-white sm:text-3xl">
      Rp {prefix}.
      <span className="rounded-lg bg-orange-500/25 px-1.5 py-0.5 text-orange-300">
        {suffix}
      </span>
    </span>
  );
}

export function QrisPaymentModal({
  session,
  existingTicket,
  onClose,
  onTicketCreated,
  onSimulateApprove,
  onResetTicket,
}: QrisPaymentModalProps) {
  const isFree = session.basePrice <= 0;

  const [step, setStep] = useState<'form' | 'qris'>('form');
  const [playerName, setPlayerName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('10');
  const [preferredTeam, setPreferredTeam] = useState<'A' | 'B'>('A');
  const [preferredRole, setPreferredRole] = useState<
    'inti' | 'kiper' | 'cadangan'
  >('inti');
  const [formError, setFormError] = useState('');

  const [draftTicketCode, setDraftTicketCode] = useState('');
  const [draftUniqueCode, setDraftUniqueCode] = useState(0);

  const [copiedField, setCopiedField] = useState<'amount' | 'ticket' | null>(
    null,
  );
  const [qrisError, setQrisError] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [showQrisInTicket, setShowQrisInTicket] = useState(false);

  // Kunci scroll halaman belakang selama modal terbuka di HP/laptop
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isZoomed) {
          setIsZoomed(false);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isZoomed, onClose]);

  const handleCopy = async (value: string, field: 'amount' | 'ticket') => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        copied = true;
      } else {
        copied = copyTextFallback(value);
      }
    } catch {
      copied = copyTextFallback(value);
    }

    if (copied) {
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((curr) => (curr === field ? null : curr));
      }, 1800);
    }
  };

  const draftTotalAmount = isFree ? 0 : session.basePrice + draftUniqueCode;

  const buildTicket = (
    ticketCode: string,
    uniqueCode: number,
    status: ParticipantTicket['status'],
  ): ParticipantTicket => {
    const parsedJersey = Math.min(99, Math.max(0, Number(jerseyNumber) || 10));
    return {
      ticketCode,
      sessionId: session.id,
      roomCode: session.roomCode,
      playerName: playerName.trim(),
      whatsapp: whatsapp.replace(/[^\d+]/g, ''),
      jerseyNumber: parsedJersey,
      preferredTeam,
      preferredRole,
      basePrice: session.basePrice,
      uniqueCode: isFree ? 0 : uniqueCode,
      totalAmount: isFree ? 0 : session.basePrice + uniqueCode,
      status,
      createdAt: new Date().toISOString(),
    };
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = playerName.trim();
    const cleanedDigits = whatsapp.replace(/\D/g, '');

    if (cleanedName.length < 2) {
      setFormError('Nama panggilan minimal 2 huruf.');
      return;
    }
    if (cleanedDigits.length < 9) {
      setFormError('Nomor WhatsApp tidak valid (minimal 9 digit).');
      return;
    }

    setFormError('');
    const nextTicketCode = `SHB-${generateRoomCode(4)}`;
    const nextUniqueCode = isFree ? 0 : Math.floor(101 + Math.random() * 898);

    if (isFree) {
      onTicketCreated(buildTicket(nextTicketCode, 0, 'approved'));
      return;
    }

    setDraftTicketCode(nextTicketCode);
    setDraftUniqueCode(nextUniqueCode);
    setQrisError(false);
    setStep('qris');
  };

  const handleConfirmPaid = () => {
    const code = draftTicketCode || `SHB-${generateRoomCode(4)}`;
    const uniq = draftUniqueCode || Math.floor(101 + Math.random() * 898);
    onTicketCreated(buildTicket(code, uniq, 'pending_acc'));
  };

  const renderQrisCard = (amountToPay: number, ticketCodeForRef: string) => (
    <div className="space-y-3">
      {/* Nominal unik */}
      <div className="rounded-2xl border border-orange-500/35 bg-[#0b0f17] p-3.5 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Transfer Tepat Sesuai Nominal
        </p>
        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
          {renderAmountHighlight(amountToPay)}
        </div>
        {amountToPay > 0 && (
          <p className="mt-1 text-[11px] text-slate-400">
            Tiket {formatRupiah(session.basePrice)} + 3 digit unik{' '}
            <strong className="text-orange-300">
              {String(amountToPay % 1000).padStart(3, '0')}
            </strong>
          </p>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleCopy(String(amountToPay), 'amount')}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-orange-500/15 px-3 py-2 text-xs font-extrabold text-orange-300 transition hover:bg-orange-500 hover:text-white"
          >
            {copiedField === 'amount' ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Nominal Disalin</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Salin Nominal</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCopy(ticketCodeForRef, 'ticket')}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-bold text-slate-200 transition hover:border-slate-500"
          >
            {copiedField === 'ticket' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-sans text-emerald-300">Disalin</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-slate-400" />
                <span>{ticketCodeForRef}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Kotak Putih QRIS agar tidak terpotong & mudah di-scan */}
      <div className="rounded-2xl border border-slate-700/80 bg-[#0b0f17] p-3">
        {!qrisError ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setIsZoomed(true)}
              aria-label="Perbesar gambar QRIS"
              className="group relative mx-auto block w-full max-w-[270px] overflow-hidden rounded-2xl bg-white p-3 shadow-lg ring-1 ring-slate-200/80 transition active:scale-[0.99]"
            >
              <img
                src={QRIS_IMAGE_PATH}
                alt="QRIS Pembayaran SaHaBat Mabar"
                onError={() => setQrisError(true)}
                className="mx-auto block h-auto max-h-[340px] w-full select-none rounded-lg object-contain"
              />
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-slate-900/90 px-2.5 py-1 text-[10px] font-bold text-white">
                <Maximize2 className="h-3 w-3" />
                Ketuk untuk perbesar
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsZoomed(true)}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-orange-400 hover:text-orange-300"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Perbesar</span>
              </button>

              <a
                href={QRIS_IMAGE_PATH}
                download="QRIS-SaHaBat-Mabar.png"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Simpan QRIS</span>
              </a>
            </div>

            <p className="flex items-start gap-2 rounded-xl border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-[11px] leading-relaxed text-sky-200">
              <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span>
                Bayar dari 1 HP? Ketuk <strong>Simpan QRIS</strong> lalu pilih
                gambar dari galeri di GoPay, DANA, OVO, atau m-banking.
              </span>
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 px-4 py-6 text-center">
            <ImageOff className="h-8 w-8 text-amber-300" />
            <p className="mt-2 text-xs font-extrabold text-amber-200">
              File public\qris.png belum ditemukan
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              Pastikan gambar QRIS sudah diletakkan di folder{' '}
              <code className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-orange-300">
                public\qris.png
              </code>{' '}
              dengan nama huruf kecil persis.
            </p>
            <button
              type="button"
              onClick={() => setQrisError(false)}
              className="mt-3 rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-700"
            >
              Coba Muat Ulang
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const modalTitle = existingTicket
    ? 'Status Tiket Mabar'
    : step === 'qris'
      ? 'Bayar via QRIS'
      : 'Daftar & Gabung Mabar';

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modalTitle}
          className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-700/90 bg-[#131a26] shadow-2xl sm:rounded-3xl"
        >
          {/* Header tetap di atas agar tombol tutup selalu mudah dijangkau */}
          <div className="shrink-0 border-b border-slate-800 bg-[#131a26] px-4 pb-3 pt-2.5 sm:px-5 sm:pt-4">
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-600/80 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                  <QrCode className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-black text-white sm:text-base">
                    {modalTitle}
                  </h2>
                  <p className="truncate text-[11px] text-slate-400">
                    {session.title} &bull; Room{' '}
                    <span className="font-mono font-bold text-orange-300">
                      {session.roomCode}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal pembayaran"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Isi dapat digulir halus di HP */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
            {existingTicket ? (
              <div className="space-y-4">
                <div
                  className={`rounded-2xl border p-4 text-center ${
                    existingTicket.status === 'approved'
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : existingTicket.status === 'rejected'
                        ? 'border-rose-500/40 bg-rose-500/10'
                        : 'border-amber-500/40 bg-amber-500/10'
                  }`}
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0b0f17]">
                    {existingTicket.status === 'approved' && (
                      <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                    )}
                    {existingTicket.status === 'rejected' && (
                      <XCircle className="h-6 w-6 text-rose-400" />
                    )}
                    {existingTicket.status === 'pending_acc' && (
                      <Clock className="h-6 w-6 text-amber-400" />
                    )}
                  </div>

                  <p className="mt-2.5 text-sm font-black text-white">
                    {existingTicket.status === 'approved'
                      ? 'Tiket Terverifikasi (LUNAS)'
                      : existingTicket.status === 'rejected'
                        ? 'Pembayaran Ditolak Admin'
                        : 'Menunggu ACC Admin'}
                  </p>
                  <p className="mt-1 font-mono text-xs font-bold tracking-wider text-orange-300">
                    {existingTicket.ticketCode}
                  </p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                    {existingTicket.status === 'approved'
                      ? 'Slot kamu sudah aman. Kamu bisa masuk ke room sesuai jadwal atau saat timer 10 menit dibuka.'
                      : existingTicket.status === 'rejected'
                        ? 'Silakan reset tiket lalu daftar ulang atau hubungi Admin.'
                        : 'Admin sedang mencocokkan 3 digit unik di mutasi GoPay. Pastikan nominal transfer sudah sesuai.'}
                  </p>
                </div>

                <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b0f17] p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Nama Pemain</span>
                    <span className="truncate font-bold text-white">
                      {existingTicket.playerName} (#{existingTicket.jerseyNumber}
                      )
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Tim &amp; Posisi</span>
                    <span className="font-bold text-slate-200">
                      {existingTicket.preferredTeam === 'A'
                        ? session.teamAName
                        : session.teamBName}{' '}
                      &bull; {existingTicket.preferredRole.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
                    <span className="text-slate-400">Total Bayar</span>
                    <span className="font-mono font-black text-orange-300">
                      {formatRupiah(existingTicket.totalAmount)}
                    </span>
                  </div>
                </div>

                {existingTicket.status === 'pending_acc' &&
                  existingTicket.totalAmount > 0 && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => setShowQrisInTicket((prev) => !prev)}
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-orange-400/60 hover:text-orange-300"
                      >
                        <QrCode className="h-4 w-4 text-orange-400" />
                        <span>
                          {showQrisInTicket
                            ? 'Sembunyikan QRIS'
                            : 'Lihat / Simpan Ulang QRIS'}
                        </span>
                        {showQrisInTicket ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>

                      {showQrisInTicket &&
                        renderQrisCard(
                          existingTicket.totalAmount,
                          existingTicket.ticketCode,
                        )}

                      <button
                        type="button"
                        onClick={onSimulateApprove}
                        className="min-h-[42px] w-full rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/10 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
                      >
                        Simulasi ACC Admin (Uji Lokal)
                      </button>
                    </div>
                  )}

                {existingTicket.status === 'approved' && (
                  <Link
                    to={`/room/${session.roomCode}`}
                    onClick={onClose}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-400"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Masuk Room {session.roomCode}</span>
                  </Link>
                )}

                <button
                  type="button"
                  onClick={onResetTicket}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-slate-300 transition hover:border-rose-400/50 hover:text-rose-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Ganti / Reset Tiket</span>
                </button>
              </div>
            ) : step === 'form' ? (
              <form id="qris-join-form" onSubmit={handleFormSubmit} className="space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0b0f17] px-3.5 py-2.5 text-xs">
                  <span className="text-slate-400">Tiket per Pemain</span>
                  <span className="font-mono text-sm font-black text-orange-300">
                    {formatRupiah(session.basePrice)}
                    {!isFree && (
                      <span className="font-sans text-[11px] font-normal text-slate-400">
                        {' '}
                        + unik
                      </span>
                    )}
                  </span>
                </div>

                {formError && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="player-name"
                    className="mb-1.5 block text-xs font-semibold text-slate-300"
                  >
                    Nama Pemain / Panggilan
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      id="player-name"
                      type="text"
                      required
                      maxLength={32}
                      autoComplete="name"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Contoh: Andi Pratama"
                      className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-10 pr-3.5 text-base text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none sm:text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="player-wa"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      Nomor WhatsApp
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="player-wa"
                        type="tel"
                        inputMode="tel"
                        required
                        autoComplete="tel"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="0812xxxxxxxx"
                        className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-10 pr-3.5 text-base text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none sm:text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="player-jersey"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      No. Punggung
                    </label>
                    <div className="relative">
                      <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="player-jersey"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={99}
                        value={jerseyNumber}
                        onChange={(e) => setJerseyNumber(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-9 pr-3 font-mono text-base font-bold text-white focus:border-orange-500 focus:outline-none sm:text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                    <Shield className="h-3.5 w-3.5 text-orange-400" />
                    <span>Pilih Tim</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPreferredTeam('A')}
                      className={`min-h-[44px] truncate rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                        preferredTeam === 'A'
                          ? 'border-orange-400 bg-orange-500/20 text-orange-200'
                          : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                      }`}
                    >
                      {session.teamAName}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreferredTeam('B')}
                      className={`min-h-[44px] truncate rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                        preferredTeam === 'B'
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                      }`}
                    >
                      {session.teamBName}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Posisi / Peran
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'inti', label: 'Inti' },
                        { id: 'kiper', label: 'Kiper' },
                        { id: 'cadangan', label: 'Cadangan' },
                      ] as const
                    ).map((role) => (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setPreferredRole(role.id)}
                        className={`min-h-[42px] rounded-xl border px-2 py-2 text-xs font-bold transition ${
                          preferredRole === role.id
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                        }`}
                      >
                        {role.label}
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            ) : (
              renderQrisCard(draftTotalAmount, draftTicketCode)
            )}
          </div>

          {/* Footer tombol aksi menempel bawah & aman terhadap safe-area HP */}
          {!existingTicket && (
            <div className="shrink-0 border-t border-slate-800 bg-[#131a26] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
              {step === 'form' ? (
                <button
                  type="submit"
                  form="qris-join-form"
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-400"
                >
                  <span>
                    {isFree ? 'Daftar Gratis Sekarang' : 'Lanjut ke QRIS'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('form')}
                    aria-label="Kembali ke data pemain"
                    className="inline-flex min-h-[46px] shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-slate-200 transition hover:border-slate-500"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmPaid}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Saya Sudah Bayar</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mode Zoom Layar Penuh untuk QRIS */}
      {isZoomed && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/92 p-4 backdrop-blur-sm"
          onClick={() => setIsZoomed(false)}
        >
          <div
            className="relative flex max-h-[90dvh] w-full max-w-sm flex-col items-center rounded-3xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsZoomed(false)}
              aria-label="Tutup tampilan penuh QRIS"
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-white shadow hover:bg-slate-700"
            >
              <X className="h-4 w-4" />
            </button>

            <img
              src={QRIS_IMAGE_PATH}
              alt="QRIS SaHaBat Mabar Layar Penuh"
              className="max-h-[72dvh] w-auto max-w-full rounded-xl object-contain"
            />

            <a
              href={QRIS_IMAGE_PATH}
              download="QRIS-SaHaBat-Mabar.png"
              className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-orange-500"
            >
              <Download className="h-4 w-4" />
              <span>Simpan Gambar QRIS</span>
            </a>
          </div>
        </div>
      )}
    </>
  );
}