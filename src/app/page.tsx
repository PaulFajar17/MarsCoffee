'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardCheck,
  Clock,
  Coffee,
  ShieldCheck,
  UtensilsCrossed,
  Warehouse,
} from 'lucide-react';
import { Division } from '@/types/shift';
import { roleLabelId, useMarsStore } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';
import { assignmentKey, isStaffWorkingAtMinute } from '@/lib/shift-helpers';
import {
  formatDateFullId,
  formatDayFullId,
  getJakartaNowParts,
  getMondayOfWeek,
} from '@/lib/timezone';
import { OrbitTimeline } from '@/components/OrbitTimeline';
import { MarsFullLogo } from '@/components/MarsLogo';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function MarsHubPortalPage() {
  const {
    hydrated,
    currentUser,
    activeSpace,
    setActiveSpace,
    staffList,
    schedules,
    shiftCodes,
    leaveRequests,
    refreshSchedules,
  } = useMarsStore();
  const {
    canAccessModule,
    getDivisionSummary,
    lowStockCountByDivision,
    pendingTransfersByDivision,
    pendingCorrectionsCount,
    getWarehouseSummaryByDivision,
    getShoppingListByDivision,
    itemsToBuyCountByDivision,
    getOpenPeriod,
  } = useHubStore();

  const [nowParts, setNowParts] = useState(() => ({
    dateStr: '2026-12-31',
    timeStr: '08:00',
    hours: 8,
    minutes: 0,
    decimalHour: 8,
  }));

  const [lastRefreshedLabel, setLastRefreshedLabel] = useState<string>('');

  useEffect(() => {
    const syncId = setTimeout(() => {
      setNowParts(getJakartaNowParts());
    }, 0);
    const timer = setInterval(() => {
      setNowParts(getJakartaNowParts());
    }, 30_000);
    return () => {
      clearTimeout(syncId);
      clearInterval(timer);
    };
  }, []);

  const currentMonday = getMondayOfWeek(nowParts.dateStr);
  const nowMinutes = nowParts.hours * 60 + nowParts.minutes;

  const getVisibleSchedule = (div: Division) => {
    const sch = schedules.find((s) => s.division === div && s.weekStart === currentMonday);
    if (!sch) return null;

    // Utamakan jadwal final yang sudah diterbitkan (atau snapshot terbit terakhir jika sedang diedit sbg draf)
    const baseAssignments =
      sch.status === 'published'
        ? sch.assignments
        : sch.publishedAssignments ?? null;

    if (!baseAssignments) return null;

    // Gabungkan libur disetujui untuk tanggal hari ini agar tetap sinkron dengan jadwal final
    const mergedAssignments = { ...baseAssignments };
    for (const lv of leaveRequests) {
      if (lv.division !== div || lv.status !== 'disetujui') continue;
      if (lv.leaveDate !== nowParts.dateStr) continue;
      const key = assignmentKey(lv.staffId, lv.leaveDate);
      mergedAssignments[key] = {
        staffId: lv.staffId,
        workDate: lv.leaveDate,
        shiftCode: 'O',
        lockSource: 'approved_leave',
        notes: lv.reason,
      };
    }

    return {
      ...sch,
      status: 'published' as const,
      assignments: mergedAssignments,
    };
  };

  const handleRefreshOrbit = () => {
    refreshSchedules();
    const freshNow = getJakartaNowParts();
    setNowParts(freshNow);
    setLastRefreshedLabel(freshNow.timeStr.replace(':', '.'));
  };

  const getOnDutyStaff = (div: Division) => {
    const sch = getVisibleSchedule(div);
    if (!sch) return [];
    return staffList
      .filter((s) => s.division === div && s.isActive)
      .map((s) => {
        const a = sch.assignments[assignmentKey(s.id, nowParts.dateStr)];
        const def = a ? shiftCodes[a.shiftCode] : undefined;
        return { staff: s, def };
      })
      .filter((item) => isStaffWorkingAtMinute(item.def, nowMinutes));
  };

  const barOnDuty = getOnDutyStaff('bar');
  const kitchenOnDuty = getOnDutyStaff('kitchen');

  // Data ruang aktif (hanya 1 divisi)
  const spaceLabel = activeSpace === 'bar' ? 'Bar' : 'Kitchen';
  const activeOnDuty = activeSpace === 'bar' ? barOnDuty : kitchenOnDuty;
  const activeSch = getVisibleSchedule(activeSpace);

  const mySchedule = getVisibleSchedule(activeSpace);
  const myTodayAssign =
    currentUser.division === activeSpace
      ? mySchedule?.assignments[assignmentKey(currentUser.id, nowParts.dateStr)]
      : undefined;
  const myTodayDef = myTodayAssign ? shiftCodes[myTodayAssign.shiftCode] : undefined;

  const showJadwal = canAccessModule('jadwal');
  const showStok =
    activeSpace === 'bar' ? canAccessModule('stok_bar') : canAccessModule('stok_kitchen');
  const showGudang = canAccessModule('gudang_belanja');

  const activeStockSummary = showStok ? getDivisionSummary(activeSpace) : [];
  const totalStockItems = activeStockSummary.length;
  const activeLowStockCount = lowStockCountByDivision[activeSpace];
  const activeIncomingTransfers = pendingTransfersByDivision[activeSpace].length;
  const activePendingCorrections = pendingCorrectionsCount[activeSpace];

  const safeStockItems = Math.max(0, totalStockItems - activeLowStockCount);
  const safeStockPct =
    totalStockItems > 0 ? Math.round((safeStockItems / totalStockItems) * 100) : 100;

  // Ring gauge geometry (r = 34 -> circumference = 213.6)
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - safeStockPct / 100);

  // Gudang & Belanja terisolasi ke divisi aktif
  const activeWarehouseRows = getWarehouseSummaryByDivision(activeSpace);
  const activeShoppingList = getShoppingListByDivision(activeSpace);
  const totalWarehouseItems = activeWarehouseRows.length;
  const warehouseLowCount = activeWarehouseRows.filter((w) => w.isLowStock).length;
  const warehouseSafeCount = Math.max(0, totalWarehouseItems - warehouseLowCount);
  const orderedCount = activeShoppingList.filter((s) => s.status === 'dipesan').length;
  const needBuyCount = activeShoppingList.filter((s) => s.status === 'perlu_dibeli').length;

  const segTotal = Math.max(1, warehouseSafeCount + warehouseLowCount + orderedCount + needBuyCount);
  const segSafePct = (warehouseSafeCount / segTotal) * 100;
  const segLowPct = (warehouseLowCount / segTotal) * 100;
  const segOrderedPct = (orderedCount / segTotal) * 100;
  const segNeedBuyPct = (needBuyCount / segTotal) * 100;

  const operationalWindow =
    nowParts.hours >= 6 && nowParts.hours < 11
      ? 'Sesi Pagi'
      : nowParts.hours >= 11 && nowParts.hours < 17
        ? 'Sesi Siang'
        : nowParts.hours >= 17 && nowParts.hours < 23
          ? 'Sesi Sore'
          : 'Jam Tutup';

  return (
    <div className="space-y-5">
      {/* Header Sambutan + Kartu Tanggal & Jam Live */}
      <div className="glass-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <MarsFullLogo className="h-7 sm:h-8 w-auto mb-2.5" />
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Halo, {currentUser.shortName}
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold">
              Ruang {spaceLabel}
            </span>
            <span className="label-text font-semibold text-[var(--text-secondary)]">
              {currentUser.position} · {roleLabelId(currentUser.appRole)}
            </span>
            {currentUser.appRole === 'admin' && (
              <Link
                href="/staf?tab=akses"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full solid-surface text-xs font-bold text-[var(--text-primary)] hover:opacity-90 transition"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Hak Akses
              </Link>
            )}
          </div>
        </div>

        {/* Widget Tanggal & Jam Live (tidak monoton teks polos) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
          <div className="solid-surface rounded-2xl px-3.5 py-2.5 flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-[var(--accent-highlight)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-secondary)]">
                {formatDayFullId(nowParts.dateStr)}
              </p>
              <p className="text-sm font-extrabold text-[var(--text-primary)] truncate">
                {formatDateFullId(nowParts.dateStr)}
              </p>
            </div>
          </div>

          <div className="solid-surface rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[var(--accent-highlight)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </span>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--accent-sage)] animate-pulse" />
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-secondary)]">
                    {operationalWindow}
                  </span>
                </div>
                <p className="text-lg font-extrabold tabular-nums text-[var(--text-primary)] leading-tight">
                  {nowParts.timeStr}{' '}
                  <span className="text-xs font-bold text-[var(--text-secondary)]">WIB</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PORTAL AWAL: 2 Kartu Besar BAR & KITCHEN */}
      <section aria-label="Pilih Ruang Kerja">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              {
                id: 'bar' as Division,
                title: 'Ruang BAR',
                subtitle: 'Jadwal Barista, Stok Central & Use, Gudang Bar',
                icon: Coffee,
                onDutyCount: barOnDuty.length,
                lowStock: lowStockCountByDivision.bar,
                toBuy: itemsToBuyCountByDivision.bar,
              },
              {
                id: 'kitchen' as Division,
                title: 'Ruang KITCHEN',
                subtitle: 'Jadwal Kitchen, Stok Central/Prep/Use, Gudang, Menu & Rekap',
                icon: UtensilsCrossed,
                onDutyCount: kitchenOnDuty.length,
                lowStock: lowStockCountByDivision.kitchen,
                toBuy: itemsToBuyCountByDivision.kitchen,
              },
            ] as const
          ).map((space) => {
            const Icon = space.icon;
            const isActive = activeSpace === space.id;
            return (
              <button
                key={space.id}
                type="button"
                onClick={() => setActiveSpace(space.id)}
                className={`text-left glass-card p-5 transition cursor-pointer ${
                  isActive
                    ? 'ring-2 ring-[var(--accent-primary)]'
                    : 'opacity-85 hover:opacity-100'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'solid-muted text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="section-title text-[var(--text-primary)]">{space.title}</h2>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {space.subtitle}
                      </p>
                    </div>
                  </div>
                  {isActive && (
                    <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-[11px] font-extrabold">
                      <Check className="w-3 h-3" /> Aktif
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4">
                  <div className="solid-muted rounded-xl p-2.5">
                    <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Bertugas
                    </p>
                    <p className="text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                      {hydrated ? (
                        space.onDutyCount
                      ) : (
                        <span className="inline-block h-6 w-8 rounded-md skeleton-block align-middle" />
                      )}
                    </p>
                  </div>
                  <div className="solid-muted rounded-xl p-2.5">
                    <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Stok Menipis
                    </p>
                    <p className="text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                      {hydrated ? (
                        space.lowStock
                      ) : (
                        <span className="inline-block h-6 w-8 rounded-md skeleton-block align-middle" />
                      )}
                    </p>
                  </div>
                  <div className="solid-muted rounded-xl p-2.5">
                    <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Perlu Beli
                    </p>
                    <p className="text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                      {hydrated ? (
                        space.toBuy
                      ) : (
                        <span className="inline-block h-6 w-8 rounded-md skeleton-block align-middle" />
                      )}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3 Kartu Beranda (Hanya untuk Divisi Aktif, animasi halus saat pindah ruang) */}
      <div key={activeSpace} className="space-y-5 animate-page-fade">
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. Stok Menipis (Ring Gauge) */}
        {showStok && (
          <div className="glass-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="section-title text-[var(--text-primary)]">
                  Stok Menipis · {spaceLabel}
                </h2>
                <span className="w-8 h-8 rounded-xl solid-muted flex items-center justify-center">
                  <ClipboardCheck className="w-4 h-4 text-[var(--text-primary)]" />
                </span>
              </div>

              <div className="flex items-center gap-4">
                <div className="relative w-22 h-22 shrink-0 flex items-center justify-center">
                  <svg className="w-22 h-22 -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
                    <circle
                      cx="42"
                      cy="42"
                      r={ringRadius}
                      fill="none"
                      stroke="var(--border-solid)"
                      strokeWidth="8"
                    />
                    <circle
                      cx="42"
                      cy="42"
                      r={ringRadius}
                      fill="none"
                      stroke="var(--accent-sage)"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                      {safeStockPct}%
                    </span>
                    <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                      Aman
                    </span>
                  </div>
                </div>

                <div className="min-w-0">
                  <p className="kpi-value text-[var(--text-primary)]">{activeLowStockCount}</p>
                  <p className="label-text font-semibold text-[var(--text-secondary)]">
                    dari {totalStockItems} item {spaceLabel} menipis
                  </p>
                </div>
              </div>

              {(activeIncomingTransfers > 0 || activePendingCorrections > 0) && (
                <p className="label-text text-[var(--text-secondary)]">
                  {activeIncomingTransfers} transfer masuk · {activePendingCorrections} koreksi
                  menunggu ({getOpenPeriod(activeSpace).name})
                </p>
              )}
            </div>

            <Link
              href="/stok"
              className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-bold hover:opacity-95 transition"
            >
              <span>Buka Stok {spaceLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {/* 2. Gudang & Belanja (Progress Tersegmen, hanya divisi aktif) */}
        {showGudang && (
          <div className="glass-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="section-title text-[var(--text-primary)]">
                  Gudang &amp; Belanja · {spaceLabel}
                </h2>
                <span className="w-8 h-8 rounded-xl solid-muted flex items-center justify-center">
                  <Warehouse className="w-4 h-4 text-[var(--text-primary)]" />
                </span>
              </div>

              <div>
                <p className="kpi-value text-[var(--text-primary)]">{needBuyCount}</p>
                <p className="label-text font-semibold text-[var(--text-secondary)]">
                  item {spaceLabel} perlu dibeli · {warehouseLowCount} stok gudang menipis
                </p>
              </div>

              <div className="space-y-2">
                <div
                  className="h-3.5 w-full rounded-full overflow-hidden flex gap-0.5 solid-muted p-0.5"
                  aria-label="Progress status stok gudang dan belanja"
                >
                  {warehouseSafeCount > 0 && (
                    <div
                      style={{ width: `${segSafePct}%`, backgroundColor: 'var(--orbit-morning)' }}
                      className="h-full rounded-full"
                    />
                  )}
                  {warehouseLowCount > 0 && (
                    <div
                      style={{ width: `${segLowPct}%`, backgroundColor: 'var(--accent-sage)' }}
                      className="h-full rounded-full"
                    />
                  )}
                  {orderedCount > 0 && (
                    <div
                      style={{ width: `${segOrderedPct}%`, backgroundColor: '#928A63' }}
                      className="h-full rounded-full"
                    />
                  )}
                  {needBuyCount > 0 && (
                    <div
                      style={{ width: `${segNeedBuyPct}%`, backgroundColor: 'var(--accent-gold)' }}
                      className="h-full rounded-full"
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--orbit-morning)' }}
                    />
                    Aman ({warehouseSafeCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--accent-sage)' }}
                    />
                    Menipis ({warehouseLowCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: '#928A63' }}
                    />
                    Dipesan ({orderedCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--accent-gold)' }}
                    />
                    Perlu Beli ({needBuyCount})
                  </span>
                </div>
              </div>
            </div>

            <Link
              href="/gudang"
              className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-bold hover:opacity-95 transition"
            >
              <span>Buka Gudang {spaceLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {/* 3. Siapa di Mars Sekarang (Hanya Divisi Aktif) */}
        {showJadwal && (
          <div className="glass-card p-5 flex flex-col justify-between gap-4 md:col-span-2 lg:col-span-1">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="section-title text-[var(--text-primary)]">
                  Siapa di Mars · {spaceLabel}
                </h2>
                <span className="w-8 h-8 rounded-xl solid-muted flex items-center justify-center">
                  <CalendarDays className="w-4 h-4 text-[var(--text-primary)]" />
                </span>
              </div>

              <div>
                <p className="kpi-value text-[var(--text-primary)]">{activeOnDuty.length}</p>
                <p className="label-text font-semibold text-[var(--text-secondary)]">
                  staf {spaceLabel} bertugas pukul {nowParts.timeStr} WIB
                </p>
              </div>

              <div className="solid-muted rounded-2xl p-3">
                <p className="text-xs font-bold text-[var(--text-primary)] mb-2">
                  Tim {spaceLabel} Aktif ({activeOnDuty.length})
                </p>
                {activeOnDuty.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {activeOnDuty.map(({ staff, def }) => (
                      <span
                        key={staff.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full solid-surface text-xs font-semibold"
                      >
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold text-[#F4EFE5]"
                          style={{ backgroundColor: staff.badgeColor || '#2F4948' }}
                        >
                          {getInitials(staff.shortName)}
                        </span>
                        <span>{staff.shortName}</span>
                        {def && (
                          <span className="text-[10px] text-[var(--text-secondary)]">
                            {def.code}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Belum ada staf {spaceLabel} aktif / jadwal masih draf
                  </p>
                )}
              </div>

              {currentUser.appRole !== 'admin' && currentUser.division === activeSpace && (
                <div className="solid-surface rounded-2xl px-3 py-2 text-xs flex items-center justify-between">
                  <div>
                    <span className="text-[var(--text-secondary)] font-semibold">
                      Shift kamu:{' '}
                    </span>
                    <strong className="text-[var(--text-primary)]">
                      {myTodayDef
                        ? `${myTodayDef.code} (${
                            myTodayDef.isOff
                              ? 'Libur'
                              : myTodayDef.sessions.map((s) => `${s.start}–${s.end}`).join(' & ')
                          })`
                        : 'Belum terbit'}
                    </strong>
                  </div>
                  <Clock className="w-3.5 h-3.5 text-[var(--accent-sage)] shrink-0" />
                </div>
              )}
            </div>

            <Link
              href="/jadwal"
              className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-bold hover:opacity-95 transition"
            >
              <span>Buka Jadwal {spaceLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </section>

      {/* 4. Orbit Hari Ini (Hanya untuk Divisi Aktif) */}
      <section>
        {activeSch ? (
          <OrbitTimeline
            division={activeSpace}
            onRefresh={handleRefreshOrbit}
            lastRefreshedLabel={lastRefreshedLabel || undefined}
            dateStr={nowParts.dateStr}
            nowMinutes={nowMinutes}
            nowTimeStr={nowParts.timeStr.replace(':', '.')}
            staffList={staffList}
            assignments={activeSch.assignments}
            shiftCodes={shiftCodes}
          />
        ) : (
          <div className="glass-card p-6 text-center space-y-3">
            <p className="text-sm font-bold text-[var(--text-primary)]">
              Jadwal minggu ini untuk ruang {spaceLabel} belum diterbitkan.
            </p>
            <Link
              href="/jadwal"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold"
            >
              Buka Jadwal {spaceLabel} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
