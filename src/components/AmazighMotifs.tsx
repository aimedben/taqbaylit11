import React from 'react';

export const YazEmblem: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M16 4V28M16 4C11 4 8 7.5 8 11.5M16 4C21 4 24 7.5 24 11.5M16 28C11 28 8 24.5 8 20.5M16 28C21 28 24 24.5 24 20.5M7 16H25"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const DjurdjuraRidgeSvg: React.FC<{ className?: string }> = ({
  className = 'w-full h-24',
}) => (
  <svg
    viewBox="0 0 1200 160"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    preserveAspectRatio="none"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M0 160L0 112L95 78L178 104L265 48L348 88L435 34L528 86L622 42L715 92L812 28L910 82L1012 46L1115 90L1200 62V160H0Z"
      fill="currentColor"
      fillOpacity="0.16"
    />
    <path
      d="M0 160V128L124 96L215 118L310 72L410 108L520 62L632 106L745 58L856 102L968 68L1085 110L1200 84V160H0Z"
      fill="currentColor"
      fillOpacity="0.28"
    />
  </svg>
);
