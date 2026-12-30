'use client';

import { Division, ShiftAssignment, ShiftCodeDef, StaffMember } from '@/types/shift';
import { assignmentKey, isStaffWorkingAtMinute } from '@/lib/shift-helpers';
import { parseTimeToMinutes } from '@/lib/timezone';

const START_HOUR = 6;
const END_HOUR = 24;
const TOTAL_SPAN_MIN = (END_HOUR - START_HOUR) * 60;

function toPct(hhmm: string): number {
  let min = parseTimeToMinutes(hhmm);
  if (min < START_HOUR * 60) min += 24 * 60;
  const clamped = Math.max(START_HOUR * 60, Math.min(END_HOUR * 60, min));
  return ((clamped - START_HOUR * 60) / TOTAL_SPAN_MIN) * 100;
}

export function OrbitTimeline({
  division,
  dateStr,
  nowMinutes,
  staffList,
  assignments,
  shiftCodes,
}: {
  division: Division;
  dateStr: string;
  nowMinutes: number;
  staffList: StaffMember[];
  assignments: Record<string, ShiftAssignment>;
  shiftCodes: Record<string, ShiftCodeDef>;
}) {
  const activeStaff = staffList
    .filter((s) => s.division === division && s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const nowPct = Math.max(
    0,
    Math.min(100, ((nowMinutes - START_HOUR * 60) / TOTAL_SPAN_MIN) * 100),
  );
  const hoursTicks = [6, 9, 12, 15, 18, 21, 24];

  // Titik pergantian shift unik hari ini
  const handoffs = new Set<string>();
  for (const s of activeStaff) {
    const a = assignments[assignmentKey(s.id, dateStr)];
    const def = a ? shiftCodes[a.shiftCode] : undefined;
    if (!def || def.isOff) continue;
    def.sessions.forEach((sess) => {
      handoffs.add(sess.start);
      handoffs.add(sess.end);
    });
  }

  return (
    <div className="solid-surface rounded-3xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-bold text-base">
            Orbit Hari Ini — {division === 'bar' ? 'Divisi Bar' : 'Divisi Kitchen'}
          </h3>
          <p className="text-xs opacity-70">
            Garis waktu 06.00–24.00 WIB · garis vertikal menandai jam sekarang & pergantian shift
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#B4492D]" /> Sedang Bertugas
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#7BA7A0]" /> Terjadwal
          </span>
        </div>
      </div>

      {/* Hour Axis */}
      <div className="relative pl-24 sm:pl-32 pr-2 mb-2">
        <div className="relative h-5 text-[11px] font-semibold opacity-65 tabular-nums">
          {hoursTicks.map((h) => {
            const left = ((h - START_HOUR) / (END_HOUR - START_HOUR)) * 100;
            return (
              <span
                key={h}
                style={{ left: `${left}%` }}
                className="absolute -translate-x-1/2"
              >
                {String(h).padStart(2, '0')}.00
              </span>
            );
          })}
        </div>
      </div>

      {/* Staff Tracks */}
      <div className="relative space-y-2.5">
        {activeStaff.map((staf) => {
          const assign = assignments[assignmentKey(staf.id, dateStr)];
          const def = assign ? shiftCodes[assign.shiftCode] : undefined;
          const onDuty = isStaffWorkingAtMinute(def, nowMinutes);

          return (
            <div key={staf.id} className="flex items-center gap-2">
              <div className="w-22 sm:w-30 shrink-0 flex items-center gap-2 pr-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: staf.badgeColor }}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{staf.shortName}</p>
                  <p className="text-[10px] opacity-65 truncate">
                    {def ? def.code : 'Belum diisi'}
                  </p>
                </div>
              </div>

              <div className="relative flex-1 h-8 rounded-xl solid-muted overflow-hidden">
                {/* Gridlines */}
                {hoursTicks.slice(1, -1).map((h) => {
                  const left = ((h - START_HOUR) / (END_HOUR - START_HOUR)) * 100;
                  return (
                    <div
                      key={h}
                      style={{ left: `${left}%` }}
                      className="absolute inset-y-0 w-px bg-[var(--border-solid)] opacity-60"
                    />
                  );
                })}

                {/* Shift session bars */}
                {def && !def.isOff ? (
                  def.sessions.map((sess, idx) => {
                    const left = toPct(sess.start);
                    const right = toPct(sess.end);
                    const width = Math.max(4, right - left);
                    return (
                      <div
                        key={idx}
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          backgroundColor: onDuty ? '#B4492D' : def.colorHex,
                        }}
                        title={`${staf.shortName}: ${def.code} (${sess.start}–${sess.end})`}
                        className="absolute top-1 bottom-1 rounded-lg px-2 flex items-center justify-between text-[10px] font-bold text-white shadow-xs overflow-hidden"
                      >
                        <span className="truncate">{def.code}</span>
                        <span className="hidden sm:inline opacity-90 tabular-nums ml-1">
                          {sess.start}–{sess.end}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="h-full flex items-center px-3 text-[11px] font-medium opacity-55">
                    {def?.isOff ? 'Libur (O)' : 'Belum dijadwalkan'}
                  </div>
                )}

                {/* Current time needle */}
                {nowMinutes >= START_HOUR * 60 && nowMinutes <= END_HOUR * 60 && (
                  <div
                    style={{ left: `${nowPct}%` }}
                    className="absolute inset-y-0 w-0.5 bg-[#B4492D] z-10"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Handoff chips */}
      <div className="mt-4 pt-3 border-t border-[var(--border-solid)] flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-semibold opacity-70 mr-1">Titik pergantian:</span>
        {Array.from(handoffs)
          .sort()
          .map((t) => (
            <span
              key={t}
              className="px-2 py-0.5 rounded-full solid-muted font-semibold tabular-nums"
            >
              {t}
            </span>
          ))}
        {handoffs.size === 0 && <span className="opacity-60">Belum ada shift aktif hari ini.</span>}
      </div>
    </div>
  );
}
