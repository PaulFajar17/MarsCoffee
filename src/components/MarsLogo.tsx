import React from 'react';

export function MarsLogo({ size = 36 }: { size?: number }) {
  const safeSize = Math.max(28, size);
  return (
    <svg
      width={safeSize}
      height={safeSize}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="rounded-full aspect-square shrink-0 block"
      aria-label="Logo Mars Coffee"
    >
      <circle cx="20" cy="20" r="20" fill="#2F4948" />
      <circle cx="20" cy="20" r="18.25" stroke="#C1AB71" strokeWidth="1.5" />
      {/* Botanical coffee leaf & orbit mark */}
      <path
        d="M20 9.5C15.2 12.2 12.5 16.4 12.5 21.1C12.5 25.9 15.8 29.8 20 30.5C24.2 29.8 27.5 25.9 27.5 21.1C27.5 16.4 24.8 12.2 20 9.5Z"
        stroke="#E3C493"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M20 10.5C18.6 15.2 21.4 24.6 20 29.8"
        stroke="#C1AB71"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="26.5" cy="13.5" r="2" fill="#E3C493" />
    </svg>
  );
}
