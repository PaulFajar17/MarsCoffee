'use client';

import React from 'react';
import { useMarsStore } from '@/lib/mars-store';

export function MarsFullLogo({
  className = 'h-9 w-auto',
}: {
  className?: string;
}) {
  const { theme } = useMarsStore();
  const src = theme === 'dark' ? '/logo-mars-terang.png' : '/logo-mars-gelap.png';

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Mars Coffee"
      width={1855}
      height={494}
      className={`${className} object-contain shrink-0 block`}
    />
  );
}

export function MarsIconLogo({
  className = 'h-7 w-auto',
}: {
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo-mars-ikon.png"
      alt="Mars Coffee"
      width={431}
      height={370}
      className={`${className} object-contain shrink-0 block`}
    />
  );
}

// Kompatibilitas bila ada impor lama
export function MarsLogo({ size = 36 }: { size?: number }) {
  return <MarsIconLogo className={size <= 30 ? 'h-7 w-auto' : 'h-8 w-auto'} />;
}
