import React from 'react';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  subtext?: string;
}

export const Logo: React.FC<LogoProps> = ({ size = 'md', subtext }) => {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textClass =
    size === 'sm'
      ? 'text-sm tracking-wide'
      : size === 'lg'
        ? 'text-xl tracking-wide'
        : 'text-base tracking-wide';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 44 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={iconDim}
        aria-hidden="true"
      >
        <path
          d="M22 36.5C22 36.5 5 25.8 5 13.8C5 8.5 9.2 4.5 14.3 4.5C17.8 4.5 20.6 6.4 22 9.1C23.4 6.4 26.2 4.5 29.7 4.5C34.8 4.5 39 8.5 39 13.8C39 25.8 22 36.5 22 36.5Z"
          stroke="url(#scGrad)"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15.5 19.5L20 24L29.5 14"
          stroke="#62D84E"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <defs>
          <linearGradient id="scGrad" x1="5" y1="5" x2="39" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor="#00B8A9" />
            <stop offset="1" stopColor="#62D84E" />
          </linearGradient>
        </defs>
      </svg>
      <div className="flex flex-col leading-none">
        <span className={`font-display font-extrabold text-white uppercase ${textClass}`}>
          SECOND <span className="text-[#62D84E]">CHANCE</span>
        </span>
        {subtext && <span className="text-[10px] text-[#9ec5d1] font-medium mt-0.5">{subtext}</span>}
      </div>
    </div>
  );
};
