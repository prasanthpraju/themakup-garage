interface BrandLogoProps {
  logoDataUrl?: string;
  salonName?: string;
  variant?: 'default' | 'light';
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogo({
  logoDataUrl,
  salonName = 'MAKEUP GARAGE',
  size = 'md',
}: BrandLogoProps) {
  const dim = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';

  if (logoDataUrl) {
    return (
      <div
        className={`${dim} shrink-0 overflow-hidden rounded-lg border border-[#EAE5E2] bg-white flex items-center justify-center`}
      >
        <img
          src={logoDataUrl}
          alt={salonName}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dim} shrink-0 rounded-lg border border-[#C58D87]/40 bg-[#F7EEEC] flex items-center justify-center`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 48 48" className="w-[78%] h-[78%]" fill="none">
        <rect x="3" y="3" width="42" height="42" rx="6" stroke="#B58B62" strokeWidth="1.3" opacity="0.7" />
        <text
          x="24"
          y="30"
          textAnchor="middle"
          fontFamily="Cormorant Garamond, Georgia, serif"
          fontSize="20"
          fontWeight="600"
          letterSpacing="1"
          fill="#292524"
        >
          MG
        </text>
        <line x1="13" y1="36" x2="35" y2="36" stroke="#C58D87" strokeWidth="1.5" />
      </svg>
    </div>
  );
}
