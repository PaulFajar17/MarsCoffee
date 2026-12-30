'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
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

export default function MarsHubPortalPage() {
  const {
    currentUser,
    staffList,
    schedules,
    shiftCodes,
    leaveRequests,
    canEditDivision,
  } = useMarsStore();
  const {
    canAccessModule,
    lowStockCountByDivision,
    pendingTransfersByDivision,
    pendingCorrectionsCount,
    itemsToBuyCount,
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
    setNowParts(getJakartaNowParts());
    const timer = setInterval(() => {
      setNowParts(getJakartaNowParts());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const currentMonday = getMondayOfWeek(nowParts.dateStr);
  const nowMinutes = nowParts.hours * 60 + nowParts.minutes;

  const getVisibleSchedule = (div: Division) => {
    const sch = schedules.find((s) => s.division === div && s.weekStart === currentMonday);
    if (!sch) return null;
    if (sch.status === 'draft' && !canEditDivision(div)) return null;
    return sch;
  };

  const getOnDutyNames = (div: Division) => {
    const sch = getVisibleSchedule(div);
    if (!sch) return [];
    return staffList
      .filter((s) => s.division === div && s.isActive)
      .filter((s) => {
        const a = sch.assignments[assignmentKey(s.id, nowParts.dateStr)];
        const def = a ? shiftCodes[a.shiftCode] : undefined;
        return isStaffWorkingAtMinute(def, nowMinutes);
      });
  };

  const barOnDuty = getOnDutyNames('bar');
  const kitchenOnDuty = getOnDutyNames('kitchen');
  const activeSch = getVisibleSchedule(activeDiv);

  const mySchedule = getVisibleSchedule(currentUser.division);
  const myTodayAssign = mySchedule?.assignments[assignmentKey(currentUser.id, nowParts.dateStr)];
  const myTodayDef = myTodayAssign ? shiftCodes[myTodayAssign.shiftCode] : undefined;

  const pendingLeaves = leaveRequests.filter(
    (l) => l.status === 'menunggu' && (canEditDivision(l.division) || l.staffId === currentUser.id),
  ).length;

  const showJadwal = canAccessModule('jadwal');
  const showStokBar = canAccessModule('stok_bar');
  const showStokKitchen = canAccessModule('stok_kitchen');
  const showStok = showStokBar || showStokKitchen;
  const showGudang = canAccessModule('gudang_belanja');

  const visibleLowStockCount =
    (showStokBar ? lowStockCountByDivision.bar : 0) +
    (showStokKitchen ? lowStockCountByDivision.kitchen : 0);
  const visibleIncomingTransfers =
    (showStokBar ? pendingTransfersByDivision.bar.length : 0) +
    (showStokKitchen ? pendingTransfersByDivision.kitchen.length : 0);
  const visiblePendingCorrections =
    (showStokBar ? pendingCorrectionsCount.bar : 0) +
    (showStokKitchen ? pendingCorrectionsCount.kitchen : 0);

  const warehouseLowCount = warehouseSummary.filter((w) => w.isLowStock).length;
  const orderedCount = shoppingList.filter((s) => s.status === 'dipesan').length;
  const needBuyCount = shoppingList.filter((s) => s.status === 'perlu_dibeli').length;

  return (
    <div className="space-y-6">
      {/* Header Sambutan Portal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B4492D]">
            Mars Hub · {formatDayFullId(nowParts.dateStr)}, {formatDateFullId(nowParts.dateStr)} ·{' '}
            {nowParts.timeStr} WIB
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
            Halo, {currentUser.shortName}
          </h1>
          <p className="text-sm opacity-75">
            {currentUser.position} · Peran{' '}
            <strong className="text-[#B4492D]">{roleLabelId(currentUser.appRole)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentUser.appRole === 'admin' && (
            <Link
              href="/staf?tab=akses"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl solid-surface text-xs font-bold hover:border-[#B4492D] transition"
            >
              <ShieldCheck className="w-4 h-4 text-[#B4492D]" /> Atur Hak Akses
            </Link>
          )}
          <Link
            href="/libur"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl solid-surface text-xs font-bold hover:border-[#B4492D] transition"
          >
            <CalendarOff className="w-4 h-4 text-[#7BA7A0]" />
            Libur {pendingLeaves > 0 ? `(${pendingLeaves})` : ''}
          </Link>
        </div>
      </div>

      {/* 3 Kartu Besar Liquid Glass Portal Mars Hub (disusun ke bawah di HP) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {showJadwal && (
          <div className="glass-hero rounded-3xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#B4492D]/15 text-[#B4492D] text-xs font-bold">
                  <CalendarDays className="w-3.5 h-3.5" /> Jadwal Shift
                </span>
                <span className="text-[11px] font-semibold opacity-70 tabular-nums">
                  {nowParts.timeStr} WIB
                </span>
              </div>

              <div>
                <h2 className="text-xl font-extrabold tracking-tight">Siapa di Mars Sekarang</h2>
                <p className="text-xs opacity-75 mt-1">
                  Bar:{' '}
                  <strong>
                    {barOnDuty.length > 0
                      ? barOnDuty.map((s) => s.shortName).join(', ')
                      : 'Tidak ada / draf'}
                  </strong>
                </p>
                <p className="text-xs opacity-75 mt-0.5">
                  Kitchen:{' '}
                  <strong>
                    {kitchenOnDuty.length > 0
                      ? kitchenOnDuty.map((s) => s.shortName).join(', ')
                      : 'Tidak ada / draf'}
                  </strong>
                </p>
              </div>

              {currentUser.appRole !== 'admin' && (
                <div className="solid-surface rounded-2xl p-3 text-xs flex items-center justify-between">
                  <div>
                    <p className="opacity-65 font-semibold">Shift kamu hari ini</p>
                    <p className="font-extrabold text-sm text-[#B4492D] mt-0.5">
                      {myTodayDef
                        ? `${myTodayDef.code} · ${
                            myTodayDef.isOff
                              ? 'Libur'
                              : myTodayDef.sessions.map((s) => `${s.start}-${s.end}`).join(' & ')
                          }`
                        : 'Belum terbit'}
                    </p>
                  </div>
                  <Clock className="w-4 h-4 text-[#7BA7A0]" />
                </div>
              )}
            </div>

            <Link
              href="/jadwal"
              className="w-full inline-flex items-center justify-between px-4 py-3 rounded-2xl bg-[#B4492D] text-[#F3E9E4] text-sm font-bold hover:opacity-95 transition"
            >
              <span>Buka Jadwal Shift</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {showStok && (
          <div className="glass-hero rounded-3xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#7BA7A0]/20 text-[#2B1A1F] dark:text-[#F3E9E4] text-xs font-bold">
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#7BA7A0]" /> Stok Opname
                </span>
                <span className="text-[11px] font-semibold opacity-70">
                  {showStokBar && showStokKitchen
                    ? 'Bar & Kitchen'
                    : showStokBar
                      ? 'Divisi Bar'
                      : 'Divisi Kitchen'}
                </span>
              </div>

              <div>
                <h2 className="text-xl font-extrabold tracking-tight">
                  {visibleLowStockCount > 0
                    ? `${visibleLowStockCount} barang stok menipis`
                    : 'Stok dalam batas aman'}
                </h2>
                <p className="text-xs opacity-75 mt-1">
                  Periode aktif:{' '}
                  <strong>
                    {showStokBar
                      ? getOpenPeriod('bar').name
                      : getOpenPeriod('kitchen').name}
                  </strong>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="solid-surface rounded-2xl p-3">
                  <p className="text-[11px] opacity-65 font-semibold flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 text-[#B4492D]" /> Di Bawah Min
                  </p>
                  <p className="text-lg font-extrabold tabular-nums mt-0.5 text-[#B4492D]">
                    {visibleLowStockCount}
                  </p>
                </div>
                <div className="solid-surface rounded-2xl p-3">
                  <p className="text-[11px] opacity-65 font-semibold flex items-center gap-1">
                    <PackageCheck className="w-3 h-3 text-[#7BA7A0]" /> Masuk Gudang
                  </p>
                  <p className="text-lg font-extrabold tabular-nums mt-0.5">
                    {visibleIncomingTransfers}
                  </p>
                </div>
              </div>

              {visiblePendingCorrections > 0 && canAccessModule('koreksi_approval') && (
                <p className="text-[11px] font-bold text-[#B4492D]">
                  • {visiblePendingCorrections} koreksi stok menunggu persetujuan
                </p>
              )}
            </div>

            <Link
              href="/stok"
              className="w-full inline-flex items-center justify-between px-4 py-3 rounded-2xl bg-[#2B1A1F] text-[#F3E9E4] dark:bg-[#E89B6C] dark:text-[#2B1A1F] text-sm font-bold hover:opacity-95 transition"
            >
              <span>Buka Stok & Opname Cepat</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {showGudang && (
          <div className="glass-hero rounded-3xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E89B6C]/25 text-[#2B1A1F] dark:text-[#F3E9E4] text-xs font-bold">
                  <Warehouse className="w-3.5 h-3.5 text-[#B4492D]" /> Gudang & Belanja
                </span>
                <span className="text-[11px] font-semibold opacity-70">Purchase Store</span>
              </div>

              <div>
                <h2 className="text-xl font-extrabold tracking-tight">
                  {itemsToBuyCount > 0
                    ? `${itemsToBuyCount} barang perlu dibeli / dipesan`
                    : 'Semua kebutuhan terpenuhi'}
                </h2>
                <p className="text-xs opacity-75 mt-1">
                  Gudang menipis: <strong>{warehouseLowCount} item</strong> · Ekspor Excel siap pakai.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="solid-surface rounded-2xl p-3">
                  <p className="text-[11px] opacity-65 font-semibold flex items-center gap-1">
                    <ShoppingBag className="w-3 h-3 text-[#B4492D]" /> Perlu Dibeli
                  </p>
                  <p className="text-lg font-extrabold tabular-nums mt-0.5 text-[#B4492D]">
                    {needBuyCount}
                  </p>
                </div>
                <div className="solid-surface rounded-2xl p-3">
                  <p className="text-[11px] opacity-65 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-[#7BA7A0]" /> Dipesan
                  </p>
                  <p className="text-lg font-extrabold tabular-nums mt-0.5">{orderedCount}</p>
                </div>
              </div>
            </div>

            <Link
              href="/gudang"
              className="w-full inline-flex items-center justify-between px-4 py-3 rounded-2xl bg-[#7BA7A0] text-[#F3E9E4] text-sm font-bold hover:opacity-95 transition"
            >
              <span>Buka Gudang & Belanja</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </section>

      {/* Elemen Khas: Orbit Hari Ini */}
      {showJadwal && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold">Garis Waktu Orbit Hari Ini</h2>
              <p className="text-xs opacity-70">
                Pantau jam kerja aktif & pergantian shift secara langsung.
              </p>
            </div>
            <div className="solid-surface rounded-2xl p-1 flex items-center gap-1">
              {(['bar', 'kitchen'] as Division[]).map((div) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => setActiveDiv(div)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeDiv === div
                      ? 'bg-[#B4492D] text-[#F3E9E4]'
                      : 'hover:bg-[#B4492D]/10 opacity-80'
                  }`}
                >
                  {div === 'bar' ? 'Bar' : 'Kitchen'}
                </button>
              ))}
            </div>
          </div>

          <OrbitTimeline
            division={activeDiv}
            dateStr={nowParts.dateStr}
            nowMinutes={nowMinutes}
            staffList={staffList}
            assignments={activeSch?.assignments ?? {}}
            shiftCodes={shiftCodes}
          />
        </section>
      )}
    </div>
  );
}
