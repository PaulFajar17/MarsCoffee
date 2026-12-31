'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  Clock,
  ShieldCheck,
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function MarsHubPortalPage() {
  const {
    currentUser,
    staffList,
    schedules,
    shiftCodes,
    canEditDivision,
  } = useMarsStore();
  const {
    canAccessModule,
    getDivisionSummary,
    lowStockCountByDivision,
    pendingTransfersByDivision,
    pendingCorrectionsCount,
    warehouseSummary,
    shoppingList,
    getOpenPeriod,
  } = useHubStore();

  const [nowParts, setNowParts] = useState(() => ({
    dateStr: '2026-12-31',
    timeStr: '08:00',
    hours: 8,
    minutes: 0,
    decimalHour: 8,
  }));
  const [activeDiv, setActiveDiv] = useState<Division>(currentUser.division);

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
    if (sch.status === 'draft' && !canEditDivision(div)) return null;
    return sch;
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
  const activeSch = getVisibleSchedule(activeDiv);

  const mySchedule = getVisibleSchedule(currentUser.division);
  const myTodayAssign = mySchedule?.assignments[assignmentKey(currentUser.id, nowParts.dateStr)];
  const myTodayDef = myTodayAssign ? shiftCodes[myTodayAssign.shiftCode] : undefined;

  const showJadwal = canAccessModule('jadwal');
  const showStokBar = canAccessModule('stok_bar');
  const showStokKitchen = canAccessModule('stok_kitchen');
  const showStok = showStokBar || showStokKitchen;
  const showGudang = canAccessModule('gudang_belanja');

  const barSummary = showStokBar ? getDivisionSummary('bar') : [];
  const kitchenSummary = showStokKitchen ? getDivisionSummary('kitchen') : [];
  const totalStockItems = barSummary.length + kitchenSummary.length;

  const visibleLowStockCount =
    (showStokBar ? lowStockCountByDivision.bar : 0) +
    (showStokKitchen ? lowStockCountByDivision.kitchen : 0);
  const visibleIncomingTransfers =
    (showStokBar ? pendingTransfersByDivision.bar.length : 0) +
    (showStokKitchen ? pendingTransfersByDivision.kitchen.length : 0);
  const visiblePendingCorrections =
    (showStokBar ? pendingCorrectionsCount.bar : 0) +
    (showStokKitchen ? pendingCorrectionsCount.kitchen : 0);

  const safeStockItems = Math.max(0, totalStockItems - visibleLowStockCount);
  const safeStockPct =
    totalStockItems > 0 ? Math.round((safeStockItems / totalStockItems) * 100) : 100;

  // Ring gauge geometry (r = 34 -> circumference = 213.6)
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - safeStockPct / 100);

  // Gudang & Belanja segmented progress
  const totalWarehouseItems = warehouseSummary.length;
  const warehouseLowCount = warehouseSummary.filter((w) => w.isLowStock).length;
  const warehouseSafeCount = Math.max(0, totalWarehouseItems - warehouseLowCount);
  const orderedCount = shoppingList.filter((s) => s.status === 'dipesan').length;
  const needBuyCount = shoppingList.filter((s) => s.status === 'perlu_dibeli').length;

  const segTotal = Math.max(1, warehouseSafeCount + warehouseLowCount + orderedCount + needBuyCount);
  const segSafePct = (warehouseSafeCount / segTotal) * 100;
  const segLowPct = (warehouseLowCount / segTotal) * 100;
  const segOrderedPct = (orderedCount / segTotal) * 100;
  const segNeedBuyPct = (needBuyCount / segTotal) * 100;

  return (
    <div className="space-y-5">
      {/* Header Sambutan */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-text font-semibold text-[var(--text-secondary)]">
            {formatDayFullId(nowParts.dateStr)}, {formatDateFullId(nowParts.dateStr)} ·{' '}
            <span className="tabular-nums font-bold text-[var(--text-primary)]">
              {nowParts.timeStr} WIB
            </span>
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)] mt-0.5">
            Halo, {currentUser.shortName}
          </h1>
          <p className="label-text text-[var(--text-secondary)] mt-0.5">
            {currentUser.position} ·{' '}
            <strong className="text-[var(--text-primary)]">
              {roleLabelId(currentUser.appRole)}
            </strong>
          </p>
        </div>

        {currentUser.appRole === 'admin' && (
          <Link
            href="/staf?tab=akses"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl solid-surface text-xs font-bold text-[var(--text-primary)] hover:opacity-90 transition"
          >
            <ShieldCheck className="w-4 h-4 text-[var(--accent-sage)]" /> Atur Hak Akses
          </Link>
        )}
      </div>

      {/* 3 Kartu Utama Beranda: Stok Menipis, Gudang & Belanja, Siapa di Mars Sekarang */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. Stok Menipis (Ring Gauge) */}
        {showStok && (
          <div className="glass-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="section-title text-[var(--text-primary)]">Stok Menipis</h2>
                <span className="w-8 h-8 rounded-xl solid-muted flex items-center justify-center">
                  <ClipboardCheck className="w-4 h-4 text-[var(--text-primary)]" />
                </span>
              </div>

              <div className="flex items-center gap-4">
                {/* Ring Gauge */}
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
                  <p className="kpi-value text-[var(--text-primary)]">{visibleLowStockCount}</p>
                  <p className="label-text font-semibold text-[var(--text-secondary)]">
                    dari {totalStockItems} item menipis
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {showStokBar && (
                  <div className="solid-muted rounded-xl p-2.5">
                    <p className="text-[var(--text-secondary)] font-semibold">Bar</p>
                    <p className="font-extrabold text-[var(--text-primary)] tabular-nums mt-0.5">
                      {lowStockCountByDivision.bar} menipis
                    </p>
                  </div>
                )}
                {showStokKitchen && (
                  <div className="solid-muted rounded-xl p-2.5">
                    <p className="text-[var(--text-secondary)] font-semibold">Kitchen</p>
                    <p className="font-extrabold text-[var(--text-primary)] tabular-nums mt-0.5">
                      {lowStockCountByDivision.kitchen} menipis
                    </p>
                  </div>
                )}
              </div>

              {(visibleIncomingTransfers > 0 || visiblePendingCorrections > 0) && (
                <p className="label-text text-[var(--text-secondary)]">
                  {visibleIncomingTransfers} transfer masuk · {visiblePendingCorrections} koreksi
                  menunggu ({getOpenPeriod(showStokBar ? 'bar' : 'kitchen').name})
                </p>
              )}
            </div>

            <Link
              href="/stok"
              className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-bold hover:opacity-95 transition"
            >
              <span>Buka Stok</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {/* 2. Gudang & Belanja (Progress Tersegmen) */}
        {showGudang && (
          <div className="glass-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="section-title text-[var(--text-primary)]">Gudang &amp; Belanja</h2>
                <span className="w-8 h-8 rounded-xl solid-muted flex items-center justify-center">
                  <Warehouse className="w-4 h-4 text-[var(--text-primary)]" />
                </span>
              </div>

              <div>
                <p className="kpi-value text-[var(--text-primary)]">{needBuyCount}</p>
                <p className="label-text font-semibold text-[var(--text-secondary)]">
                  item perlu dibeli · {warehouseLowCount} stok gudang menipis
                </p>
              </div>

              {/* Segmented Progress Bar */}
              <div className="space-y-2">
                <div
                  className="h-3.5 w-full rounded-full overflow-hidden flex gap-0.5 solid-muted p-0.5"
                  aria-label="Progress status stok gudang dan belanja"
                >
                  {warehouseSafeCount > 0 && (
                    <div
                      style={{ width: `${segSafePct}%`, backgroundColor: 'var(--orbit-morning)' }}
                      className="h-full rounded-full"
                      title={`Aman: ${warehouseSafeCount}`}
                    />
                  )}
                  {warehouseLowCount > 0 && (
                    <div
                      style={{ width: `${segLowPct}%`, backgroundColor: 'var(--accent-sage)' }}
                      className="h-full rounded-full"
                      title={`Menipis: ${warehouseLowCount}`}
                    />
                  )}
                  {orderedCount > 0 && (
                    <div
                      style={{ width: `${segOrderedPct}%`, backgroundColor: '#928A63' }}
                      className="h-full rounded-full"
                      title={`Dipesan: ${orderedCount}`}
                    />
                  )}
                  {needBuyCount > 0 && (
                    <div
                      style={{ width: `${segNeedBuyPct}%`, backgroundColor: 'var(--accent-gold)' }}
                      className="h-full rounded-full"
                      title={`Perlu dibeli: ${needBuyCount}`}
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
              <span>Buka Gudang</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {/* 3. Siapa di Mars Sekarang (Bar & Kitchen) */}
        {showJadwal && (
          <div className="glass-card p-5 flex flex-col justify-between gap-4 md:col-span-2 lg:col-span-1">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="section-title text-[var(--text-primary)]">
                  Siapa di Mars Sekarang
                </h2>
                <span className="w-8 h-8 rounded-xl solid-muted flex items-center justify-center">
                  <CalendarDays className="w-4 h-4 text-[var(--text-primary)]" />
                </span>
              </div>

              <div>
                <p className="kpi-value text-[var(--text-primary)]">
                  {barOnDuty.length + kitchenOnDuty.length}
                </p>
                <p className="label-text font-semibold text-[var(--text-secondary)]">
                  staf sedang bertugas pukul {nowParts.timeStr} WIB
                </p>
              </div>

              <div className="space-y-2.5">
                {/* Bar */}
                <div className="solid-muted rounded-2xl p-2.5">
                  <p className="text-xs font-bold text-[var(--text-primary)] mb-1.5">
                    Bar ({barOnDuty.length})
                  </p>
                  {barOnDuty.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {barOnDuty.map(({ staff, def }) => (
                        <span
                          key={staff.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full solid-surface text-xs font-semibold"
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
                      Belum ada staf aktif / jadwal draf
                    </p>
                  )}
                </div>

                {/* Kitchen */}
                <div className="solid-muted rounded-2xl p-2.5">
                  <p className="text-xs font-bold text-[var(--text-primary)] mb-1.5">
                    Kitchen ({kitchenOnDuty.length})
                  </p>
                  {kitchenOnDuty.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {kitchenOnDuty.map(({ staff, def }) => (
                        <span
                          key={staff.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full solid-surface text-xs font-semibold"
                        >
                          <span
                            className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold text-[#F4EFE5]"
                            style={{ backgroundColor: staff.badgeColor || '#606853' }}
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
                      Belum ada staf aktif / jadwal draf
                    </p>
                  )}
                </div>
              </div>

              {currentUser.appRole !== 'admin' && (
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
              <span>Buka Jadwal</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </section>

      {/* 4. Orbit Hari Ini */}
      <section>
        {activeSch ? (
          <OrbitTimeline
            division={activeDiv}
            onDivisionChange={setActiveDiv}
            dateStr={nowParts.dateStr}
            nowMinutes={nowMinutes}
            nowTimeStr={nowParts.timeStr.replace(':', '.')}
            staffList={staffList}
            assignments={activeSch.assignments}
            shiftCodes={shiftCodes}
          />
        ) : (
          <div className="glass-card p-6 text-center space-y-3">
            <div className="flex justify-center">
              <div className="inline-flex rounded-full p-1 solid-muted">
                <button
                  type="button"
                  onClick={() => setActiveDiv('bar')}
                  className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                    activeDiv === 'bar'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Bar
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDiv('kitchen')}
                  className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                    activeDiv === 'kitchen'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Kitchen
                </button>
              </div>
            </div>
            <p className="text-sm font-bold text-[var(--text-primary)]">
              Jadwal minggu ini untuk divisi {activeDiv === 'bar' ? 'Bar' : 'Kitchen'} belum
              diterbitkan.
            </p>
            <Link
              href="/jadwal"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold"
            >
              Buka Halaman Jadwal <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
