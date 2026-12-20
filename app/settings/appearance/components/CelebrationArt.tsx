import { useId } from "react";
import type { CelebrationStyle } from "@/lib/celebration/styles";

/* Small stills of the two celebration pairs: the level-up on the left, the rank-up on the right. The sequences bring their own night and
   sky in every theme, so these do too. Only their sparks take the theme's accent. Stateless and decorative. */

const STARS = [[14, 18, 1], [38, 9, 0.7], [63, 15, 0.9], [92, 10, 0.8], [108, 26, 1], [20, 72, 0.7], [104, 74, 0.8], [50, 84, 0.7], [84, 88, 0.6], [8, 46, 0.6]] as const;
const COMETS = ["M4 6Q26 16 44 34", "M116 4Q100 20 80 34", "M2 88Q20 76 42 62", "M118 84Q102 76 80 62", "M60 2Q58 14 59 24", "M2 40Q16 44 36 47"];

function Starfall({ id }: { id: string }) {
  return (
    <>
      <defs>
        <radialGradient id={`${id}n`} cx="50%" cy="50%" r="75%"><stop offset="0" stopColor="#2b2350" /><stop offset="0.6" stopColor="#120f26" /><stop offset="1" stopColor="#080711" /></radialGradient>
        <radialGradient id={`${id}g`}><stop offset="0" stopColor="#ffe9bd" stopOpacity="0.95" /><stop offset="0.35" stopColor="#f3b765" stopOpacity="0.4" /><stop offset="1" stopColor="#f3b765" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}d`} x2="0" y2="1"><stop offset="0" stopColor="#1a1735" /><stop offset="1" stopColor="#3a2746" /></linearGradient>
      </defs>
      <rect width="120" height="96" fill={`url(#${id}n)`} />
      {STARS.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" opacity={0.75} />)}
      <g fill="none" stroke="var(--aloft-accent-mote)" strokeWidth="1.5" strokeLinecap="round">{COMETS.map((d) => <path key={d} d={d} />)}</g>
      <text x="60" y="61" textAnchor="middle" fontFamily="var(--aloft-font-voice)" fontSize="40" fontWeight="600" fill="#f7f5ff">26</text>
      <g transform="translate(120)">
        <rect width="120" height="96" fill={`url(#${id}d)`} />
        <ellipse cx="60" cy="62" rx="46" ry="44" fill={`url(#${id}g)`} />
        <path d="M54 30h12v62H54z" fill="#fff6dd" />
        <path d="M34 30h18v62H34zM68 30h18v62H68z" fill="#150f22" />
        <path d="M18 30Q60 18 102 30L96 22Q60 10 24 22zM28 34h64v4H28z" fill="#0d0917" />
        <path d="M28 34h6v58h-6zM86 34h6v58h-6z" fill="#0d0917" />
        {[14, 106].map((x) => <g key={x}><circle cx={x} cy="66" r="8" fill={`url(#${id}g)`} /><rect x={x - 2} y="63" width="4" height="6" rx="1.4" fill="#ffd591" /></g>)}
        <path d="M0 92h120v4H0z" fill="#0d0917" />
      </g>
    </>
  );
}

const SHARDS = ["M0 0h34L22 30 0 22z", "M46 0h40L70 18z", "M98 0h22v34L100 22z", "M0 40l18 8L6 76 0 74z", "M120 48v30l-20-8z", "M14 96l14-22 16 22z", "M78 96l10-18 24 18z"];

function Skybreak({ id }: { id: string }) {
  return (
    <>
      <defs>
        <radialGradient id={`${id}p`}><stop offset="0" stopColor="#fff" /><stop offset="0.25" stopColor="var(--aloft-accent-mote)" stopOpacity="0.8" /><stop offset="1" stopColor="var(--aloft-accent-mote)" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}s`} x2="0" y2="1"><stop offset="0" stopColor="#2a1d52" /><stop offset="0.5" stopColor="#a1507a" /><stop offset="0.78" stopColor="#f2b76a" /><stop offset="1" stopColor="#c98a74" /></linearGradient>
        <radialGradient id={`${id}u`}><stop offset="0" stopColor="#fffbe8" /><stop offset="0.3" stopColor="#ffe7ae" stopOpacity="0.8" /><stop offset="1" stopColor="#ffd98f" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="120" height="96" fill="var(--aloft-ground)" />
      <g fill="var(--aloft-raised)" stroke="var(--aloft-line-strong)">
        {[[10, 12, 30, 18, -16], [80, 8, 30, 20, 14], [4, 62, 26, 16, 18], [88, 62, 26, 18, -20], [40, 18, 15, 9, -34], [72, 30, 11, 7, 38], [34, 60, 14, 9, 42], [72, 60, 11, 7, -44]].map(([x, y, w, h, turn]) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx="3" transform={`rotate(${turn} ${x + w / 2} ${y + h / 2})`} />)}
      </g>
      <circle cx="60" cy="47" r="17" fill="none" stroke="var(--aloft-accent-mote)" strokeOpacity="0.55" strokeWidth="1.5" />
      <circle cx="60" cy="47" r="15" fill={`url(#${id}p)`} />
      <g transform="translate(120)">
        <rect width="120" height="96" fill={`url(#${id}s)`} />
        <circle cx="60" cy="46" r="34" fill={`url(#${id}u)`} />
        <text x="60" y="62" textAnchor="middle" fontFamily="var(--aloft-font-voice)" fontSize="46" fontWeight="600" fill="#2b1636">S</text>
        <path d="M0 76h6v-6h12v-6h12v6h6v6h12v-6h6v-6h6v6h12v6h6v-6h6v-6h18v6h6v6h12v20H0z" fill="#e9b9a2" />
        <path d="M0 84h12v-6h18v6h12v6h24v-6h12v-6h18v6h12v6h12v6H0z" fill="#8a4f74" />
        <path d="M0 84h12v-6h18v6h12v6h24v-6h12v-6h18v6h12v6h12" fill="none" stroke="#ffe0bd" strokeOpacity="0.55" />
        <g fill="var(--aloft-ground)" stroke="#fff" strokeOpacity="0.7" strokeWidth="0.8">{SHARDS.map((d) => <path key={d} d={d} />)}</g>
      </g>
    </>
  );
}

export function CelebrationArt({ style, className }: { style: CelebrationStyle; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 240 96" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      {style === "starfall" ? <Starfall id={id} /> : <Skybreak id={id} />}
      <path d="M120 0v96" stroke="#fff" strokeOpacity="0.35" />
    </svg>
  );
}
