/** Rich inline SVG illustrations for Dof3a landing page. */

export function StudentStudying({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 380" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      {/* Background circle */}
      <circle cx="240" cy="200" r="160" className="fill-primary-500/[0.04] dark:fill-primary-400/[0.06]" />

      {/* Desk */}
      <rect x="60" y="260" width="360" height="14" rx="7" className="fill-primary-200 dark:fill-primary-800" />
      <rect x="85" y="274" width="14" height="70" rx="4" className="fill-primary-300 dark:fill-primary-700" />
      <rect x="381" y="274" width="14" height="70" rx="4" className="fill-primary-300 dark:fill-primary-700" />

      {/* Laptop */}
      <rect x="140" y="198" width="200" height="62" rx="8" className="fill-bg-card stroke-border" strokeWidth="2.5" />
      <rect x="152" y="208" width="176" height="42" rx="4" className="fill-primary-500/[0.08] dark:fill-primary-500/15" />
      {/* Screen content lines */}
      <rect x="164" y="218" width="70" height="5" rx="2.5" className="fill-primary-400" />
      <rect x="164" y="228" width="110" height="4" rx="2" className="fill-text-muted/25" />
      <rect x="164" y="236" width="90" height="4" rx="2" className="fill-text-muted/15" />
      {/* Code/formula highlight */}
      <rect x="280" y="216" width="40" height="20" rx="4" className="fill-accent-400/15" />
      <rect x="286" y="222" width="28" height="4" rx="2" className="fill-accent-400/50" />
      {/* Laptop base */}
      <path d="M120 260 L140 260 L140 262 Q140 266 136 266 L124 266 Q120 266 120 262 Z" className="fill-primary-300 dark:fill-primary-700" />
      <path d="M340 260 L360 260 L360 262 Q360 266 356 266 L344 266 Q340 266 340 262 Z" className="fill-primary-300 dark:fill-primary-700" />
      <rect x="130" y="258" width="220" height="6" rx="3" className="fill-primary-200 dark:fill-primary-700" />

      {/* Person — head */}
      <circle cx="240" cy="130" r="38" className="fill-primary-400" />
      {/* Hair */}
      <path d="M202 118 Q206 78 240 75 Q274 78 278 118" className="fill-primary-700 dark:fill-primary-200" />
      <path d="M204 120 Q200 108 205 100" className="fill-primary-700 dark:fill-primary-200" />
      <path d="M276 120 Q280 108 275 100" className="fill-primary-700 dark:fill-primary-200" />
      {/* Face */}
      <ellipse cx="228" cy="126" rx="4" ry="4.5" className="fill-white" />
      <ellipse cx="252" cy="126" rx="4" ry="4.5" className="fill-white" />
      <circle cx="229" cy="127" r="2" className="fill-primary-700 dark:fill-primary-200" />
      <circle cx="253" cy="127" r="2" className="fill-primary-700 dark:fill-primary-200" />
      {/* Smile */}
      <path d="M232 142 Q240 150 248 142" stroke="white" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      {/* Blush */}
      <ellipse cx="218" cy="138" rx="6" ry="3" className="fill-primary-300/40" />
      <ellipse cx="262" cy="138" rx="6" ry="3" className="fill-primary-300/40" />

      {/* Body / shirt */}
      <path d="M215 168 Q215 158 225 158 L255 158 Q265 158 265 168 L270 220 Q270 228 262 228 L218 228 Q210 228 210 220 Z" className="fill-primary-500" />
      {/* Collar detail */}
      <path d="M230 158 L240 172 L250 158" stroke="white" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.3" />

      {/* Arms */}
      <path d="M210 180 Q185 205 160 228" stroke="currentColor" className="text-primary-400" strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M270 180 Q295 205 320 228" stroke="currentColor" className="text-primary-400" strokeWidth="10" strokeLinecap="round" fill="none" />
      {/* Hands */}
      <circle cx="158" cy="230" r="8" className="fill-primary-400" />
      <circle cx="322" cy="230" r="8" className="fill-primary-400" />

      {/* Stack of books on right */}
      <rect x="365" y="228" width="50" height="12" rx="2" className="fill-accent-400/70" />
      <rect x="368" y="216" width="44" height="12" rx="2" className="fill-primary-400/60" />
      <rect x="371" y="204" width="38" height="12" rx="2" className="fill-accent-500/50" />
      {/* Book lines */}
      <rect x="375" y="232" width="30" height="2" rx="1" className="fill-white/30" />
      <rect x="378" y="220" width="24" height="2" rx="1" className="fill-white/25" />

      {/* Coffee mug */}
      <rect x="75" y="232" width="28" height="28" rx="6" className="fill-accent-500/50" />
      <path d="M103 240 Q114 240 114 250 Q114 260 103 260" stroke="currentColor" className="text-accent-400" strokeWidth="2.5" fill="none" />
      {/* Steam */}
      <path d="M83 228 Q80 218 84 210" stroke="currentColor" className="text-accent-400/40" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M92 226 Q89 216 93 208" stroke="currentColor" className="text-accent-400/40" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M100 228 Q97 220 101 214" stroke="currentColor" className="text-accent-400/30" strokeWidth="1.5" strokeLinecap="round" fill="none" />

      {/* Pencil on desk */}
      <rect x="130" y="248" width="55" height="6" rx="3" transform="rotate(-8 130 248)" className="fill-yellow-400/60 dark:fill-yellow-300/40" />
      <polygon points="185,244 192,247 185,250" className="fill-yellow-600/60 dark:fill-yellow-400/40" transform="rotate(-8 185 247)" />

      {/* Floating decorative elements */}
      <circle cx="400" cy="90" r="12" className="fill-primary-400/15" />
      <circle cx="60" cy="80" r="9" className="fill-accent-400/15" />
      <circle cx="420" cy="180" r="7" className="fill-accent-500/12" />
      <rect x="50" cy="160" width="16" height="16" rx="4" className="fill-primary-300/12" y="160" />
      <circle cx="380" cy="60" r="5" className="fill-primary-500/10" />

      {/* Lightbulb (idea) floating */}
      <circle cx="340" cy="80" r="14" className="fill-yellow-400/20 dark:fill-yellow-300/15" />
      <path d="M336 76 L340 70 L344 76" stroke="currentColor" className="text-yellow-500/50 dark:text-yellow-300/40" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <rect x="337" y="82" width="6" height="4" rx="1" className="fill-yellow-500/30 dark:fill-yellow-300/25" />

      {/* Sparkle dots */}
      <circle cx="100" cy="110" r="3" className="fill-primary-400/25" />
      <circle cx="370" cy="140" r="2.5" className="fill-accent-400/20" />
      <circle cx="440" cy="240" r="3.5" className="fill-primary-300/15" />
    </svg>
  );
}

