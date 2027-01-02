import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Menu, X, Download } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { InstallGuideModal } from '../pwa/InstallGuideModal';
import { InstallAppBanner } from '../pwa/InstallAppBanner';

interface NavbarProps {
  onJoinMainClick: () => void;
  mainButtonLabel: string;
}

const NAV_ITEMS = [
  { id: 'beranda', label: 'Beranda' },
  { id: 'cari-mabar', label: 'Cari Mabar' },
  { id: 'komunitas', label: 'Komunitas' },
  { id: 'jadwal', label: 'Jadwal' },
  { id: 'tentang', label: 'Tentang Kami' },
];

export function Navbar({ onJoinMainClick, mainButtonLabel }: NavbarProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [activeNav, setActiveNav] = useState('beranda');
  const [mobileOpen, setMobileOpen] = useState(false);

  const {
    isInstalled,
    isIos,
    canPrompt,
    showGuide,
    closeGuide,
    triggerInstall,
  } = usePwaInstall();

  const handleNavClick = (id: string) => {
    setActiveNav(id);
    setMobileOpen(false);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b0f17]/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            onClick={() => setActiveNav('beranda')}
            className="flex shrink-0 items-center gap-2.5"
          >
            {!logoFailed ? (
              <img
                src="/logo.png"
                alt="Logo SaHaBat Mabar"
                onError={() => setLogoFailed(true)}
                className="h-10 w-10 rounded-xl bg-slate-900 object-contain ring-1 ring-slate-700/80"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-sm font-black text-white shadow-lg shadow-orange-500/20">
                SM
              </div>
            )}
            <span className="text-lg font-extrabold tracking-tight text-white">
              SaHaBat <span className="text-orange-400">Mabar</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-4 lg:flex xl:gap-6">
            {NAV_ITEMS.map((item) => {
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`text-sm font-semibold transition ${
                    isActive
                      ? 'text-orange-400'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2 sm:flex">
            {!isInstalled && (
              <button
                type="button"
                onClick={triggerInstall}
                title="Install SaHaBat Mabar"
                aria-label="Install SaHaBat Mabar"
                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-500/40 bg-orange-500/10 px-3 py-2 text-xs font-bold text-orange-300 transition hover:bg-orange-500 hover:text-white"
              >
                <Download className="h-4 w-4" />
                <span className="hidden xl:inline">Install</span>
              </button>
            )}

            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400/60 hover:text-amber-300"
            >
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              <span>Admin</span>
            </Link>

            <button
              type="button"
              onClick={onJoinMainClick}
              className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-extrabold text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-400"
            >
              {mainButtonLabel}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Buka menu navigasi"
            className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-200 sm:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top))] overflow-y-auto overscroll-contain border-t border-slate-800 bg-[#0f1622] px-4 py-4 sm:hidden">
            <div className="flex flex-col gap-2">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`rounded-lg px-3 py-2 text-left text-sm font-semibold ${
                    activeNav === item.id
                      ? 'bg-orange-500/15 text-orange-400'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}

              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    triggerInstall();
                  }}
                  className="mt-1 flex items-center justify-center gap-2 rounded-xl border border-orange-500/40 bg-orange-500/15 py-2.5 text-xs font-extrabold text-orange-300"
                >
                  <Download className="h-4 w-4" />
                  <span>Install Aplikasi SaHaBat Mabar</span>
                </button>
              )}

              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-800 pt-3">
                <Link
                  to="/admin/login"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-slate-200"
                >
                  <ShieldCheck className="h-4 w-4 text-amber-400" />
                  <span>Admin</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onJoinMainClick();
                  }}
                  className="rounded-xl bg-orange-500 py-2.5 text-xs font-extrabold text-white"
                >
                  Gabung
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <InstallAppBanner
        visible={canPrompt && !isInstalled}
        onInstall={triggerInstall}
      />

      {showGuide && (
        <InstallGuideModal
          canPrompt={canPrompt}
          isIos={isIos}
          onClose={closeGuide}
          onPromptInstall={triggerInstall}
        />
      )}
    </>
  );
}