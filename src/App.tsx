import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { DashboardPage } from './pages/DashboardPage';
import { AdminAuthGuard } from './components/admin/AdminAuthGuard';

const RoomLobbyPage = lazy(() =>
  import('./pages/RoomLobbyPage').then((m) => ({ default: m.RoomLobbyPage })),
);
const AdminLoginPage = lazy(() =>
  import('./pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })),
);
const AdminPanelPage = lazy(() =>
  import('./pages/AdminPanelPage').then((m) => ({ default: m.AdminPanelPage })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0b0f17] text-sm font-medium text-slate-300">
      Memuat halaman...
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/room/:code" element={<RoomLobbyPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route
            path="/admin"
            element={
              <AdminAuthGuard>
                <AdminPanelPage />
              </AdminAuthGuard>
            }
          />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