export function QuizIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 380 320" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      {/* Background */}
      <circle cx="190" cy="160" r="130" className="fill-accent-500/[0.04] dark:fill-accent-400/[0.06]" />

      {/* Main paper */}
      <rect x="60" y="20" width="260" height="260" rx="16" className="fill-bg-card stroke-border" strokeWidth="2.5" />
      {/* Paper shadow */}
      <rect x="68" y="28" width="260" height="260" rx="16" className="fill-primary-500/[0.03]" />

      {/* Header bar */}
      <rect x="60" y="20" width="260" height="50" rx="16" className="fill-primary-500/[0.06] dark:fill-primary-500/10" />
      <rect x="60" y="54" width="260" height="16" className="fill-primary-500/[0.06] dark:fill-primary-500/10" />
      <rect x="80" y="38" width="100" height="8" rx="4" className="fill-primary-400/60" />
      <rect x="260" y="36" width="40" height="12" rx="6" className="fill-accent-400/20" />
      <rect x="268" y="40" width="24" height="4" rx="2" className="fill-accent-400/50" />

      {/* Question 1 — correct */}
      <rect x="80" y="85" width="180" height="7" rx="3.5" className="fill-text-muted/15" />
      <rect x="80" y="98" width="120" height="5" rx="2.5" className="fill-text-muted/10" />
      <circle cx="295" cy="92" r="14" className="fill-primary-500/12" />
      <path d="M289 92 L293 96 L301 87" stroke="currentColor" className="text-primary-400" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Question 2 — correct */}
      <rect x="80" y="125" width="160" height="7" rx="3.5" className="fill-text-muted/15" />
      <rect x="80" y="138" width="100" height="5" rx="2.5" className="fill-text-muted/10" />
      <circle cx="295" cy="132" r="14" className="fill-primary-500/12" />
      <path d="M289 132 L293 136 L301 127" stroke="currentColor" className="text-primary-400" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Question 3 — correct (accent) */}
      <rect x="80" y="165" width="200" height="7" rx="3.5" className="fill-text-muted/15" />
      <rect x="80" y="178" width="140" height="5" rx="2.5" className="fill-text-muted/10" />
      <circle cx="295" cy="172" r="14" className="fill-accent-500/12" />
      <path d="M289 172 L293 176 L301 167" stroke="currentColor" className="text-accent-400" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Question 4 — wrong */}
      <rect x="80" y="205" width="170" height="7" rx="3.5" className="fill-text-muted/15" />
      <rect x="80" y="218" width="110" height="5" rx="2.5" className="fill-text-muted/10" />
      <circle cx="295" cy="212" r="14" className="fill-red-500/10" />
      <path d="M289 206 L301 218 M301 206 L289 218" stroke="currentColor" className="text-red-400" strokeWidth="2.5" strokeLinecap="round" />

      {/* Score badge */}
      <rect x="115" y="242" width="150" height="50" rx="25" className="fill-primary-500" />
      <text x="190" y="274" textAnchor="middle" fill="white" fontSize="22" fontWeight="900" fontFamily="system-ui">85%</text>

      {/* Star decorations */}
      <path d="M50 50 L53 42 L56 50 L64 50 L58 55 L60 63 L53 58 L46 63 L48 55 L42 50 Z" className="fill-yellow-400/30 dark:fill-yellow-300/25" />
      <path d="M340 40 L342 35 L344 40 L349 40 L345 43 L346 48 L342 45 L338 48 L339 43 L335 40 Z" className="fill-primary-400/20" />

      {/* Floating elements */}
      <circle cx="30" cy="160" r="8" className="fill-primary-400/15" />
      <circle cx="360" cy="100" r="10" className="fill-accent-400/12" />
      <rect x="20" y="240" width="14" height="14" rx="3" className="fill-primary-300/12" />
      <circle cx="355" cy="250" r="6" className="fill-accent-500/10" />
    </svg>
  );
}

