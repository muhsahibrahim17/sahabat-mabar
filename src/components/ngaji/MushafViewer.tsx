import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileImage,
  FileText,
  Languages,
  Loader2,
  Moon,
  RotateCcw,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface MushafViewerProps {
  page: number;
  canControl: boolean;
  onChangePage: (nextPage: number) => void;
  onSetBookmark?: (bookmarkLabel: string) => void;
  bookmarkLabel?: string;
}

interface QuranAyah {
  number: number;
  numberInSurah: number;
  text: string;
  juz: number;
  page: number;
  surah: {
    number: number;
    name: string;
    englishName: string;
  };
}

interface QuranPageData {
  page: number;
  juz: number;
  ayahs: Array<QuranAyah & { translation?: string }>;
}

interface SurahItem {
  number: number;
  name: string;
  englishName: string;
  numberOfAyahs: number;
}

interface SurahGroup {
  surahNumber: number;
  surahName: string;
  englishName: string;
  ayahs: Array<QuranAyah & { translation?: string }>;
}

type QuranViewChoice = 'utsmani' | 'terjemahan' | 'mushaf15';
type MushafTheme = 'cream' | 'dark';

const VIEW_KEY = 'sahabat_mabar_mushaf_choice_v2';
const THEME_KEY = 'sahabat_mabar_mushaf_theme_v1';
const FONT_ID = 'sahabat-mabar-amiri-font';

const JUZ_START_PAGES: number[] = [
  1, 22, 42, 62, 82, 102, 122, 142, 162, 182,
  202, 222, 242, 262, 282, 302, 322, 342, 362, 382,
  402, 422, 442, 462, 482, 502, 522, 542, 562, 582,
];

const pageCache = new Map<number, QuranPageData>();
let cachedSurahs: SurahItem[] | null = null;
const surahStartPageCache = new Map<number, number>();

function clampPage(p: number): number {
  if (!Number.isFinite(p)) return 1;
  return Math.min(604, Math.max(1, Math.floor(p)));
}

function toArabicDigits(n: number): string {
  const digits = '٠١٢٣٤٥٦٧٨٩';
  return String(n).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

function stripLeadingBasmalah(
  text: string,
  surahNumber: number,
  ayahNum: number,
): { showBasmalah: boolean; body: string } {
  if (ayahNum !== 1 || surahNumber === 1 || surahNumber === 9) {
    return { showBasmalah: false, body: text };
  }
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/);
  if (words.length > 4 && words[0].startsWith('ب') && words[3].includes('م')) {
    return { showBasmalah: true, body: words.slice(4).join(' ') };
  }
  return { showBasmalah: true, body: trimmed };
}

function ensureArabicFont() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(FONT_ID)) return;
  const link = document.createElement('link');
  link.id = FONT_ID;
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap';
  document.head.appendChild(link);
}

function readStoredChoice(): QuranViewChoice {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    if (v === 'terjemahan' || v === 'mushaf15') return v;
    return 'utsmani';
  } catch {
    return 'utsmani';
  }
}

function readStoredTheme(): MushafTheme {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'cream';
  } catch {
    return 'cream';
  }
}

async function fetchQuranPage(page: number): Promise<QuranPageData> {
  const safePage = clampPage(page);
  const cached = pageCache.get(safePage);
  if (cached) return cached;

  const [arRes, idRes] = await Promise.all([
    fetch(`https://api.alquran.cloud/v1/page/${safePage}/quran-uthmani`),
    fetch(`https://api.alquran.cloud/v1/page/${safePage}/id.indonesian`).catch(() => null),
  ]);

  if (!arRes.ok) {
    throw new Error(`Gagal memuat teks halaman ${safePage} (HTTP ${arRes.status}).`);
  }
  const arJson = (await arRes.json()) as { data?: { ayahs?: QuranAyah[] } };
  const arAyahs = arJson?.data?.ayahs;
  if (!Array.isArray(arAyahs) || arAyahs.length === 0) {
    throw new Error(`Data halaman ${safePage} kosong.`);
  }

  const transMap = new Map<number, string>();
  if (idRes && idRes.ok) {
    const idJson = (await idRes.json().catch(() => null)) as {
      data?: { ayahs?: Array<{ number: number; text: string }> };
    } | null;
    for (const row of idJson?.data?.ayahs ?? []) {
      transMap.set(row.number, row.text);
    }
  }

  const merged: QuranPageData = {
    page: safePage,
    juz: arAyahs[0]?.juz ?? 1,
    ayahs: arAyahs.map((a) => ({
      ...a,
      translation: transMap.get(a.number),
    })),
  };
  pageCache.set(safePage, merged);
  return merged;
}

