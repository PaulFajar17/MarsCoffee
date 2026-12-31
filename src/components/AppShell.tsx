'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  CalendarDays,
  CalendarOff,
  Check,
  ChevronDown,
  ClipboardCheck,
  Home,
  LayoutTemplate,
  LogIn,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  UtensilsCrossed,
  Warehouse,
  X,
} from 'lucide-react';
import { roleLabelId, useMarsStore } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';
import { MarsFullLogo, MarsIconLogo } from '@/components/MarsLogo';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const ROUTE_ORDER: Record<string, number> = {
  '/': 0,
  '/jadwal': 1,
  '/stok': 2,
  '/gudang': 3,
  '/menu-rekap': 4,
  '/libur': 5,
  '/template': 6,
  '/staf': 7,
  '/impor-ekspor': 8,
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    currentUser,
    activeSpace,
    setActiveSpace,
    allAccounts,
    setCurrentUserId,
    theme,
    toggleTheme,
    leaveRequests,
  } = useMarsStore();
  const {
    canAccessModule,
    lowStockCountByDivision,
    pendingTransfersByDivision,
    itemsToBuyCountByDivision,
    unassignedWarehouseItems,
  } = useHubStore();

  const [bellOpen, setBellOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const bellRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const mobileHeaderRef = useRef<HTMLDivElement>(null);

  // Sliding active indicator for desktop sidebar
  const navLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [indicatorPos, setIndicatorPos] = useState({ y: 0, h: 42, visible: false });

  // Directional page transition (forward from right, backward from left)
  const prevPathRef = useRef<string>(pathname);
  const [pageAnimClass, setPageAnimClass] = useState<string>('animate-page-fade');

  useEffect(() => {
    const prev = prevPathRef.current;
    if (prev !== pathname) {
      const prevIdx = ROUTE_ORDER[prev] ?? 0;
      const nextIdx = ROUTE_ORDER[pathname] ?? 0;
      if (nextIdx > prevIdx) {
        setPageAnimClass('animate-page-forward');
      } else if (nextIdx < prevIdx) {
        setPageAnimClass('animate-page-backward');
      } else {
        setPageAnimClass('animate-page-fade');
      }
      prevPathRef.current = pathname;
    }
  }, [pathname]);

  // Close dropdowns on outside click / touch or Escape key
  useEffect(() => {
    function handleOutside(e: MouseEvent | TouchEvent) {
      const target = e.target as Node;
      if (bellRef.current && !bellRef.current.contains(target)) {
        setBellOpen(false);
      }
      if (avatarRef.current && !avatarRef.current.contains(target)) {
        setAvatarOpen(false);
      }
      if (mobileHeaderRef.current && !mobileHeaderRef.current.contains(target)) {
        setMobileMenuOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setBellOpen(false);
        setAvatarOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Measure active link position for sliding sidebar pill
  useLayoutEffect(() => {
    const activeEl = navLinkRefs.current[pathname];
    if (activeEl) {
      setIndicatorPos({
        y: activeEl.offsetTop,
        h: activeEl.offsetHeight,
        visible: true,
      });
    } else {
      setIndicatorPos((prev) => ({ ...prev, visible: false }));
    }
  }, [pathname, activeSpace]);

  if (pathname === '/login') {
    return <main className="min-h-screen">{children}</main>;
  }

  // Semua notifikasi & lencana dipisahkan khusus untuk ruang aktif
  const pendingLeavesCount = leaveRequests.filter(
    (l) => l.status === 'menunggu' && l.division === activeSpace,
  ).length;
  const canAccessStok =
    activeSpace === 'bar'
      ? canAccessModule('stok_bar')
      : canAccessModule('stok_kitchen');
  const canAccessGudang = canAccessModule('gudang_belanja');
  const canAccessJadwal = canAccessModule('jadwal');
  const canAccessMenuRekap =
    activeSpace === 'kitchen' && canAccessModule('menu_rekap');

  const stokBadgeCount = canAccessStok
    ? lowStockCountByDivision[activeSpace] +
      pendingTransfersByDivision[activeSpace].length
    : 0;
  const spaceToBuyCount = canAccessGudang
    ? itemsToBuyCountByDivision[activeSpace]
    : 0;
  const unassignedCount =
    currentUser.appRole === 'admin' ? unassignedWarehouseItems.length : 0;

  const totalNotifications =
    (canAccessJadwal ? pendingLeavesCount : 0) +
    stokBadgeCount +
    spaceToBuyCount +
    unassignedCount;

  const mainNavItems = [
    { href: '/', label: 'Beranda', icon: Home, visible: true },
    { href: '/jadwal', label: 'Jadwal', icon: CalendarDays, visible: canAccessJadwal },
    { href: '/stok', label: 'Stok', icon: ClipboardCheck, visible: canAccessStok },
    { href: '/gudang', label: 'Gudang', icon: Warehouse, visible: canAccessGudang },
    {
      href: '/menu-rekap',
      label: 'Menu & Rekap',
      icon: UtensilsCrossed,
      visible: canAccessMenuRekap,
    },
  ].filter((item) => item.visible);

  const settingsItems = [
    {
      href: '/libur',
      label: 'Libur & Cuti',
      icon: CalendarOff,
      visible: canAccessJadwal,
      badge: pendingLeavesCount,
    },
    {
      href: '/template',
      label: 'Template Shift',
      icon: LayoutTemplate,
      visible: canAccessJadwal,
      badge: 0,
    },
    {
      href: '/staf',
      label: currentUser.appRole === 'admin' ? 'Staf & Akses' : 'Staf & Kode',
      icon: Users,
      visible: canAccessJadwal || canAccessModule('kelola_akses'),
      badge: 0,
    },
  ].filter((item) => item.visible);

  const activePageTitle =
    mainNavItems.find((m) => m.href === pathname)?.label ??
    settingsItems.find((s) => s.href === pathname)?.label ??
    (pathname === '/impor-ekspor' ? 'Ekspor Excel' : 'Beranda');

  const isSettingsRoute = ['/libur', '/template', '/staf'].includes(pathname);
  const initials = getInitials(currentUser.fullName || currentUser.shortName);

  const activeNavClass =
    theme === 'dark'
      ? 'bg-[#E3C493] text-[#0C1116] shadow-sm'
      : 'bg-[#1B3B38] text-[#FFFDF8] shadow-sm';
  const activeTextClass =
    theme === 'dark' ? 'text-[#0C1116]' : 'text-[#FFFDF8]';
  const inactiveNavClass =
    theme === 'dark'
      ? 'text-[#F6F2E9] hover:bg-[#37524C]/70'
      : 'text-[#1B3B38] hover:bg-[#1B3B38]/10';

  return (
    <div className="min-h-screen flex flex-col md:flex-row overflow-x-hidden">
      {/* Desktop Liquid Glass Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:fixed md:inset-y-4 md:left-4 z-30 glass-nav p-4 justify-between">
        <div>
          <Link href="/" className="block px-2 py-2 mb-4">
            <MarsFullLogo className="h-8 w-auto" />
            <p className="text-xs font-semibold text-[var(--text-secondary)] mt-1.5">
              Ruang {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}
            </p>
          </Link>

          <nav aria-label="Menu utama" className="relative space-y-1.5">
            {/* Penanda aktif meluncur (transform + opacity) */}
            <div
              aria-hidden="true"
              style={{
                transform: `translate3d(0, ${indicatorPos.y}px, 0)`,
                height: `${indicatorPos.h}px`,
                opacity: indicatorPos.visible ? 1 : 0,
                transition:
                  'transform 250ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
              }}
              className={`absolute inset-x-0 top-0 rounded-2xl pointer-events-none ${activeNavClass}`}
            />

            {mainNavItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  ref={(el) => {
                    navLinkRefs.current[item.href] = el;
                  }}
                  href={item.href}
                  className={`relative z-10 flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-bold transition-colors ${
                    active ? activeTextClass : inactiveNavClass
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Pengaturan: Libur, Template, Staf & Kode */}
          {settingsItems.length > 0 && (
            <div className="mt-5 pt-4 border-t border-[var(--border-solid)]">
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between px-3.5 py-2 rounded-2xl text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                  isSettingsRoute
                    ? 'bg-[var(--accent-highlight)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--accent-highlight)]/60'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Settings className="w-3.5 h-3.5" /> Pengaturan
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    settingsOpen || isSettingsRoute ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {(settingsOpen || isSettingsRoute) && (
                <div className="mt-1.5 space-y-1 pl-2">
                  {settingsItems.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                          active ? activeNavClass : inactiveNavClass
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.badge > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                              active
                                ? theme === 'dark'
                                  ? 'bg-[#0C1116] text-[#E3C493]'
                                  : 'bg-[#FFFDF8] text-[#1B3B38]'
                                : 'bg-[var(--accent-sage)] text-[#FFFDF8]'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[var(--border-solid)] px-2">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)] truncate">
            {currentUser.fullName}
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] opacity-85">
            {roleLabelId(currentUser.appRole)} · {currentUser.position}
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 md:ml-72 flex flex-col min-w-0">
        {/* Top Utility Header (Desktop & Mobile) */}
        <header
          ref={mobileHeaderRef}
          className="sticky top-2.5 md:top-4 z-30 mx-3 sm:mx-6 mt-2.5 md:mt-4 relative"
        >
          <div className="glass-nav px-3 sm:px-4 py-2 flex items-center justify-between gap-2">
            {/* Left: Leaf Icon (Mobile) + Active Page Title */}
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/"
                className="md:hidden shrink-0 flex items-center"
                title="Beranda Mars Hub"
              >
                <MarsIconLogo className="h-7 w-auto drop-shadow-[0_1px_3px_rgba(246,242,233,0.45)]" />
              </Link>
              <div className="min-w-0">
                <p className="font-extrabold text-sm text-[var(--text-primary)] truncate leading-tight">
                  {activePageTitle}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)] truncate">
                  {activeSpace === 'bar' ? 'Ruang Bar' : 'Ruang Kitchen'} ·{' '}
                  {currentUser.shortName}
                </p>
              </div>
            </div>

            {/* Right Controls: Desktop Space Switcher + Bell + Avatar + Mobile Menu Button */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Desktop Space Switcher */}
              <div
                className="hidden md:inline-flex rounded-full p-0.5 solid-muted"
                role="group"
                aria-label="Pilih ruang Bar atau Kitchen"
              >
                <button
                  type="button"
                  onClick={() => setActiveSpace('bar')}
                  className={`px-3 py-1 rounded-full text-xs font-extrabold transition cursor-pointer ${
                    activeSpace === 'bar'
                      ? activeNavClass
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Bar
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSpace('kitchen')}
                  className={`px-3 py-1 rounded-full text-xs font-extrabold transition cursor-pointer ${
                    activeSpace === 'kitchen'
                      ? activeNavClass
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Kitchen
                </button>
              </div>

              {/* Notification Bell (scoped to activeSpace) */}
              <div ref={bellRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen((o) => !o);
                    setAvatarOpen(false);
                    setMobileMenuOpen(false);
                  }}
                  aria-label="Notifikasi"
                  className="relative w-9 h-9 rounded-full solid-surface flex items-center justify-center hover:opacity-90 transition cursor-pointer"
                >
                  <Bell className="w-4 h-4 text-[var(--text-primary)]" />
                  {totalNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#2F4948] text-[#FFFDF8] border border-[#E3C493] text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                      {totalNotifications}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-72 sm:w-80 solid-dropdown p-3.5 z-50 animate-dropdown">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-solid)]">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                        Notifikasi {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}
                      </span>
                      <span className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
                        {totalNotifications} item
                      </span>
                    </div>

                    {totalNotifications === 0 ? (
                      <p className="text-xs text-[var(--text-secondary)] py-3 text-center">
                        Ruang {activeSpace === 'bar' ? 'Bar' : 'Kitchen'} aman, tidak ada
                        notifikasi tertunda.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {canAccessStok && stokBadgeCount > 0 && (
                          <Link
                            href="/stok"
                            onClick={() => setBellOpen(false)}
                            className="block p-2.5 rounded-xl solid-muted hover:opacity-90 transition"
                          >
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              Stok &amp; Transfer {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              {stokBadgeCount} item menipis atau menunggu konfirmasi.
                            </p>
                          </Link>
                        )}
                        {canAccessGudang && spaceToBuyCount > 0 && (
                          <Link
                            href="/gudang"
                            onClick={() => setBellOpen(false)}
                            className="block p-2.5 rounded-xl solid-muted hover:opacity-90 transition"
                          >
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              Belanja Gudang ({activeSpace === 'bar' ? 'Bar' : 'Kitchen'})
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              {spaceToBuyCount} barang perlu dibeli.
                            </p>
                          </Link>
                        )}
                        {unassignedCount > 0 && (
                          <Link
                            href="/gudang"
                            onClick={() => setBellOpen(false)}
                            className="block p-2.5 rounded-xl solid-muted hover:opacity-90 transition"
                          >
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              Barang Gudang Tanpa Divisi
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              {unassignedCount} item perlu ditentukan divisinya oleh Admin.
                            </p>
                          </Link>
                        )}
                        {canAccessJadwal && pendingLeavesCount > 0 && (
                          <Link
                            href="/libur"
                            onClick={() => setBellOpen(false)}
                            className="block p-2.5 rounded-xl solid-muted hover:opacity-90 transition"
                          >
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              Pengajuan Libur {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              {pendingLeavesCount} pengajuan menunggu persetujuan.
                            </p>
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Combined Avatar Menu: Account Switcher + Theme + Settings */}
              <div ref={avatarRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setAvatarOpen((o) => !o);
                    setBellOpen(false);
                    setMobileMenuOpen(false);
                  }}
                  aria-label="Menu akun dan tema"
                  className="flex items-center gap-1.5 p-1 sm:pr-2 rounded-full solid-surface hover:opacity-90 transition cursor-pointer"
                >
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold text-[#FFFDF8] shrink-0"
                    style={{ backgroundColor: currentUser.badgeColor || '#2F4948' }}
                  >
                    {initials}
                  </span>
                  <span className="hidden sm:inline text-xs font-bold text-[var(--text-primary)] max-w-[90px] truncate">
                    {currentUser.shortName}
                  </span>
                  <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-[var(--text-secondary)]" />
                </button>

                {avatarOpen && (
                  <div className="absolute right-0 mt-2 w-72 solid-dropdown p-3 z-50 animate-dropdown">
                    <div className="flex items-center gap-2.5 pb-2.5 mb-2.5 border-b border-[var(--border-solid)]">
                      <span
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-extrabold text-[#FFFDF8] shrink-0"
                        style={{ backgroundColor: currentUser.badgeColor || '#2F4948' }}
                      >
                        {initials}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                          {currentUser.fullName}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {roleLabelId(currentUser.appRole)} · {currentUser.position}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="w-full min-h-[44px] flex items-center justify-between px-3 py-2 rounded-xl solid-muted text-xs font-bold mb-2.5 cursor-pointer hover:opacity-90 transition"
                    >
                      <span className="flex items-center gap-2">
                        {theme === 'light' ? (
                          <Moon className="w-3.5 h-3.5 text-[#1B3B38]" />
                        ) : (
                          <Sun className="w-3.5 h-3.5 text-[#E3C493]" />
                        )}
                        <span>{theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}</span>
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {theme === 'light' ? 'Terang' : 'Gelap'}
                      </span>
                    </button>

                    <div className="mb-2.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-secondary)] px-1 mb-1">
                        Pindah Akun
                      </p>
                      <div className="max-h-44 overflow-y-auto space-y-1">
                        {allAccounts
                          .filter((s) => s.isActive)
                          .map((acc) => {
                            const selected = acc.id === currentUser.id;
                            return (
                              <button
                                key={acc.id}
                                type="button"
                                onClick={() => {
                                  setCurrentUserId(acc.id);
                                  setAvatarOpen(false);
                                }}
                                className={`w-full min-h-[40px] flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-xs transition cursor-pointer ${
                                  selected
                                    ? activeNavClass
                                    : 'hover:bg-[var(--bg-solid-muted)] text-[var(--text-primary)]'
                                }`}
                              >
                                <span className="truncate font-semibold">
                                  {acc.shortName}{' '}
                                  <span className="opacity-75 font-normal">({acc.position})</span>
                                </span>
                                {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    <Link
                      href="/login"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center justify-center gap-1.5 w-full min-h-[44px] py-2 rounded-xl solid-muted text-xs font-bold text-[var(--text-primary)] hover:opacity-90 transition"
                    >
                      <LogIn className="w-3.5 h-3.5" /> Halaman Login
                    </Link>
                  </div>
                )}
              </div>

              {/* Mobile Menu Button (opens downward solid dropdown) */}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen((o) => !o);
                  setBellOpen(false);
                  setAvatarOpen(false);
                }}
                aria-label="Buka menu navigasi"
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-nav-dropdown"
                className="md:hidden w-10 h-10 rounded-full solid-surface flex items-center justify-center hover:opacity-90 transition cursor-pointer"
              >
                {mobileMenuOpen ? (
                  <X className="w-4 h-4 text-[var(--text-primary)]" />
                ) : (
                  <Menu className="w-4 h-4 text-[var(--text-primary)]" />
                )}
              </button>
            </div>
          </div>

          {/* Mobile Solid Dropdown Menu */}
          {mobileMenuOpen && (
            <div
              id="mobile-nav-dropdown"
              role="menu"
              aria-label="Menu navigasi HP"
              className="md:hidden absolute left-0 right-0 top-full mt-2 solid-dropdown p-3 z-50 animate-dropdown space-y-3"
            >
              {/* Pindah Ruang Bar / Kitchen */}
              <div className="solid-muted rounded-2xl p-1 flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSpace('bar');
                    setMobileMenuOpen(false);
                  }}
                  className={`flex-1 min-h-[44px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    activeSpace === 'bar'
                      ? activeNavClass
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Ruang Bar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSpace('kitchen');
                    setMobileMenuOpen(false);
                  }}
                  className={`flex-1 min-h-[44px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    activeSpace === 'kitchen'
                      ? activeNavClass
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Ruang Kitchen
                </button>
              </div>

              {/* Menu Utama sesuai ruang (item >= 44px) */}
              <div className="space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-secondary)] px-2">
                  Menu {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}
                </p>
                {mainNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-bold transition ${
                        active ? activeNavClass : inactiveNavClass
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {active && (
                        <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-90">
                          Aktif
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>

              {/* Pengaturan (item >= 44px) */}
              {settingsItems.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-solid)] space-y-1">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-secondary)] px-2">
                    Pengaturan
                  </p>
                  {settingsItems.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        role="menuitem"
                        onClick={() => setMobileMenuOpen(false)}
                        className={`min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition ${
                          active ? activeNavClass : inactiveNavClass
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.badge > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[var(--accent-sage)] text-[#FFFDF8] tabular-nums">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </header>

        {/* Main Content with smooth directional page transition */}
        <main className="flex-1 px-3 sm:px-6 pt-4 pb-8 md:py-5 max-w-7xl w-full mx-auto">
          <div key={pathname} className={pageAnimClass}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
