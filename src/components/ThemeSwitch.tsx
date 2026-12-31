'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useMarsStore } from '@/lib/mars-store';

export function ThemeSwitch({
  showLabel = true,
  className = '',
}: {
  showLabel?: boolean;
  className?: string;
}) {
  const { theme, toggleTheme } = useMarsStore();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
      onClick={toggleTheme}
      className={`inline-flex items-center justify-between gap-3 cursor-pointer select-none ${className}`}
    >
      {showLabel && (
        <span className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
          {isDark ? (
            <Moon className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
          ) : (
            <Sun className="w-3.5 h-3.5 text-[var(--text-primary)]" />
          )}
          <span>{isDark ? 'Mode Gelap' : 'Mode Terang'}</span>
        </span>
      )}

      {/* Saklar Pill Track + Sliding Thumb (animates transform & opacity only) */}
      <span
        className={`relative inline-flex items-center w-12 h-7 rounded-full p-0.5 border transition-colors ${
          isDark
            ? 'bg-[#132927] border-[rgba(227,196,147,0.45)]'
            : 'bg-[#E5DEC9] border-[rgba(27,59,56,0.22)]'
        }`}
      >
        <span
          style={{
            transform: isDark ? 'translate3d(20px, 0, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={`w-5.5 h-5.5 rounded-full flex items-center justify-center shadow-sm ${
            isDark
              ? 'bg-[#E3C493] text-[#0C1116]'
              : 'bg-[#1B3B38] text-[#FFFDF8]'
          }`}
        >
          {isDark ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
        </span>
      </span>
    </button>
  );
}