export function SummaryIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 380 320" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      {/* Background */}
      <circle cx="190" cy="160" r="130" className="fill-primary-500/[0.04] dark:fill-primary-400/[0.06]" />

      {/* Back card (depth) */}
      <rect x="75" y="30" width="240" height="270" rx="16" className="fill-bg-hover/50 stroke-border/50" strokeWidth="1" />

      {/* Main card */}
      <rect x="55" y="15" width="260" height="280" rx="16" className="fill-bg-card stroke-border" strokeWidth="2.5" />

      {/* Header bar */}
      <rect x="55" y="15" width="260" height="55" rx="16" className="fill-primary-500/[0.07] dark:fill-primary-500/12" />
      <rect x="55" y="54" width="260" height="16" className="fill-primary-500/[0.07] dark:fill-primary-500/12" />
      <rect x="78" y="34" width="110" height="8" rx="4" className="fill-primary-400/70" />
      <rect x="78" y="48" width="70" height="5" rx="2.5" className="fill-primary-400/30" />

      {/* Section divider */}
      <rect x="78" y="82" width="60" height="6" rx="3" className="fill-accent-400/40" />

      {/* Content paragraph */}
      <rect x="78" y="100" width="214" height="5" rx="2.5" className="fill-text-muted/15" />
      <rect x="78" y="112" width="180" height="5" rx="2.5" className="fill-text-muted/12" />
      <rect x="78" y="124" width="200" height="5" rx="2.5" className="fill-text-muted/15" />
      <rect x="78" y="136" width="160" height="5" rx="2.5" className="fill-text-muted/10" />

      {/* Bullet list */}
      <circle cx="87" cy="162" r="4" className="fill-primary-400" />
      <rect x="100" y="159" width="150" height="5" rx="2.5" className="fill-text-muted/18" />

      <circle cx="87" cy="180" r="4" className="fill-accent-400" />
      <rect x="100" y="177" width="130" height="5" rx="2.5" className="fill-text-muted/18" />

      <circle cx="87" cy="198" r="4" className="fill-primary-300" />
      <rect x="100" y="195" width="170" height="5" rx="2.5" className="fill-text-muted/18" />

      <circle cx="87" cy="216" r="4" className="fill-accent-500" />
      <rect x="100" y="213" width="110" height="5" rx="2.5" className="fill-text-muted/18" />

      {/* Highlight / formula box */}
      <rect x="78" y="234" width="214" height="40" rx="10" className="fill-primary-500/[0.06] dark:fill-primary-500/10" />
      <rect x="78" y="264" width="214" height="10" rx="5" className="fill-primary-500/[0.06] dark:fill-primary-500/10" />
      <rect x="94" y="246" width="80" height="6" rx="3" className="fill-primary-400/50" />
      <rect x="94" y="258" width="50" height="5" rx="2.5" className="fill-accent-400/35" />

      {/* Bookmark ribbon */}
      <path d="M280 15 L280 55 L272 45 L264 55 L264 15" className="fill-accent-400/60" />

      {/* Floating elements */}
      <circle cx="340" cy="80" r="9" className="fill-accent-400/15" />
      <circle cx="30" cy="120" r="7" className="fill-primary-400/12" />
      <rect x="345" y="200" width="12" height="12" rx="3" className="fill-primary-300/10" />
      <circle cx="25" cy="250" r="5" className="fill-accent-500/10" />

      {/* Pencil */}
      <rect x="300" y="260" width="50" height="7" rx="3.5" transform="rotate(-25 300 260)" className="fill-yellow-400/50 dark:fill-yellow-300/35" />
    </svg>
  );
}