export function MushafViewer({
  page,
  canControl,
  onChangePage,
  onSetBookmark,
  bookmarkLabel,
}: MushafViewerProps) {
  const targetPage = clampPage(page);
  const [choice, setChoice] = useState<QuranViewChoice>(readStoredChoice);
  const [theme, setTheme] = useState<MushafTheme>(readStoredTheme);
  const [fontSize, setFontSize] = useState(28);
  const [imgZoom, setImgZoom] = useState(100);
  const [imgError, setImgError] = useState(false);

  const [followUstadz, setFollowUstadz] = useState(true);
  const [viewPage, setViewPage] = useState(targetPage);
  const [inputPage, setInputPage] = useState(String(targetPage));

  const [pageData, setPageData] = useState<QuranPageData | null>(
    () => pageCache.get(targetPage) ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [surahs, setSurahs] = useState<SurahItem[]>(() => cachedSurahs ?? []);
  const [selectedSurah, setSelectedSurah] = useState('');

  const showTranslation = choice === 'terjemahan';
  const isImageMode = choice === 'mushaf15';
  const isCream = theme === 'cream';

  useEffect(() => {
    ensureArabicFont();
  }, []);

  useEffect(() => {
    if (canControl || followUstadz) {
      setViewPage(targetPage);
      setInputPage(String(targetPage));
    }
  }, [targetPage, canControl, followUstadz]);

  useEffect(() => {
    setImgError(false);
  }, [viewPage, choice]);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_KEY, choice);
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // abaikan error storage
    }
  }, [choice, theme]);

  useEffect(() => {
    if (cachedSurahs) return;
    let cancelled = false;
    void fetch('https://api.alquran.cloud/v1/surah')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { data?: SurahItem[] } | null) => {
        if (cancelled || !Array.isArray(json?.data)) return;
        cachedSurahs = json.data;
        setSurahs(json.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cached = pageCache.get(viewPage);
    if (cached) {
      setPageData(cached);
      setErrorMsg('');
      setLoading(false);
    } else {
      setLoading(true);
      setErrorMsg('');
      void fetchQuranPage(viewPage)
        .then((data) => {
          if (cancelled) return;
          setPageData(data);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setErrorMsg(
            err instanceof Error ? err.message : 'Gagal memuat halaman Mushaf.',
          );
          setLoading(false);
        });
    }

    if (viewPage < 604 && !pageCache.has(viewPage + 1)) {
      void fetchQuranPage(viewPage + 1).catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [viewPage]);

  const navigateTo = useCallback(
    (nextRaw: number) => {
      const next = clampPage(nextRaw);
      setViewPage(next);
      setInputPage(String(next));
      if (canControl) {
        onChangePage(next);
      } else {
        setFollowUstadz(next === targetPage);
      }
    },
    [canControl, onChangePage, targetPage],
  );

  const handleJumpForm = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number(inputPage);
    if (!Number.isFinite(parsed)) {
      setInputPage(String(viewPage));
      return;
    }
    navigateTo(parsed);
  };

  const handleSurahSelect = async (surahNumberStr: string) => {
    setSelectedSurah(surahNumberStr);
    const num = Number(surahNumberStr);
    if (!Number.isFinite(num) || num < 1 || num > 114) return;
    const known = surahStartPageCache.get(num);
    if (known) {
      navigateTo(known);
      return;
    }
    try {
      const resp = await fetch(`https://api.alquran.cloud/v1/ayah/${num}:1/quran-uthmani`);
      const json = (await resp.json()) as { data?: { page?: number } };
      if (typeof json?.data?.page === 'number') {
        surahStartPageCache.set(num, json.data.page);
        navigateTo(json.data.page);
      }
    } catch {
      // abaikan error jaringan sesaat
    }
  };

  const surahGroups = useMemo<SurahGroup[]>(() => {
    if (!pageData) return [];
    const groups: SurahGroup[] = [];
    for (const ayah of pageData.ayahs) {
      const last = groups[groups.length - 1];
      if (!last || last.surahNumber !== ayah.surah.number) {
        groups.push({
          surahNumber: ayah.surah.number,
          surahName: ayah.surah.name,
          englishName: ayah.surah.englishName,
          ayahs: [ayah],
        });
      } else {
        last.ayahs.push(ayah);
      }
    }
    return groups;
  }, [pageData]);

  const currentJuz = pageData?.juz ?? 1;
  const pageHeaderLabel = useMemo(() => {
    if (!pageData || surahGroups.length === 0) return `Hal. ${viewPage}`;
    const names = surahGroups.map((g) => g.englishName).join(' • ');
    return `${names} • Juz ${pageData.juz} • Hal. ${viewPage}`;
  }, [pageData, surahGroups, viewPage]);

  const imageUrl = `https://android.quran.com/data/width_1024/page${String(viewPage).padStart(3, '0')}.png`;

  return (
    <div className="overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#11191d] shadow-xl">
      {/* Toolbar Atas */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0d1519] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-black text-white">
              {pageHeaderLabel}
            </p>
            <p className="text-[10px] text-slate-400">
              {canControl
                ? 'Sinkron Ustadz — pindah halaman otomatis diikuti jamaah'
                : followUstadz
                  ? `Mengikuti halaman Ustadz (Hal. ${targetPage})`
                  : `Membaca mandiri (Ustadz di Hal. ${targetPage})`}
            </p>
          </div>
        </div>

        {/* Pilihan Bebas per User: Utsmani / Utsmani + Arti / 15 Baris */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-slate-700 bg-[#0b1012] p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => setChoice('utsmani')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                choice === 'utsmani'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="h-3 w-3" />
              <span>Utsmani</span>
            </button>
            <button
              type="button"
              onClick={() => setChoice('terjemahan')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                choice === 'terjemahan'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Languages className="h-3 w-3" />
              <span>+ Arti</span>
            </button>
            <button
              type="button"
              onClick={() => setChoice('mushaf15')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                choice === 'mushaf15'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileImage className="h-3 w-3" />
              <span>15 Baris</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTheme(isCream ? 'dark' : 'cream')}
            aria-label="Ganti tema kertas mushaf"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-[#0b1012] text-slate-200 hover:border-emerald-400"
          >
            {isCream ? (
              <Moon className="h-3.5 w-3.5" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-amber-300" />
            )}
          </button>

          {!isImageMode ? (
            <>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(20, s - 2))}
                aria-label="Perkecil huruf Arab"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-[#0b1012] text-slate-200 hover:border-emerald-400"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(44, s + 2))}
                aria-label="Perbesar huruf Arab"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-[#0b1012] text-slate-200 hover:border-emerald-400"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setImgZoom((z) => Math.max(70, z - 15))}
                aria-label="Perkecil gambar mushaf"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-[#0b1012] text-slate-200 hover:border-emerald-400"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setImgZoom((z) => Math.min(160, z + 15))}
                aria-label="Perbesar gambar mushaf"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-[#0b1012] text-slate-200 hover:border-emerald-400"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bar Navigasi Halaman / Juz / Surah */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b1012] px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={viewPage <= 1}
            onClick={() => navigateTo(viewPage - 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#11191d] px-2.5 text-[11px] font-bold text-slate-200 hover:border-emerald-400 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Hal. -1</span>
          </button>

          <form onSubmit={handleJumpForm} className="flex items-center gap-1">
            <input
              type="number"
              min={1}
              max={604}
              value={inputPage}
              onChange={(e) => setInputPage(e.target.value)}
              aria-label="Nomor halaman Al-Qur'an"
              className="h-8 w-16 rounded-lg border border-slate-700 bg-[#11191d] px-2 text-center font-mono text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
            />
            <span className="text-[10px] text-slate-500">/ 604</span>
          </form>

          <button
            type="button"
            disabled={viewPage >= 604}
            onClick={() => navigateTo(viewPage + 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#11191d] px-2.5 text-[11px] font-bold text-slate-200 hover:border-emerald-400 disabled:opacity-40"
          >
            <span className="hidden sm:inline">Hal. +1</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Pilih Juz"
            value={currentJuz}
            onChange={(e) => {
              const j = Number(e.target.value);
              const start = JUZ_START_PAGES[j - 1];
              if (start) navigateTo(start);
            }}
            className="h-8 rounded-lg border border-slate-700 bg-[#11191d] px-2 text-[11px] font-bold text-slate-200 focus:border-emerald-400 focus:outline-none"
          >
            {JUZ_START_PAGES.map((_, idx) => (
              <option key={idx + 1} value={idx + 1}>
                Juz {idx + 1}
              </option>
            ))}
          </select>

          {surahs.length > 0 && (
            <select
              aria-label="Pilih Surah"
              value={selectedSurah}
              onChange={(e) => void handleSurahSelect(e.target.value)}
              className="h-8 max-w-[140px] rounded-lg border border-slate-700 bg-[#11191d] px-2 text-[11px] font-bold text-slate-200 focus:border-emerald-400 focus:outline-none"
            >
              <option value="">Loncat Surah...</option>
              {surahs.map((s) => (
                <option key={s.number} value={s.number}>
                  {s.number}. {s.englishName}
                </option>
              ))}
            </select>
          )}

          {!canControl && !followUstadz && (
            <button
              type="button"
              onClick={() => {
                setFollowUstadz(true);
                setViewPage(targetPage);
                setInputPage(String(targetPage));
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-400"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Ikuti Hal. {targetPage}</span>
            </button>
          )}

          {canControl && onSetBookmark && (
            <button
              type="button"
              onClick={() => {
                const firstSurah = surahGroups[0]?.englishName ?? '';
                const label = firstSurah
                  ? `Hal. ${viewPage} (QS. ${firstSurah})`
                  : `Hal. ${viewPage}`;
                onSetBookmark(label);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
            >
              <Bookmark className="h-3 w-3" />
              <span>Bookmark</span>
            </button>
          )}
        </div>
      </div>

      {/* Isi Halaman Al-Qur'an */}
      <div
        className={`max-h-[68vh] overflow-y-auto p-4 sm:p-5 ${
          isCream ? 'bg-[#fbf4e4] text-[#1f2937]' : 'bg-[#0e1518] text-slate-100'
        }`}
      >
        {isImageMode ? (
          <div className="flex flex-col items-center">
            {!imgError ? (
              <img
                src={imageUrl}
                alt={`Mushaf Al-Qur'an 15 Baris Halaman ${viewPage}`}
                onError={() => setImgError(true)}
                style={{
                  width: `${Math.min(160, Math.max(70, imgZoom))}%`,
                  maxWidth: '100%',
                }}
                className={`rounded-xl shadow-lg ${
                  isCream ? 'bg-white' : 'invert-[0.9] hue-rotate-180'
                }`}
              />
            ) : (
              <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-center">
                <p className="text-xs font-bold text-amber-700">
                  Gambar mushaf cetak 15 baris halaman {viewPage} sedang tidak dapat dimuat.
                </p>
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setChoice('utsmani')}
                    className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    Teks Utsmani
                  </button>
                  <button
                    type="button"
                    onClick={() => setChoice('terjemahan')}
                    className="rounded-xl border border-emerald-500/50 bg-[#0b1012] px-3 py-2 text-xs font-bold text-emerald-300"
                  >
                    Utsmani + Arti
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs font-semibold text-emerald-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Memuat halaman {viewPage}...</span>
          </div>
        ) : errorMsg ? (
          <div className="mx-auto max-w-md rounded-2xl border border-rose-500/35 bg-rose-500/10 p-5 text-center text-xs text-rose-500">
            <p className="font-bold">{errorMsg}</p>
            <button
              type="button"
              onClick={() => {
                pageCache.delete(viewPage);
                setErrorMsg('');
                setLoading(true);
                void fetchQuranPage(viewPage)
                  .then((d) => {
                    setPageData(d);
                    setLoading(false);
                  })
                  .catch((e) => {
                    setErrorMsg(e instanceof Error ? e.message : 'Gagal memuat.');
                    setLoading(false);
                  });
              }}
              className="mt-3 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950"
            >
              Coba Lagi
            </button>
          </div>
        ) : (
          <div
            className={`mx-auto max-w-2xl rounded-2xl border-2 px-4 py-5 sm:px-7 sm:py-6 ${
              isCream
                ? 'border-[#d4b886] bg-[#fffaf0] shadow-inner'
                : 'border-emerald-500/25 bg-[#121c20]'
            }`}
          >
            {surahGroups.map((group) => (
              <div key={`${group.surahNumber}-${viewPage}`} className="mb-5 last:mb-0">
                {group.ayahs[0]?.numberInSurah === 1 && (
                  <div
                    className={`mb-4 rounded-xl border px-3 py-2 text-center ${
                      isCream
                        ? 'border-[#c9a86a] bg-[#f4ead2] text-[#2c3e2f]'
                        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    }`}
                  >
                    <p
                      dir="rtl"
                      style={{ fontFamily: "'Amiri', serif" }}
                      className="text-xl font-bold sm:text-2xl"
                    >
                      {group.surahName}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                      QS. {group.englishName}
                    </p>
                  </div>
                )}

                {showTranslation ? (
                  <div className="space-y-3">
                    {group.ayahs.map((ayah) => {
                      const parsed = stripLeadingBasmalah(
                        ayah.text,
                        group.surahNumber,
                        ayah.numberInSurah,
                      );
                      return (
                        <div
                          key={ayah.number}
                          className={`border-b pb-3 last:border-b-0 ${
                            isCream ? 'border-[#e6d5b8]' : 'border-slate-800'
                          }`}
                        >
                          {parsed.showBasmalah && (
                            <p
                              dir="rtl"
                              style={{
                                fontFamily: "'Amiri', serif",
                                fontSize: `${fontSize}px`,
                              }}
                              className="mb-2 text-center leading-loose"
                            >
                              بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
                            </p>
                          )}
                          <p
                            dir="rtl"
                            style={{
                              fontFamily: "'Amiri', serif",
                              fontSize: `${fontSize}px`,
                            }}
                            className="text-right leading-[2.2]"
                          >
                            {parsed.body}{' '}
                            <span className="mx-1 inline-block text-[0.75em] font-bold text-emerald-600">
                              ﴿{toArabicDigits(ayah.numberInSurah)}﴾
                            </span>
                          </p>
                          {ayah.translation && (
                            <p
                              className={`mt-1.5 text-xs leading-relaxed sm:text-[13px] ${
                                isCream ? 'text-slate-700' : 'text-slate-300'
                              }`}
                            >
                              <span className="font-bold text-emerald-600">
                                {ayah.numberInSurah}.
                              </span>{' '}
                              {ayah.translation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div>
                    {group.ayahs[0]?.numberInSurah === 1 &&
                      group.surahNumber !== 1 &&
                      group.surahNumber !== 9 && (
                        <p
                          dir="rtl"
                          style={{
                            fontFamily: "'Amiri', serif",
                            fontSize: `${fontSize}px`,
                          }}
                          className="mb-2 text-center leading-loose"
                        >
                          بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
                        </p>
                      )}
                    <p
                      dir="rtl"
                      style={{
                        fontFamily: "'Amiri', serif",
                        fontSize: `${fontSize}px`,
                      }}
                      className="text-justify leading-[2.35]"
                    >
                      {group.ayahs.map((ayah) => {
                        const parsed = stripLeadingBasmalah(
                          ayah.text,
                          group.surahNumber,
                          ayah.numberInSurah,
                        );
                        return (
                          <span key={ayah.number}>
                            {parsed.body}{' '}
                            <span className="mx-0.5 text-[0.72em] font-bold text-emerald-600">
                              ﴿{toArabicDigits(ayah.numberInSurah)}﴾
                            </span>{' '}
                          </span>
                        );
                      })}
                    </p>
                  </div>
                )}
              </div>
            ))}
            <div
              className={`mt-4 border-t pt-2.5 text-center text-[11px] font-bold ${
                isCream
                  ? 'border-[#e6d5b8] text-[#6b5c42]'
                  : 'border-slate-800 text-slate-400'
              }`}
            >
              Halaman {viewPage} / 604 &bull; Juz {currentJuz}
              {bookmarkLabel ? ` • Bookmark: ${bookmarkLabel}` : ''}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}