import React from 'react';

interface SmartBusLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const SmartBusLogo: React.FC<SmartBusLogoProps> = ({
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const iconDims =
    size === 'lg' ? 'w-14 h-14' : size === 'sm' ? 'w-8 h-8' : 'w-10 h-10';
  const titleSize =
    size === 'lg'
      ? 'text-2xl sm:text-3xl'
      : size === 'sm'
        ? 'text-base'
        : 'text-lg';

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        className={`${iconDims} rounded-2xl bg-blue-700 text-white flex items-center justify-center shadow-sm shrink-0`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-[72%] h-[72%]"
        >
          {/* Smart AI routing arc */}
          <path
            d="M11 8.5C15.8 4.8 24.2 4.8 29 8.5"
            stroke="#93C5FD"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="20" cy="5.8" r="1.9" fill="#FFFFFF" />
          {/* Bus body */}
          <rect
            x="9.5"
            y="12"
            width="21"
            height="18.5"
            rx="4"
            fill="#FFFFFF"
          />
          {/* Windshield */}
          <rect
            x="12"
            y="14.5"
            width="16"
            height="7.5"
            rx="1.8"
            fill="#1D4ED8"
          />
          {/* Smart node pulse inside windshield */}
          <path
            d="M14.8 18.4H17.6L19.1 16.4L21 20.1L22.5 18.4H25.2"
            stroke="#93C5FD"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Headlights */}
          <circle cx="14" cy="26" r="1.6" fill="#1D4ED8" />
          <circle cx="26" cy="26" r="1.6" fill="#1D4ED8" />
          {/* Wheels */}
          <rect x="12" y="30.5" width="4" height="3.2" rx="1.2" fill="#BFDBFE" />
          <rect x="24" y="30.5" width="4" height="3.2" rx="1.2" fill="#BFDBFE" />
        </svg>
      </div>

      <div className="min-w-0">
        <div
          className={`font-display font-bold tracking-tight text-slate-900 whitespace-nowrap leading-tight ${titleSize}`}
        >
          SmartBus <span className="text-blue-700">AI</span>
        </div>
        {showTagline && (
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-snug">
            Smarter Journeys. Less Waiting.
          </p>
        )}
      </div>
    </div>
  );
};
