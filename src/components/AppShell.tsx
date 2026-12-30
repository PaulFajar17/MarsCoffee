'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarDays,
  CalendarOff,
  ClipboardCheck,
  Coffee,
  FileSpreadsheet,
  Home,
  LayoutTemplate,
  LogIn,
  Moon,
  Sun,
  Users,
  Warehouse,
} from 'lucide-react';
import { roleLabelId, useMarsStore } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { currentUser, allAccounts, setCurrentUserId, theme, toggleTheme, leaveRequests } =
    useMarsStore();
  const {
    canAccessModule,
    lowStockCountByDivision,
    pendingTransfersByDivision,
    itemsToBuyCount,
  } = useHubStore();

  if (pathname === '/login') {
    return <main className="min-h-screen">{children}</main>;
  }

  const pendingLeavesCount = leaveRequests.filter((l) => l.status === 'menunggu').length;
  const canAccessStok = canAccessModule('stok_bar') || canAccessModule('stok_kitchen');
  const canAccessGudang = canAccessModule('gudang_belanja');

  const stokBadgeCount =
    (canAccessModule('stok_bar')
      ? lowStockCountByDivision.bar + pendingTransfersByDivision.bar.length
      : 0) +
    (canAccessModule('stok_kitchen')
      ? lowStockCountByDivision.kitchen + pendingTransfersByDivision.kitchen.length
      : 0);

  const navItems = [
    { href: '/', label: 'Beranda', icon: Home, visible: true, badge: 0 },
    {
      href: '/jadwal',
      label: 'Jadwal',
      icon: CalendarDays,
      visible: canAccessModule('jadwal'),
      badge: 0,
    },
    {
      href: '/stok',
      label: 'Stok Opname',
      icon: ClipboardCheck,
      visible: canAccessStok,
      badge: stokBadgeCount,
    },
    {
      href: '/gudang',
      label: 'Gudang & Belanja',
      icon: Warehouse,
      visible: canAccessGudang,
      badge: itemsToBuyCount,
    },
    {
      href: '/libur',
      label: 'Libur',
      icon: CalendarOff,
      visible: canAccessModule('jadwal'),
      badge: pendingLeavesCount,
    },
    {
      href: '/template',
      label: 'Template',
      icon: LayoutTemplate,
      visible: canAccessModule('jadwal'),
      badge: 0,
    },
    {
      href: '/staf',
      label: currentUser.appRole === 'admin' ? 'Staf & Akses' : 'Staf & Kode',
      icon: Users,
      visible: canAccessModule('jadwal') || canAccessModule('kelola_akses'),
      badge: 0,
    },
    {
      href: '/impor-ekspor',
      label: 'Excel',
      icon: FileSpreadsheet,
      visible: true,
      badge: 0,
    },
  ].filter((item) => item.visible);

  // Mobile bar menampilkan hingga 5 menu utama terpenting (selalu ada Beranda & Excel)
  const mobileItems = [
    navItems.find((i) => i.href === '/'),
    navItems.find((i) => i.href === '/jadwal'),
    navItems.find((i) => i.href === '/stok'),
    navItems.find((i) => i.href === '/gudang') ?? navItems.find((i) => i.href === '/libur'),
    navItems.find((i) => i.href === '/impor-ekspor'),
  ].filter((x): x is (typeof navItems)[number] => Boolean(x));

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Liquid Glass Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:fixed md:inset-y-4 md:left-4 z-30 glass-nav rounded-3xl p-4 justify-between">
        <div>
          <Link href="/" className="flex items-center gap-3 px-2 py-2 mb-5 group">
            <div className="w-10 h-10 rounded-2xl bg-[#B4492D] text-[#F3E9E4] flex items-center justify-center shadow-md group-hover:scale-105 transition">
              <Coffee className="w-5 h-5" />
            </div>
            <div>
              <p className="font-extrabold text-base tracking-tight leading-none">Mars Hub</p>
              <p className="text-xs opacity-70 mt-1">Shift, Stok & Gudang</p>
            </div>
          </Link>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all ${
                    active
                      ? 'bg-[#B4492D] text-[#F3E9E4] shadow-sm'
                      : 'hover:bg-[#B4492D]/10 text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full tabular-nums ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-[#E89B6C]/35 text-[#2B1A1F] dark:text-[#F3E9E4]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-[var(--border-solid)]">
          <div className="solid-muted rounded-2xl p-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider opacity-70 mb-1">
              Akun Aktif ({roleLabelId(currentUser.appRole)})
            </label>
            <select
              value={currentUser.id}
              onChange={(e) => setCurrentUserId(e.target.value)}
              className="w-full bg-transparent text-sm font-bold outline-none cursor-pointer"
            >
              {allAccounts
                .filter((s) => s.isActive)
                .map((s) => (
                  <option key={s.id} value={s.id} className="text-[#2B1A1F]">
                    {s.shortName} — {s.position}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl solid-surface text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
            </button>
            <Link
              href="/login"
              className="p-2 rounded-xl solid-surface hover:opacity-90"
              title="Halaman Login"
            >
              <LogIn className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar (Liquid Glass) */}
      <header className="md:hidden sticky top-2 mx-3 mt-2 z-30 glass-nav rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="w-8 h-8 rounded-xl bg-[#B4492D] text-[#F3E9E4] flex items-center justify-center"
            title="Beranda Mars Hub"
          >
            <Coffee className="w-4 h-4" />
          </Link>
          <div>
            <p className="font-extrabold text-sm leading-none">Mars Hub</p>
            <p className="text-[11px] opacity-75 mt-0.5">
              {currentUser.shortName} · {roleLabelId(currentUser.appRole)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {pathname !== '/' && (
            <Link
              href="/"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#B4492D]/15 text-[#B4492D] text-[11px] font-bold"
            >
              <Home className="w-3.5 h-3.5" /> Beranda
            </Link>
          )}
          <select
            aria-label="Ganti akun aktif"
            value={currentUser.id}
            onChange={(e) => setCurrentUserId(e.target.value)}
            className="text-xs font-semibold solid-surface rounded-xl px-2 py-1.5 max-w-[110px]"
          >
            {allAccounts
              .filter((s) => s.isActive)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortName} ({s.position})
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Ganti tema"
            className="p-2 rounded-xl solid-surface"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:ml-72 px-3 sm:px-6 pt-4 pb-24 md:py-6 max-w-7xl w-full mx-auto">
        {pathname !== '/' && (
          <div className="hidden md:flex items-center justify-between mb-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl solid-surface text-xs font-bold hover:border-[#B4492D] transition"
            >
              <Home className="w-3.5 h-3.5 text-[#B4492D]" /> Beranda Portal
            </Link>
            <span className="text-xs opacity-65">
              Masuk sebagai <strong>{currentUser.fullName}</strong> ({roleLabelId(currentUser.appRole)})
            </span>
          </div>
        )}
        {children}
      </main>

      {/* Mobile Liquid Glass Bottom Navigation */}
      <nav className="md:hidden fixed bottom-2.5 inset-x-3 z-30 glass-nav rounded-2xl px-1.5 py-1.5 flex items-center justify-around">
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold relative ${
                active ? 'bg-[#B4492D] text-[#F3E9E4]' : 'text-[var(--text-primary)] opacity-80'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[64px]">
                {item.label === 'Gudang & Belanja'
                  ? 'Gudang'
                  : item.label === 'Stok Opname'
                    ? 'Stok'
                    : item.label}
              </span>
              {item.badge > 0 && (
                <span className="absolute -top-0.5 right-1 w-2 h-2 rounded-full bg-[#E89B6C]" />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
