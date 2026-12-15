interface TronoLogoProps {
  /** `dark` para fundos escuros (#0B1320); `light` para superfícies claras. */
  variant?: 'dark' | 'light';
  showSubtitle?: boolean;
  className?: string;
}

/**
 * Marca oficial da TRONO — Monograma arquitetônico "T" em Ouro Templo (#C5A059)
 * sobre Noite de Salomão (#0B1320) + logotipo geométrico.
 */
export function TronoLogo({ variant = 'dark', showSubtitle = false, className = '' }: TronoLogoProps) {
  const wordmarkColor = variant === 'dark' ? 'text-white' : 'text-[#0B1320]';
  const subtitleColor = variant === 'dark' ? 'text-slate-400' : 'text-[#475467]';

  return (
    <span className={`inline-flex items-center gap-3 select-none ${className}`}>
      <span
        aria-hidden="true"
        className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0B1320] ring-1 ring-[#C5A059]/45 shadow-sm"
      >
        <svg viewBox="0 0 40 40" fill="none" className="h-7 w-7">
          <path d="M12 8.5H28" stroke="#C5A059" strokeOpacity="0.6" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M8.5 12H31.5V16.2H22.4V31H17.6V16.2H8.5V12Z" fill="#C5A059" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={`text-lg font-extrabold tracking-[0.2em] ${wordmarkColor}`}>TRONO</span>
        {showSubtitle && (
          <span className={`mt-1 text-[10px] font-medium uppercase tracking-[0.16em] ${subtitleColor}`}>
            Autoatendimento &amp; KDS
          </span>
        )}
      </span>
    </span>
  );
}
