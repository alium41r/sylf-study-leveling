"use client";

import React, { memo, useId, type ReactNode } from "react";
import type { AvatarDecorationId } from "@/lib/profile-style";
import {
  MAPLE_PATH,
  RUNE_GLYPHS,
  arcPath,
  around,
  cx,
  flamePath,
  fx,
  heartPath,
  leafPath,
  petalPath,
  pol,
  polarWave,
  seeded,
  sparklePath,
  spikePath,
  starPath,
  tm,
} from "./art";
import s from "./Decorations.module.css";

/*
 * Coordinate system: every decoration draws in a 100×100 viewBox centred on
 * (50,50). The avatar disc occupies radius ≈34.7 (the layer is 144% of the
 * avatar), so r 37–39 hugs the portrait and r 40–50 is ornament space.
 * Elements that animate never carry a `transform` attribute themselves —
 * CSS transforms would override it — so placement lives on a parent <g>.
 */

interface Kit {
  id: (name: string) => string;
  compact: boolean;
  sw: (n: number) => number;
}

interface DecorationDef {
  glow: string;
  glowSize?: number;
  render: (k: Kit) => ReactNode;
}

const FINE = s.fine;

function Sparkle({ x, y, r, fill, d = 2.4, dl = 0, fine = true }: { x: number; y: number; r: number; fill: string; d?: number; dl?: number; fine?: boolean }) {
  return (
    <path d={sparklePath(x, y, r)} fill={fill} className={cx(s.twinkle, fine && FINE)} style={tm(d, dl)} />
  );
}

function Flower5({ x, y, r, petal, center, rot = 0 }: { x: number; y: number; r: number; petal: string; center: string; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <path key={a} d={petalPath(r, r * 0.62, r * 0.22)} fill={petal} transform={`rotate(${a})`} />
      ))}
      <circle r={r * 0.28} fill={center} />
    </g>
  );
}

function Snowflake({ r, stroke, w }: { r: number; stroke: string; w: number }) {
  return (
    <g stroke={stroke} strokeWidth={w} strokeLinecap="round" fill="none">
      {[0, 60, 120].map((a) => (
        <line key={a} x1={0} y1={-r} x2={0} y2={r} transform={`rotate(${a})`} />
      ))}
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <path key={`b${a}`} d={`M${fx(-r * 0.3)} ${fx(-r * 0.78)} L0 ${fx(-r * 0.55)} L${fx(r * 0.3)} ${fx(-r * 0.78)}`} transform={`rotate(${a})`} />
      ))}
    </g>
  );
}

function Butterfly({ a, b, body }: { a: string; b: string; body: string }) {
  return (
    <g>
      <g className={s.flap} style={tm(0.32)}>
        <path d="M0 0 C-4 -7 -9 -6 -8 -1 C-7 2 -3 2 0 0Z" fill={a} />
        <path d="M0 0 C-3 3 -7 6 -5 7 C-2 8 -1 4 0 0Z" fill={b} />
        <path d="M0 0 C4 -7 9 -6 8 -1 C7 2 3 2 0 0Z" fill={a} />
        <path d="M0 0 C3 3 7 6 5 7 C2 8 1 4 0 0Z" fill={b} />
      </g>
      <ellipse rx={0.7} ry={3.6} fill={body} />
    </g>
  );
}

const DECORATIONS: Record<Exclude<AvatarDecorationId, "none">, DecorationDef> = {
  // ─── Celestial ──────────────────────────────────────────────────────────
  "aurora-ring": {
    glow: "rgba(53, 226, 181, 0.55)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("a")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#35e2b5" />
            <stop offset="50%" stopColor="#40bafb" />
            <stop offset="100%" stopColor="#7f68ec" />
          </linearGradient>
          <linearGradient id={k.id("b")} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a7f3d0" />
            <stop offset="100%" stopColor="#c084fc" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#35e2b5" strokeOpacity={0.18} strokeWidth={k.sw(3.2)} />
        <g className={s.spin} style={tm(9)}>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke={`url(#${k.id("a")})`} strokeWidth={k.sw(2.6)} strokeLinecap="round" strokeDasharray="70 22 30 120" />
        </g>
        <g className={s.spinRev} style={tm(14)}>
          <circle cx={50} cy={50} r={42} fill="none" stroke={`url(#${k.id("b")})`} strokeWidth={k.sw(1.2)} strokeLinecap="round" strokeDasharray="40 30 8 60" opacity={0.85} />
        </g>
        <Sparkle x={86} y={30} r={3} fill="#a7f3d0" dl={0.2} />
        <Sparkle x={16} y={72} r={2.4} fill="#c4b5fd" dl={1.1} />
        <Sparkle x={74} y={90} r={1.8} fill="#ffffff" dl={1.8} />
      </>
    ),
  },
  "starlight-crown": {
    glow: "rgba(250, 204, 21, 0.6)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("g")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="45%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#a16207" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#fde047" strokeOpacity={0.4} strokeWidth={k.sw(1.2)} strokeDasharray="1 3" className={FINE} />
        <g className={s.float} style={tm(3.8)}>
          <path d="M28 22 L30.5 7 L40 15 L50 3 L60 15 L69.5 7 L72 22 Z" fill={`url(#${k.id("g")})`} stroke="#713f12" strokeWidth={0.8} strokeLinejoin="round" />
          <rect x={27.5} y={20} width={45} height={4.4} rx={1.6} fill="#ca8a04" stroke="#713f12" strokeWidth={0.6} />
          <path d="M31 21.4 H69" stroke="#fef08a" strokeWidth={0.7} opacity={0.8} className={FINE} />
          <circle cx={50} cy={22.2} r={1.7} fill="#60a5fa" stroke="#fef9c3" strokeWidth={0.5} />
          <circle cx={39} cy={22.2} r={1.1} fill="#f472b6" className={FINE} />
          <circle cx={61} cy={22.2} r={1.1} fill="#4ade80" className={FINE} />
          <circle cx={50} cy={3.4} r={1.6} fill="#fef9c3" />
          <circle cx={30.5} cy={7.4} r={1.2} fill="#fef9c3" />
          <circle cx={69.5} cy={7.4} r={1.2} fill="#fef9c3" />
        </g>
        <Sparkle x={50} y={-1} r={3.4} fill="#ffffff" d={2.2} />
        <Sparkle x={22} y={10} r={2.4} fill="#fde68a" dl={0.7} />
        <Sparkle x={79} y={12} r={2.6} fill="#fde68a" dl={1.4} />
        <Sparkle x={88} y={58} r={1.8} fill="#fef9c3" dl={0.4} />
      </>
    ),
  },
  "orbit-spark": {
    glow: "rgba(167, 139, 250, 0.55)",
    render: (k) => (
      <>
        <g transform="rotate(-24 50 50)">
          <ellipse cx={50} cy={50} rx={46} ry={15} fill="none" stroke="#a78bfa" strokeOpacity={0.55} strokeWidth={k.sw(1)} />
          <g className={s.oscX} style={tm(2.6, 0, { "--ax": "46px" })}>
            <g className={s.oscY} style={tm(2.6, -1.3, { "--ay": "15px" })}>
              <circle cx={50} cy={50} r={3} fill="#f472b6" />
              <circle cx={50} cy={50} r={5.5} fill="#f472b6" opacity={0.22} />
            </g>
          </g>
        </g>
        <g transform="rotate(30 50 50)" className={FINE}>
          <ellipse cx={50} cy={50} rx={44} ry={11} fill="none" stroke="#c4b5fd" strokeOpacity={0.4} strokeWidth={0.8} strokeDasharray="2 2" />
          <g className={s.oscX} style={tm(3.4, -1, { "--ax": "44px" })}>
            <g className={s.oscY} style={tm(3.4, -2.7, { "--ay": "11px" })}>
              <path d={sparklePath(50, 50, 2.6)} fill="#e0e7ff" />
            </g>
          </g>
        </g>
        <circle cx={50} cy={50} r={37.8} fill="none" stroke="#a78bfa" strokeOpacity={0.35} strokeWidth={k.sw(1)} />
      </>
    ),
  },
  "angel-halo": {
    glow: "rgba(254, 240, 138, 0.75)",
    glowSize: 2.4,
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("h")} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#facc15" />
            <stop offset="50%" stopColor="#fffbeb" />
            <stop offset="100%" stopColor="#facc15" />
          </linearGradient>
        </defs>
        <g className={s.float} style={tm(4)}>
          <g className={cx(s.blink, FINE)} style={tm(3)}>
            {[-60, -35, -12, 12, 35, 60].map((a) => (
              <line key={a} x1={50} y1={6} x2={50} y2={-2} stroke="#fef08a" strokeWidth={0.8} strokeLinecap="round" transform={`rotate(${a} 50 10)`} opacity={0.6} />
            ))}
          </g>
          <ellipse cx={50} cy={10} rx={23} ry={5.6} fill="none" stroke="#a16207" strokeOpacity={0.5} strokeWidth={k.sw(3.6)} />
          <ellipse cx={50} cy={10} rx={23} ry={5.6} fill="none" stroke={`url(#${k.id("h")})`} strokeWidth={k.sw(2.4)} />
          <ellipse cx={50} cy={9.2} rx={19} ry={3.6} fill="none" stroke="#ffffff" strokeOpacity={0.7} strokeWidth={0.6} className={FINE} />
        </g>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#fef3c7" strokeOpacity={0.3} strokeWidth={k.sw(1)} />
        <Sparkle x={24} y={16} r={2.2} fill="#ffffff" dl={0.6} />
        <Sparkle x={77} y={18} r={2.6} fill="#fef9c3" dl={1.5} />
      </>
    ),
  },
  "crescent-moon": {
    glow: "rgba(199, 210, 254, 0.6)",
    render: (k) => (
      <>
        <defs>
          <mask id={k.id("m")}>
            <rect x={0} y={0} width={100} height={100} fill="#fff" />
            <circle cx={84} cy={17} r={11} fill="#000" />
          </mask>
          <radialGradient id={k.id("mg")} cx="30%" cy="35%" r="80%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="100%" stopColor="#c7d2fe" />
          </radialGradient>
        </defs>
        <g className={s.spin} style={tm(60)}>
          <circle cx={50} cy={50} r={39.5} fill="none" stroke="#c7d2fe" strokeOpacity={0.4} strokeWidth={k.sw(1)} strokeDasharray="0.6 3.4" strokeLinecap="round" />
        </g>
        <g transform="translate(0 0)">
          <g className={s.sway} style={tm(5, 0, { "--sw": "5deg" })}>
            <circle cx={77} cy={22} r={13} fill={`url(#${k.id("mg")})`} mask={`url(#${k.id("m")})`} />
            <circle cx={70} cy={24} r={1.2} fill="#a5b4fc" opacity={0.6} className={FINE} />
            <circle cx={73} cy={30} r={0.8} fill="#a5b4fc" opacity={0.5} className={FINE} />
          </g>
        </g>
        <g className={FINE}>
          <text x={88} y={8} fontSize={5} fill="#e0e7ff" fontWeight={700} className={s.rise} style={tm(4, 0, { "--ry": "8px", "--rx": "3px" })}>z</text>
          <text x={92} y={4} fontSize={3.6} fill="#e0e7ff" fontWeight={700} className={s.rise} style={tm(4, 1.6, { "--ry": "8px", "--rx": "3px" })}>z</text>
        </g>
        <Sparkle x={18} y={22} r={3} fill="#fde68a" />
        <Sparkle x={10} y={50} r={2} fill="#e0e7ff" dl={0.9} />
        <Sparkle x={26} y={86} r={2.4} fill="#fef3c7" dl={1.6} />
        <Sparkle x={86} y={74} r={1.8} fill="#e0e7ff" dl={0.4} />
      </>
    ),
  },
  "eclipse-corona": {
    glow: "rgba(251, 191, 36, 0.7)",
    glowSize: 2.6,
    render: (k) => {
      const rays = around(36);
      return (
        <>
          <defs>
            <radialGradient id={k.id("c")} cx="50%" cy="50%" r="50%">
              <stop offset="70%" stopColor="#fbbf24" stopOpacity={0} />
              <stop offset="78%" stopColor="#fbbf24" stopOpacity={0.55} />
              <stop offset="100%" stopColor="#f97316" stopOpacity={0} />
            </radialGradient>
          </defs>
          <circle cx={50} cy={50} r={50} fill={`url(#${k.id("c")})`} className={s.pulse} style={tm(4)} />
          <g className={s.spin} style={tm(40)}>
            {rays.map((a, i) => {
              const [x1, y1] = pol(39.5, a);
              const [x2, y2] = pol(i % 3 === 0 ? 48 : i % 2 === 0 ? 44.5 : 42.5, a);
              return <line key={a} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i % 3 === 0 ? "#fde68a" : "#f59e0b"} strokeWidth={i % 3 === 0 ? 0.9 : 0.55} strokeLinecap="round" opacity={0.85} className={i % 2 ? FINE : undefined} />;
            })}
          </g>
          <circle cx={50} cy={50} r={38.6} fill="none" stroke="#0b0b0f" strokeWidth={k.sw(2.4)} />
          <circle cx={50} cy={50} r={39.6} fill="none" stroke="#fef3c7" strokeWidth={k.sw(0.8)} />
          <g className={s.pulse} style={tm(2.6)}>
            <circle cx={78} cy={22} r={2.6} fill="#ffffff" />
            <path d={sparklePath(78, 22, 7)} fill="#fffbeb" opacity={0.8} />
          </g>
        </>
      );
    },
  },
  constellation: {
    glow: "rgba(147, 197, 253, 0.6)",
    render: (k) => {
      const pts: Array<[number, number]> = [
        pol(44, -120), pol(41, -80), pol(46, -40), pol(42, 10), pol(45, 60), pol(41, 115), pol(46, 160), pol(42, 205),
      ];
      return (
        <>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke="#93c5fd" strokeOpacity={0.25} strokeWidth={k.sw(1)} />
          <g className={s.spin} style={tm(80)}>
            <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#bfdbfe" strokeOpacity={0.55} strokeWidth={0.6} strokeDasharray="1.4 1.2" />
            {pts.map(([x, y], i) => (
              <g key={i}>
                <circle cx={x} cy={y} r={i % 3 === 0 ? 1.7 : 1.1} fill="#e0e7ff" className={s.blink} style={tm(2.2, i * 0.37)} />
                {i % 3 === 0 && <path d={sparklePath(x, y, 3.6)} fill="#ffffff" opacity={0.75} className={cx(s.twinkle, FINE)} style={tm(3, i * 0.4)} />}
              </g>
            ))}
          </g>
        </>
      );
    },
  },
  "galaxy-spiral": {
    glow: "rgba(139, 92, 246, 0.6)",
    render: (k) => {
      const dots: ReactNode[] = [];
      for (let arm = 0; arm < 3; arm += 1) {
        for (let i = 0; i < 16; i += 1) {
          const t = i / 15;
          const a = arm * 120 + t * 160;
          const r = 37.5 + t * 11;
          const [x, y] = pol(r, a);
          const colour = t < 0.4 ? "#f0abfc" : t < 0.75 ? "#a78bfa" : "#6366f1";
          dots.push(<circle key={`${arm}-${i}`} cx={x} cy={y} r={fx(1.9 - t * 1.3)} fill={colour} opacity={fx(1 - t * 0.55)} className={i % 2 ? FINE : undefined} />);
        }
      }
      return (
        <>
          <circle cx={50} cy={50} r={38} fill="none" stroke="#c4b5fd" strokeOpacity={0.5} strokeWidth={k.sw(1.4)} />
          <g className={s.spin} style={tm(22)}>{dots}</g>
          <Sparkle x={86} y={22} r={2.6} fill="#ffffff" />
          <Sparkle x={14} y={80} r={2} fill="#f5d0fe" dl={1.2} />
        </>
      );
    },
  },

  // ─── Nature ─────────────────────────────────────────────────────────────
  "sakura-petals": {
    glow: "rgba(244, 114, 182, 0.45)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#f9a8d4" strokeOpacity={0.45} strokeWidth={k.sw(1.2)} />
        <path d="M4 34 C14 26 22 22 30 12 C34 8 40 5 46 4" fill="none" stroke="#6b3a2e" strokeWidth={k.sw(1.8)} strokeLinecap="round" />
        <path d="M22 22 C20 16 22 12 26 9" fill="none" stroke="#6b3a2e" strokeWidth={1.1} strokeLinecap="round" className={FINE} />
        <g className={s.sway} style={tm(4.2, 0, { "--sw": "3deg" })}>
          <Flower5 x={30} y={12} r={5.2} petal="#fbcfe8" center="#f472b6" rot={12} />
          <Flower5 x={14} y={27} r={4.2} petal="#f9a8d4" center="#be185d" rot={-20} />
          <g className={FINE}>
            <Flower5 x={44} y={4.6} r={3.4} petal="#fce7f3" center="#f472b6" rot={40} />
            <circle cx={25} cy={8.5} r={1.4} fill="#f472b6" />
          </g>
        </g>
        {[
          { x: 70, y: 10, dl: 0 },
          { x: 84, y: 30, dl: 1.4 },
          { x: 58, y: 4, dl: 2.6 },
          { x: 90, y: 52, dl: 3.4 },
        ].map((p, i) => (
          <g key={i} transform={`translate(${p.x} ${p.y})`} className={i > 1 ? FINE : undefined}>
            <path d={petalPath(4.6, 2.8, 1)} fill={i % 2 ? "#fbcfe8" : "#f9a8d4"} className={s.fall} style={tm(4.6, p.dl, { "--fy": "26px", "--fx": "-8px" })} />
          </g>
        ))}
      </>
    ),
  },
  "leaf-sylph": {
    glow: "rgba(77, 239, 119, 0.5)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#4def77" strokeOpacity={0.35} strokeWidth={k.sw(1)} strokeDasharray="5 3" />
        <path d="M10 60 C6 44 10 28 22 16" fill="none" stroke="#166534" strokeWidth={k.sw(1.4)} strokeLinecap="round" />
        {[
          { x: 9, y: 52, r: -70, c: "#4def77" },
          { x: 10, y: 38, r: -40, c: "#86efac" },
          { x: 16, y: 25, r: -20, c: "#22c55e" },
          { x: 22, y: 16, r: 10, c: "#4def77" },
        ].map((l, i) => (
          <g key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.r})`}>
            <g className={s.sway} style={tm(3 + i * 0.4, i * 0.3, { "--sw": "9deg" })}>
              <path d={leafPath(10, 4.2)} fill={l.c} />
              <path d="M0 0 L0 -9" stroke="#14532d" strokeWidth={0.5} opacity={0.6} className={FINE} />
            </g>
          </g>
        ))}
        <g transform="translate(84 72) rotate(130)">
          <g className={s.sway} style={tm(3.6, 0.6, { "--sw": "8deg" })}>
            <path d={leafPath(11, 4.6)} fill="#a7f3d0" />
          </g>
        </g>
        {[
          { x: 78, y: 30, dl: 0 },
          { x: 88, y: 46, dl: 1.2 },
          { x: 70, y: 16, dl: 2.2 },
        ].map((m, i) => (
          <circle key={i} cx={m.x} cy={m.y} r={1.5} fill="#bbf7d0" className={s.rise} style={tm(3.4, m.dl, { "--ry": "14px", "--rx": "3px" })} />
        ))}
      </>
    ),
  },
  "autumn-maple": {
    glow: "rgba(234, 88, 12, 0.45)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("l")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#dc2626" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#c2410c" strokeOpacity={0.45} strokeWidth={k.sw(1.2)} strokeDasharray="10 4" />
        {[
          { a: -128, s: 1.25, r: -20, c: `url(#${k.id("l")})` },
          { a: -60, s: 0.95, r: 30, c: "#ea580c" },
          { a: 40, s: 1.05, r: 150, c: "#f59e0b" },
          { a: 160, s: 0.85, r: -150, c: "#b91c1c" },
        ].map((l, i) => {
          const [x, y] = pol(41, l.a);
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${l.r}) scale(${l.s})`} className={i > 2 ? FINE : undefined}>
              <g className={s.sway} style={tm(3.2 + i * 0.5, i * 0.4, { "--sw": "10deg" })}>
                <path d={MAPLE_PATH} fill={l.c} stroke="#7c2d12" strokeWidth={0.35} strokeLinejoin="round" />
                <path d="M0 6 L0 9" stroke="#7c2d12" strokeWidth={0.6} strokeLinecap="round" />
              </g>
            </g>
          );
        })}
        {[
          { x: 70, y: 6, dl: 0.4 },
          { x: 30, y: 2, dl: 2.4 },
        ].map((p, i) => (
          <g key={i} transform={`translate(${p.x} ${p.y}) scale(0.6)`}>
            <path d={MAPLE_PATH} fill={i ? "#fbbf24" : "#ea580c"} className={s.fall} style={tm(5, p.dl, { "--fy": "40px", "--fx": "10px", "--fr": "320deg" })} />
          </g>
        ))}
      </>
    ),
  },
  "lotus-bloom": {
    glow: "rgba(249, 168, 212, 0.5)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("p")} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#fce7f3" />
            <stop offset="100%" stopColor="#f472b6" />
          </linearGradient>
          <linearGradient id={k.id("q")} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#fdf2f8" />
            <stop offset="100%" stopColor="#f9a8d4" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#f9a8d4" strokeOpacity={0.4} strokeWidth={k.sw(1)} />
        <g className={FINE} opacity={0.6}>
          <ellipse cx={50} cy={96} rx={30} ry={2.6} fill="none" stroke="#5eead4" strokeWidth={0.6} className={s.pulse} style={tm(3.6)} />
          <ellipse cx={50} cy={96} rx={20} ry={1.6} fill="none" stroke="#99f6e4" strokeWidth={0.5} className={s.pulse} style={tm(3.6, 1.2)} />
        </g>
        <g transform="translate(50 95)">
          <g className={s.breathe} style={tm(4.6)}>
            {[-62, -34, 34, 62].map((a) => (
              <path key={a} d={petalPath(19, 6.4)} fill={`url(#${k.id("q")})`} stroke="#f9a8d4" strokeWidth={0.4} transform={`rotate(${a})`} />
            ))}
            {[-18, 0, 18].map((a) => (
              <path key={a} d={petalPath(22, 6.6)} fill={`url(#${k.id("p")})`} stroke="#ec4899" strokeWidth={0.4} transform={`rotate(${a})`} />
            ))}
            <ellipse cx={0} cy={-2} rx={5} ry={2} fill="#fde68a" className={FINE} />
          </g>
        </g>
        <Sparkle x={22} y={70} r={2} fill="#fde68a" />
        <Sparkle x={80} y={66} r={2.4} fill="#fbcfe8" dl={1.3} />
      </>
    ),
  },
  "vine-wreath": {
    glow: "rgba(34, 197, 94, 0.4)",
    render: (k) => {
      const leaves = around(18);
      return (
        <>
          <path d={polarWave(39.5, 1.2, 9)} fill="none" stroke="#15803d" strokeWidth={k.sw(1.6)} />
          <path d={polarWave(39.5, 1.2, 9, 180)} fill="none" stroke="#166534" strokeWidth={k.sw(1)} opacity={0.7} className={FINE} />
          {leaves.map((a, i) => {
            const out = i % 2 === 0;
            const [x, y] = pol(out ? 41 : 38, a);
            return (
              <g key={a} transform={`translate(${x} ${y}) rotate(${fx(a + (out ? 90 + 40 : -90 - 40))})`} className={i % 3 === 2 ? FINE : undefined}>
                <g className={s.sway} style={tm(3.4, i * 0.21, { "--sw": "6deg" })}>
                  <path d={leafPath(7, 3)} fill={i % 2 ? "#4ade80" : "#22c55e"} />
                </g>
              </g>
            );
          })}
          {[-100, 20, 140].map((a, i) => {
            const [x, y] = pol(41.5, a);
            return (
              <g key={a} className={i ? FINE : undefined}>
                <circle cx={x} cy={y} r={2} fill="#f9a8d4" className={s.beat} style={tm(3.2, i)} />
                <circle cx={x} cy={y} r={0.8} fill="#fdf2f8" />
              </g>
            );
          })}
        </>
      );
    },
  },
  "butterfly-duet": {
    glow: "rgba(96, 165, 250, 0.45)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#bfdbfe" strokeOpacity={0.35} strokeWidth={k.sw(1)} strokeDasharray="0.8 2.6" strokeLinecap="round" />
        <g transform="rotate(-18 50 50)">
          <g className={s.oscX} style={tm(3.4, 0, { "--ax": "44px" })}>
            <g className={s.oscY} style={tm(3.4, -1.7, { "--ay": "26px" })}>
              <g transform="translate(50 50)">
                <Butterfly a="#60a5fa" b="#a5f3fc" body="#1e3a8a" />
              </g>
            </g>
          </g>
        </g>
        <g transform="rotate(24 50 50)" className={FINE}>
          <g className={s.oscX} style={tm(4.2, -2, { "--ax": "42px" })}>
            <g className={s.oscY} style={tm(4.2, -4.1, { "--ay": "20px" })}>
              <g transform="translate(50 50) scale(0.8)">
                <Butterfly a="#f0abfc" b="#fbcfe8" body="#701a75" />
              </g>
            </g>
          </g>
        </g>
      </>
    ),
  },
  "sunflower-halo": {
    glow: "rgba(250, 204, 21, 0.45)",
    render: (k) => {
      const petals = around(k.compact ? 14 : 24);
      return (
        <>
          <defs>
            <linearGradient id={k.id("p")} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#ca8a04" />
              <stop offset="100%" stopColor="#fde047" />
            </linearGradient>
          </defs>
          <g className={s.spin} style={tm(70)}>
            {petals.map((a, i) => {
              const [x, y] = pol(37.5, a);
              return (
                <path key={a} d={petalPath(i % 2 ? 9 : 11, 3.4)} fill={`url(#${k.id("p")})`} stroke="#a16207" strokeWidth={0.3} transform={`translate(${x} ${y}) rotate(${fx(a + 90)})`} />
              );
            })}
          </g>
          <circle cx={50} cy={50} r={37.4} fill="none" stroke="#78350f" strokeWidth={k.sw(2.4)} strokeDasharray="0.9 1.3" />
        </>
      );
    },
  },
  "mushroom-friends": {
    glow: "rgba(239, 68, 68, 0.35)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#fca5a5" strokeOpacity={0.35} strokeWidth={k.sw(1)} />
        <g transform="translate(18 92)">
          <g className={s.sway} style={tm(3.4, 0, { "--sw": "4deg" })}>
            <path d="M-3 0 Q-3.6 -8 -2 -11 L2 -11 Q3.6 -8 3 0Z" fill="#fef3c7" stroke="#d6b98c" strokeWidth={0.4} />
            <path d="M-11 -10 Q-10 -22 0 -22 Q10 -22 11 -10 Q0 -12.5 -11 -10Z" fill="#ef4444" stroke="#991b1b" strokeWidth={0.5} />
            <circle cx={-5} cy={-16} r={1.8} fill="#fff7ed" />
            <circle cx={3} cy={-18.5} r={1.4} fill="#fff7ed" />
            <circle cx={6.5} cy={-13.5} r={1.1} fill="#fff7ed" className={FINE} />
          </g>
        </g>
        <g transform="translate(83 93)" className={FINE}>
          <g className={s.sway} style={tm(2.8, 0.6, { "--sw": "6deg" })}>
            <path d="M-2 0 Q-2.4 -5 -1.4 -7 L1.4 -7 Q2.4 -5 2 0Z" fill="#fef3c7" />
            <path d="M-7 -6.4 Q-6 -14 0 -14 Q6 -14 7 -6.4 Q0 -8 -7 -6.4Z" fill="#f97316" />
            <circle cx={-2} cy={-10} r={1.1} fill="#fff7ed" />
            <circle cx={2.6} cy={-11.5} r={0.9} fill="#fff7ed" />
          </g>
        </g>
        <path d="M6 96 q2 -5 3 0 q2 -6 3 0 M26 97 q2 -4 3 0" stroke="#4ade80" strokeWidth={0.9} fill="none" strokeLinecap="round" className={FINE} />
        <Sparkle x={30} y={72} r={1.8} fill="#fef9c3" />
        <Sparkle x={74} y={78} r={1.6} fill="#fef9c3" dl={1.2} />
      </>
    ),
  },

  // ─── Elemental ──────────────────────────────────────────────────────────
  "solar-flare": {
    glow: "rgba(245, 158, 11, 0.65)",
    glowSize: 2.2,
    render: (k) => {
      const rays = around(k.compact ? 10 : 16);
      return (
        <>
          <defs>
            <linearGradient id={k.id("s")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
          </defs>
          <g className={s.spin} style={tm(26)}>
            {rays.map((a, i) => (
              <path key={a} d={`M-2.1 0 L0 ${i % 2 ? -7 : -10} L2.1 0Z`} fill={i % 2 ? "#fbbf24" : "#fde047"} transform={`translate(${pol(39.5, a).join(" ")}) rotate(${fx(a + 90)})`} />
            ))}
          </g>
          <circle cx={50} cy={50} r={38.6} fill="none" stroke={`url(#${k.id("s")})`} strokeWidth={k.sw(2.6)} />
          <g className={cx(s.pulse, FINE)} style={tm(2.4)}>
            <circle cx={50} cy={50} r={42} fill="none" stroke="#fde68a" strokeOpacity={0.4} strokeWidth={0.8} />
          </g>
        </>
      );
    },
  },
  "void-flame": {
    glow: "rgba(124, 58, 237, 0.7)",
    glowSize: 2.4,
    render: (k) => {
      const tongues = [-160, -135, -112, -90, -68, -45, -20];
      return (
        <>
          <defs>
            <linearGradient id={k.id("f")} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#2e1065" />
              <stop offset="55%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#e9d5ff" />
            </linearGradient>
          </defs>
          {tongues.map((a, i) => {
            const [x, y] = pol(37, a);
            const h = i === 3 ? 17 : i % 2 ? 10 : 13;
            return (
              <g key={a} transform={`translate(${x} ${y}) rotate(${fx(a + 90)})`} className={i === 0 || i === 6 ? FINE : undefined}>
                <path d={flamePath(7, h)} fill={`url(#${k.id("f")})`} className={s.flame} style={tm(1.1 + (i % 3) * 0.25, i * 0.17)} />
                <path d={flamePath(3, h * 0.55)} fill="#f5d0fe" opacity={0.7} className={cx(s.flame, FINE)} style={tm(0.9 + (i % 2) * 0.2, i * 0.11)} />
              </g>
            );
          })}
          <circle cx={50} cy={50} r={38.4} fill="none" stroke="#4c1d95" strokeWidth={k.sw(2.2)} className={s.pulse} style={tm(2.8)} />
        </>
      );
    },
  },
  "frost-crystal": {
    glow: "rgba(186, 230, 253, 0.6)",
    render: (k) => {
      const spikes = around(28);
      return (
        <>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke="#bae6fd" strokeWidth={k.sw(1.6)} />
          <g className={FINE}>
            {spikes.map((a, i) => {
              const [x, y] = pol(39.2, a);
              return <path key={a} d={`M-0.9 0 L0 ${i % 3 === 0 ? -4.2 : -2.2} L0.9 0Z`} fill="#e0f2fe" opacity={0.9} transform={`translate(${x} ${y}) rotate(${fx(a + 90)})`} />;
            })}
          </g>
          {[
            { a: -90, r: 6.4 },
            { a: 150, r: 4.6 },
            { a: 30, r: 5.2 },
          ].map((f, i) => (
            <g key={i} transform={`translate(${pol(45, f.a).join(" ")})`}>
              <g className={s.spinLocal} style={tm(14 + i * 4)}>
                <Snowflake r={f.r} stroke={i ? "#e0f2fe" : "#ffffff"} w={k.sw(0.8)} />
              </g>
            </g>
          ))}
          <Sparkle x={20} y={20} r={2} fill="#ffffff" />
          <Sparkle x={84} y={84} r={2.2} fill="#e0f2fe" dl={1} />
        </>
      );
    },
  },
  "lightning-arc": {
    glow: "rgba(56, 189, 248, 0.75)",
    glowSize: 2.4,
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#38bdf8" strokeOpacity={0.55} strokeWidth={k.sw(1.4)} />
        {[
          { d: "M18 16 L26 13 L23 21 L31 18 L28 26", c: "#fde047", dl: 0 },
          { d: "M84 80 L76 84 L79 76 L70 80 L73 72", c: "#7dd3fc", dl: 1.1 },
          { d: "M90 30 L84 36 L90 38 L83 46", c: "#e0f2fe", dl: 2.2 },
          { d: "M10 64 L16 60 L14 68 L20 66", c: "#fde047", dl: 1.6 },
        ].map((b, i) => (
          <path key={i} d={b.d} fill="none" stroke={b.c} strokeWidth={k.sw(1.5)} strokeLinecap="round" strokeLinejoin="round" className={cx(s.strike, i > 1 && FINE)} style={tm(3.2, b.dl)} />
        ))}
        <g className={s.spin} style={tm(6)}>
          <path d={arcPath(38.5, -90, -40)} fill="none" stroke="#e0f2fe" strokeWidth={k.sw(1.8)} strokeLinecap="round" opacity={0.9} />
        </g>
      </>
    ),
  },
  "inferno-ring": {
    glow: "rgba(239, 68, 68, 0.65)",
    glowSize: 2.4,
    render: (k) => {
      const tongues = around(k.compact ? 12 : 20);
      return (
        <>
          <defs>
            <linearGradient id={k.id("f")} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#b91c1c" />
              <stop offset="55%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#fde047" />
            </linearGradient>
          </defs>
          {tongues.map((a, i) => (
            <g key={a} transform={`translate(${pol(37.5, a).join(" ")}) rotate(${fx(a + 90)})`}>
              <path d={flamePath(6, i % 2 ? 9 : 12.5)} fill={`url(#${k.id("f")})`} className={s.flame} style={tm(0.9 + (i % 4) * 0.18, i * 0.13)} />
            </g>
          ))}
          <circle cx={50} cy={50} r={37.6} fill="none" stroke="#fdba74" strokeWidth={k.sw(1.4)} />
        </>
      );
    },
  },
  "tidal-ring": {
    glow: "rgba(14, 165, 233, 0.55)",
    render: (k) => (
      <>
        <g className={s.spin} style={tm(14)}>
          <path d={polarWave(39.5, 2.4, 9)} fill="none" stroke="#0ea5e9" strokeWidth={k.sw(1.8)} strokeLinejoin="round" />
        </g>
        <g className={cx(s.spinRev, FINE)} style={tm(20)}>
          <path d={polarWave(42.5, 1.6, 12, 90)} fill="none" stroke="#a5f3fc" strokeOpacity={0.7} strokeWidth={0.9} />
        </g>
        {[
          { x: 82, y: 70, dl: 0 },
          { x: 16, y: 74, dl: 1.4 },
          { x: 88, y: 50, dl: 2.4 },
        ].map((b, i) => (
          <circle key={i} cx={b.x} cy={b.y} r={i ? 1.6 : 2.2} fill="none" stroke="#e0f2fe" strokeWidth={0.6} className={cx(s.rise, i > 1 && FINE)} style={tm(3.6, b.dl, { "--ry": "18px" })} />
        ))}
      </>
    ),
  },
  "storm-cloud": {
    glow: "rgba(148, 163, 184, 0.45)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("c")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#94a3b8" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#64748b" strokeOpacity={0.5} strokeWidth={k.sw(1.2)} />
        <g className={s.float} style={tm(5)}>
          <g fill={`url(#${k.id("c")})`}>
            <circle cx={38} cy={12} r={7} />
            <circle cx={50} cy={7} r={9} />
            <circle cx={63} cy={11} r={7.5} />
            <circle cx={72} cy={15} r={5} />
            <rect x={31} y={11} width={46} height={9} rx={4.5} />
          </g>
          <path d="M42 6 Q50 1 58 5" stroke="#cbd5e1" strokeWidth={0.8} fill="none" opacity={0.7} className={FINE} />
        </g>
        <path d="M56 20 L50 30 L56 30 L48 42" fill="none" stroke="#fde047" strokeWidth={k.sw(1.6)} strokeLinejoin="round" strokeLinecap="round" className={s.strike} style={tm(3.6)} />
        <g className={FINE}>
          {[34, 40, 66, 72].map((x, i) => (
            <line key={x} x1={x} y1={21} x2={x - 1.5} y2={25} stroke="#93c5fd" strokeWidth={0.8} strokeLinecap="round" className={s.fall} style={tm(1.1, i * 0.27, { "--fy": "10px", "--fx": "-2px", "--fr": "0deg" })} />
          ))}
        </g>
      </>
    ),
  },
  "wind-spiral": {
    glow: "rgba(153, 246, 228, 0.5)",
    render: (k) => (
      <>
        <g className={s.spin} style={tm(5)}>
          <path d={arcPath(41, -80, 20)} fill="none" stroke="#ccfbf1" strokeWidth={k.sw(1.6)} strokeLinecap="round" />
          <path d={arcPath(44.5, 100, 190)} fill="none" stroke="#99f6e4" strokeWidth={k.sw(1.2)} strokeLinecap="round" />
          <path d={arcPath(38, 200, 260)} fill="none" stroke="#ffffff" strokeOpacity={0.7} strokeWidth={0.8} strokeLinecap="round" className={FINE} />
          <g transform={`translate(${pol(41, 20).join(" ")}) rotate(110)`}>
            <path d={leafPath(6, 2.6)} fill="#5eead4" />
          </g>
          <g transform={`translate(${pol(44.5, 190).join(" ")}) rotate(280)`} className={FINE}>
            <path d={leafPath(5, 2.2)} fill="#a7f3d0" />
          </g>
        </g>
        <g className={cx(s.spinRev, FINE)} style={tm(9)}>
          <path d={arcPath(47, 10, 70)} fill="none" stroke="#ccfbf1" strokeOpacity={0.6} strokeWidth={0.7} strokeLinecap="round" />
          <path d={arcPath(47, 190, 240)} fill="none" stroke="#ccfbf1" strokeOpacity={0.6} strokeWidth={0.7} strokeLinecap="round" />
        </g>
        <circle cx={50} cy={50} r={37.8} fill="none" stroke="#5eead4" strokeOpacity={0.35} strokeWidth={k.sw(1)} />
      </>
    ),
  },

  // ─── Arcane ─────────────────────────────────────────────────────────────
  "rune-circle": {
    glow: "rgba(167, 139, 250, 0.7)",
    glowSize: 2,
    render: (k) => {
      const outer = around(k.compact ? 8 : 14);
      const inner = around(10, -72);
      return (
        <>
          <circle cx={50} cy={50} r={44} fill="none" stroke="#a78bfa" strokeOpacity={0.6} strokeWidth={k.sw(0.8)} />
          <circle cx={50} cy={50} r={48.6} fill="none" stroke="#a78bfa" strokeOpacity={0.35} strokeWidth={0.5} className={FINE} />
          <g className={s.spin} style={tm(30)}>
            {outer.map((a, i) => (
              <g key={a} transform={`translate(${pol(46.3, a).join(" ")}) rotate(${fx(a + 90)}) scale(0.34)`}>
                <path d={RUNE_GLYPHS[i % RUNE_GLYPHS.length]} fill="none" stroke="#c4b5fd" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
              </g>
            ))}
          </g>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke="#67e8f9" strokeWidth={k.sw(1)} strokeOpacity={0.7} />
          <g className={cx(s.spinRev, FINE)} style={tm(22)}>
            {inner.map((a, i) => (
              <g key={a} transform={`translate(${pol(41.2, a).join(" ")}) rotate(${fx(a + 90)}) scale(0.24)`}>
                <path d={RUNE_GLYPHS[(i + 3) % RUNE_GLYPHS.length]} fill="none" stroke="#67e8f9" strokeWidth={2.8} strokeLinecap="round" />
              </g>
            ))}
          </g>
        </>
      );
    },
  },
  "arcane-sigil": {
    glow: "rgba(217, 70, 239, 0.65)",
    glowSize: 2,
    render: (k) => {
      const tri = (rot: number) => around(3, rot).map((a) => pol(46, a).join(",")).join(" ");
      const verts = around(6, -90).map((a) => pol(46, a));
      return (
        <>
          <g className={s.spin} style={tm(36)}>
            <circle cx={50} cy={50} r={46} fill="none" stroke="#f0abfc" strokeOpacity={0.7} strokeWidth={k.sw(0.8)} />
            <polygon points={tri(-90)} fill="none" stroke="#d946ef" strokeWidth={k.sw(0.9)} strokeLinejoin="round" />
            <polygon points={tri(90)} fill="none" stroke="#d946ef" strokeWidth={k.sw(0.9)} strokeLinejoin="round" />
            {verts.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={1.7} fill="#f5d0fe" className={s.blink} style={tm(2, i * 0.33)} />
            ))}
          </g>
          <g className={s.spinRev} style={tm(18)}>
            <circle cx={50} cy={50} r={39.5} fill="none" stroke="#f5d0fe" strokeWidth={k.sw(1)} strokeDasharray="1 2.6 6 2.6" />
          </g>
        </>
      );
    },
  },
  "crystal-prism": {
    glow: "rgba(96, 165, 250, 0.55)",
    render: (k) => {
      const shards = around(k.compact ? 4 : 6, -90);
      return (
        <>
          <defs>
            <linearGradient id={k.id("r")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e0f2fe" stopOpacity={0.9} />
              <stop offset="50%" stopColor="#60a5fa" stopOpacity={0.7} />
              <stop offset="100%" stopColor="#c4b5fd" stopOpacity={0.9} />
            </linearGradient>
          </defs>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke={`url(#${k.id("r")})`} strokeWidth={k.sw(2)} />
          <g className={s.spin} style={tm(28)}>
            {shards.map((a, i) => (
              <g key={a} transform={`translate(${pol(44, a).join(" ")}) rotate(${fx(a + 90)})`}>
                <g className={s.float} style={tm(3, i * 0.5)}>
                  <path d="M0 -7 L3 -2 L2 5 L-2 5 L-3 -2Z" fill="#bae6fd" stroke="#60a5fa" strokeWidth={0.4} />
                  <path d="M0 -7 L3 -2 L0 0Z" fill="#ffffff" opacity={0.85} />
                  <path d="M0 0 L2 5 L-2 5Z" fill="#93c5fd" opacity={0.7} />
                </g>
              </g>
            ))}
          </g>
          <g className={FINE}>
            {["#f87171", "#facc15", "#4ade80", "#60a5fa", "#c084fc"].map((c, i) => (
              <circle key={c} cx={pol(38.5, 210 + i * 6)[0]} cy={pol(38.5, 210 + i * 6)[1]} r={0.9} fill={c} className={s.blink} style={tm(2.6, i * 0.2)} />
            ))}
          </g>
        </>
      );
    },
  },
  "gilded-laurel": {
    glow: "rgba(202, 138, 4, 0.55)",
    render: (k) => {
      const leaves = around(k.compact ? 6 : 9, 110, 140);
      const goldLeaf = `url(#${k.id("g")})`;
      const side = (mirror: boolean) =>
        leaves.map((a, i) => {
          const ang = mirror ? 180 - a : a;
          const [x, y] = pol(41.5, ang);
          const tilt = mirror ? ang - 90 - 35 : ang + 90 + 35;
          return (
            <g key={`${mirror}-${a}`} transform={`translate(${x} ${y}) rotate(${fx(tilt)})`}>
              <path d={leafPath(8.4 - i * 0.25, 3)} fill={goldLeaf} stroke="#854d0e" strokeWidth={0.35} />
            </g>
          );
        });
      return (
        <>
          <defs>
            <linearGradient id={k.id("g")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#eab308" />
              <stop offset="100%" stopColor="#a16207" />
            </linearGradient>
          </defs>
          <circle cx={50} cy={50} r={38.6} fill="none" stroke="#eab308" strokeOpacity={0.5} strokeWidth={k.sw(1)} />
          <path d={arcPath(41.5, 110, 250)} fill="none" stroke="#a16207" strokeWidth={k.sw(1)} />
          <path d={arcPath(41.5, -70, 70)} fill="none" stroke="#a16207" strokeWidth={k.sw(1)} />
          <g className={s.pulse} style={tm(4)}>
            {side(false)}
            {side(true)}
          </g>
          <g transform="translate(50 92)">
            <path d="M-6 -2 L0 1 L6 -2 L5 4 L0 2 L-5 4Z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth={0.4} />
          </g>
          <Sparkle x={24} y={18} r={2.2} fill="#fef9c3" />
          <Sparkle x={76} y={18} r={2.2} fill="#fef9c3" dl={1.2} />
        </>
      );
    },
  },
  "demon-horns": {
    glow: "rgba(220, 38, 38, 0.55)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("h")} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#1c0a0a" />
            <stop offset="60%" stopColor="#7f1d1d" />
            <stop offset="100%" stopColor="#f87171" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#991b1b" strokeOpacity={0.6} strokeWidth={k.sw(1.4)} className={s.pulse} style={tm(3)} />
        <g className={s.float} style={tm(4.4)}>
          <path d="M26 22 C20 14 16 6 20 -1 C21 6 26 10 33 14 Z" fill={`url(#${k.id("h")})`} stroke="#450a0a" strokeWidth={0.5} />
          <path d="M74 22 C80 14 84 6 80 -1 C79 6 74 10 67 14 Z" fill={`url(#${k.id("h")})`} stroke="#450a0a" strokeWidth={0.5} />
          <g stroke="#fca5a5" strokeWidth={0.4} opacity={0.5} className={FINE}>
            <path d="M23 15 L28 12 M21 10 L25 8 M77 15 L72 12 M79 10 L75 8" />
          </g>
        </g>
        {[
          { x: 30, y: 26, dl: 0 },
          { x: 70, y: 26, dl: 1.3 },
          { x: 50, y: 10, dl: 2.2 },
        ].map((e, i) => (
          <circle key={i} cx={e.x} cy={e.y} r={1.1} fill="#fb923c" className={cx(s.rise, i > 1 && FINE)} style={tm(2.6, e.dl, { "--ry": "14px" })} />
        ))}
      </>
    ),
  },
  "dragon-wings": {
    glow: "rgba(45, 212, 191, 0.45)",
    render: (k) => {
      const wing = "M0 0 C-6 -10 -16 -16 -27 -14 C-23 -10 -24 -6 -26 -3 C-21 -4 -19 -1 -21 3 C-16 1 -13 3 -13 7 C-9 4 -5 4 -2 6Z";
      const ribs = "M0 0 L-27 -14 M0 0 L-26 -3 M0 0 L-21 3 M0 0 L-13 7";
      return (
        <>
          <defs>
            <linearGradient id={k.id("w")} x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f766e" />
              <stop offset="100%" stopColor="#5eead4" />
            </linearGradient>
          </defs>
          <g transform="translate(16 44)">
            <g className={s.wingL} style={tm(2.6)}>
              <path d={wing} fill={`url(#${k.id("w")})`} stroke="#134e4a" strokeWidth={0.6} opacity={0.95} />
              <path d={ribs} stroke="#99f6e4" strokeWidth={0.5} opacity={0.6} className={FINE} />
            </g>
          </g>
          <g transform="translate(84 44) scale(-1 1)">
            <g className={s.wingL} style={tm(2.6)}>
              <path d={wing} fill={`url(#${k.id("w")})`} stroke="#134e4a" strokeWidth={0.6} opacity={0.95} />
              <path d={ribs} stroke="#99f6e4" strokeWidth={0.5} opacity={0.6} className={FINE} />
            </g>
          </g>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke="#2dd4bf" strokeWidth={k.sw(1.4)} strokeDasharray="3 1.6" />
        </>
      );
    },
  },
  "shadow-monarch": {
    glow: "rgba(124, 58, 237, 0.75)",
    glowSize: 2.8,
    render: (k) => (
      <>
        <defs>
          <radialGradient id={k.id("a")} cx="50%" cy="50%" r="50%">
            <stop offset="68%" stopColor="#1e1b4b" stopOpacity={0.9} />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity={0.1} />
          </radialGradient>
        </defs>
        <g className={s.pulse} style={tm(2.6)}>
          <path d={spikePath(37, 49, k.compact ? 12 : 20, "monarch")} fill={`url(#${k.id("a")})`} fillRule="evenodd" className={s.flicker} style={tm(3.2)} />
        </g>
        <circle cx={50} cy={50} r={37.4} fill="none" stroke="#a78bfa" strokeWidth={k.sw(1.2)} />
        <g className={s.float} style={tm(3.4)}>
          <path d="M37 13 L39 4 L44 9 L50 1 L56 9 L61 4 L63 13 Z" fill="#1e1b4b" stroke="#a78bfa" strokeWidth={0.7} strokeLinejoin="round" />
          <circle cx={50} cy={9.4} r={1.1} fill="#c4b5fd" className={s.blink} style={tm(1.8)} />
        </g>
        {[
          { x: 18, y: 72, dl: 0 },
          { x: 82, y: 70, dl: 1.2 },
          { x: 12, y: 40, dl: 2.1 },
        ].map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={1.6} fill="#7c3aed" opacity={0.85} className={cx(s.rise, i > 1 && FINE)} style={tm(3, p.dl, { "--ry": "20px" })} />
        ))}
      </>
    ),
  },

  // ─── Tech ───────────────────────────────────────────────────────────────
  "cyber-hud": {
    glow: "rgba(34, 211, 238, 0.65)",
    render: (k) => {
      const ticks = around(k.compact ? 12 : 36);
      return (
        <>
          <g className={s.spin} style={tm(16)}>
            <circle cx={50} cy={50} r={40} fill="none" stroke="#22d3ee" strokeWidth={k.sw(1.4)} strokeDasharray="18 6 4 6" />
          </g>
          <g className={cx(s.spinRev, FINE)} style={tm(24)}>
            {ticks.map((a, i) => {
              const [x1, y1] = pol(43.5, a);
              const [x2, y2] = pol(i % 3 === 0 ? 46.5 : 45, a);
              return <line key={a} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#67e8f9" strokeWidth={0.5} opacity={0.8} />;
            })}
          </g>
          <g className={s.spin} style={tm(2.4)}>
            <path d={arcPath(37.6, -90, -60)} fill="none" stroke="#e0f2fe" strokeWidth={k.sw(1.6)} strokeLinecap="round" />
          </g>
          <g className={s.pulse} style={tm(2)}>
            <path d="M8 18 L8 8 L18 8 M82 8 L92 8 L92 18 M8 82 L8 92 L18 92 M82 92 L92 92 L92 82" fill="none" stroke="#40bafb" strokeWidth={k.sw(1.4)} strokeLinecap="square" />
          </g>
          <text x={92} y={98} fontSize={3.6} fill="#67e8f9" textAnchor="end" fontFamily="ui-monospace, monospace" className={cx(s.blink, FINE)} style={tm(1.2)}>SYNC</text>
        </>
      );
    },
  },
  "glitch-frame": {
    glow: "rgba(240, 84, 123, 0.5)",
    render: (k) => (
      <>
        <g className={s.glitch} style={tm(2.2)}>
          <circle cx={48.6} cy={50} r={39} fill="none" stroke="#22d3ee" strokeWidth={k.sw(1.6)} strokeDasharray="26 6 4 8" opacity={0.9} />
          <circle cx={51.4} cy={50} r={39} fill="none" stroke="#f0547b" strokeWidth={k.sw(1.6)} strokeDasharray="18 10 8 6" opacity={0.9} />
        </g>
        {[
          { x: 6, y: 26, w: 14, dl: 0 },
          { x: 76, y: 62, w: 18, dl: 0.9 },
          { x: 64, y: 12, w: 10, dl: 1.7 },
          { x: 14, y: 82, w: 12, dl: 2.3 },
        ].map((b, i) => (
          <rect key={i} x={b.x} y={b.y} width={b.w} height={i % 2 ? 2 : 1.4} fill={i % 2 ? "#f0547b" : "#22d3ee"} className={cx(s.glitchBar, i > 1 && FINE)} style={tm(2.6, b.dl)} />
        ))}
        <g className={FINE}>
          <rect x={14} y={49} width={72} height={0.8} fill="#ffffff" opacity={0.6} className={s.scan} style={tm(2.4)} />
        </g>
      </>
    ),
  },
  "radar-pulse": {
    glow: "rgba(74, 222, 128, 0.55)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("s")} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#4ade80" stopOpacity={0} />
            <stop offset="100%" stopColor="#4ade80" stopOpacity={0.55} />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={39} fill="none" stroke="#4ade80" strokeWidth={k.sw(1.2)} />
        <circle cx={50} cy={50} r={39} fill="none" stroke="#4ade80" strokeWidth={k.sw(1)} className={s.ping} style={tm(2.6)} />
        <circle cx={50} cy={50} r={39} fill="none" stroke="#bbf7d0" strokeWidth={0.6} className={cx(s.ping, FINE)} style={tm(2.6, 1.3)} />
        <g className={s.spin} style={tm(4)}>
          <path d={`M50 50 L${pol(48, -90).join(" ")} A48 48 0 0 1 ${pol(48, -50).join(" ")}Z`} fill={`url(#${k.id("s")})`} opacity={0.6} className={FINE} />
          <line x1={50} y1={50} x2={pol(48, -50)[0]} y2={pol(48, -50)[1]} stroke="#bbf7d0" strokeWidth={0.6} opacity={0.4} className={FINE} />
          <circle cx={pol(43, -52)[0]} cy={pol(43, -52)[1]} r={1.6} fill="#bbf7d0" />
        </g>
        {around(4, -45).map((a, i) => {
          const [x, y] = pol(44, a);
          return <line key={a} x1={x} y1={y} x2={pol(47.5, a)[0]} y2={pol(47.5, a)[1]} stroke="#4ade80" strokeWidth={0.8} className={i % 2 ? FINE : undefined} />;
        })}
      </>
    ),
  },
  "circuit-trace": {
    glow: "rgba(45, 212, 191, 0.55)",
    render: (k) => {
      const traces = [
        "M38 15 L34 9 L22 9",
        "M64 14 L68 7 L82 7 L86 3",
        "M84 38 L92 38 L96 32",
        "M84 64 L92 70 L92 84",
        "M60 86 L64 94 L80 94",
        "M30 84 L22 92 L8 92",
        "M15 60 L6 60 L3 54",
        "M16 36 L8 28 L8 18",
      ];
      const pads: Array<[number, number]> = [[22, 9], [86, 3], [96, 32], [92, 84], [80, 94], [8, 92], [3, 54], [8, 18]];
      return (
        <>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke="#2dd4bf" strokeWidth={k.sw(1.4)} />
          <g fill="none" stroke="#14b8a6" strokeWidth={k.sw(0.9)} strokeLinejoin="round">
            {traces.map((d, i) => (
              <path key={i} d={d} className={i % 2 ? FINE : undefined} />
            ))}
          </g>
          <g fill="none" stroke="#fde047" strokeWidth={k.sw(1.1)} strokeLinecap="round" strokeDasharray="3 21">
            {traces.map((d, i) => (
              <path key={i} d={d} className={cx(s.dashFlow, i % 2 === 1 && FINE)} style={tm(1.6, i * 0.2, { "--dash": "24" })} />
            ))}
          </g>
          {pads.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={1.5} fill="#0f2b2b" stroke="#5eead4" strokeWidth={0.6} className={i % 2 ? FINE : undefined} />
          ))}
        </>
      );
    },
  },
  hologram: {
    glow: "rgba(34, 211, 238, 0.7)",
    glowSize: 2.2,
    render: (k) => (
      <>
        <defs>
          <clipPath id={k.id("c")}>
            <circle cx={50} cy={50} r={36} />
          </clipPath>
        </defs>
        <g className={s.flicker} style={tm(3.4)}>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke="#22d3ee" strokeWidth={k.sw(1.2)} />
          <circle cx={50} cy={50} r={42} fill="none" stroke="#67e8f9" strokeWidth={0.6} strokeDasharray="1 2" className={FINE} />
          <circle cx={50} cy={50} r={46} fill="none" stroke="#a5f3fc" strokeOpacity={0.5} strokeWidth={0.5} className={FINE} />
        </g>
        <g clipPath={`url(#${k.id("c")})`} className={FINE}>
          <rect x={10} y={49} width={80} height={3} fill="#22d3ee" opacity={0.22} className={s.scan} style={tm(2.6)} />
        </g>
        <ellipse cx={50} cy={95} rx={16} ry={2.6} fill="none" stroke="#67e8f9" strokeWidth={k.sw(0.9)} className={s.pulse} style={tm(1.8)} />
        <g stroke="#22d3ee" strokeOpacity={0.35} strokeWidth={0.5} className={FINE}>
          <line x1={36} y1={95} x2={30} y2={80} />
          <line x1={64} y1={95} x2={70} y2={80} />
        </g>
      </>
    ),
  },
  "pixel-frame": {
    glow: "rgba(77, 239, 119, 0.5)",
    render: () => {
      const cells: Array<[number, number]> = [];
      const seen = new Set<string>();
      for (let i = 0; i < 72; i += 1) {
        const [x, y] = pol(39.5, (i / 72) * 360);
        const gx = Math.round(x / 3) * 3;
        const gy = Math.round(y / 3) * 3;
        const key = `${gx},${gy}`;
        if (!seen.has(key)) {
          seen.add(key);
          cells.push([gx, gy]);
        }
      }
      const heart = ["01100110", "11111111", "11111111", "01111110", "00111100", "00011000"];
      return (
        <>
          <g fill="#4def77">
            {cells.map(([x, y], i) => (
              <rect key={i} x={x - 1.4} y={y - 1.4} width={2.8} height={2.8} opacity={i % 5 === 0 ? 0.55 : 1} />
            ))}
          </g>
          <g transform="translate(38 0)" className={s.blink} style={tm(1.6)}>
            {heart.flatMap((row, ry) =>
              row.split("").map((c, rx) =>
                c === "1" ? <rect key={`${rx}-${ry}`} x={rx * 1.5} y={ry * 1.5} width={1.5} height={1.5} fill="#f472b6" /> : null
              )
            )}
          </g>
          <g transform="translate(76 80) scale(0.7)" className={cx(s.blink, FINE)} style={tm(1.6, 0.8)}>
            {heart.flatMap((row, ry) =>
              row.split("").map((c, rx) =>
                c === "1" ? <rect key={`${rx}-${ry}`} x={rx * 1.5} y={ry * 1.5} width={1.5} height={1.5} fill="#facc15" /> : null
              )
            )}
          </g>
        </>
      );
    },
  },
  "data-orbit": {
    glow: "rgba(129, 140, 248, 0.6)",
    render: (k) => (
      <>
        <defs>
          <path id={k.id("p1")} d="M50 7.5 A42.5 42.5 0 1 1 49.99 7.5" />
          <path id={k.id("p2")} d="M50 3 A47 47 0 1 1 49.99 3" />
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#818cf8" strokeWidth={k.sw(1.2)} />
        <g className={s.spin} style={tm(20)}>
          <text fontSize={4.4} fill="#a5b4fc" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" letterSpacing={1.4}>
            <textPath href={`#${k.id("p1")}`}>1 0 1 1 0 0 1 0 1 1 1 0 0 1 0 1 1 0 1 0 0 1 1 0</textPath>
          </text>
        </g>
        <g className={cx(s.spinRev, FINE)} style={tm(30)}>
          <text fontSize={3.4} fill="#22d3ee" fillOpacity={0.75} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" letterSpacing={2}>
            <textPath href={`#${k.id("p2")}`}>0x5F 0x3A 0xC1 0x7E 0x9B 0x02 0x44 0xD8 0x6F</textPath>
          </text>
        </g>
      </>
    ),
  },

  // ─── Cute ───────────────────────────────────────────────────────────────
  "cat-ears": {
    glow: "rgba(230, 83, 174, 0.45)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38} fill="none" stroke="#e653ae" strokeWidth={k.sw(1.4)} />
        <g transform="translate(26 26)">
          <g className={s.twitch} style={tm(4.6, 0, { "--tw": "-10deg" })}>
            <path d="M-8 4 L-6 -18 L10 -6 Z" fill="#2e1a36" stroke="#e653ae" strokeWidth={k.sw(1.2)} strokeLinejoin="round" />
            <path d="M-4.6 1 L-3.6 -11.5 L5 -4.8 Z" fill="#f9a8d4" className={FINE} />
          </g>
        </g>
        <g transform="translate(74 26)">
          <g className={s.twitch} style={tm(4.6, 2.1, { "--tw": "10deg" })}>
            <path d="M8 4 L6 -18 L-10 -6 Z" fill="#2e1a36" stroke="#e653ae" strokeWidth={k.sw(1.2)} strokeLinejoin="round" />
            <path d="M4.6 1 L3.6 -11.5 L-5 -4.8 Z" fill="#f9a8d4" className={FINE} />
          </g>
        </g>
        <g stroke="#f9a8d4" strokeWidth={0.6} strokeLinecap="round" opacity={0.7} className={FINE}>
          <path d="M4 52 L-2 50 M4 56 L-2 57 M96 52 L102 50 M96 56 L102 57" />
        </g>
      </>
    ),
  },
  "bunny-ears": {
    glow: "rgba(251, 207, 232, 0.5)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38} fill="none" stroke="#fbcfe8" strokeWidth={k.sw(1.2)} />
        <g transform="translate(38 16)">
          <g className={s.sway} style={tm(3.2, 0, { "--sw": "4deg" })}>
            <ellipse cx={0} cy={-11} rx={5.4} ry={13} fill="#fafaf9" stroke="#e7e5e4" strokeWidth={0.6} transform="rotate(-10)" />
            <ellipse cx={0} cy={-10} rx={2.6} ry={9.5} fill="#fbcfe8" transform="rotate(-10)" className={FINE} />
          </g>
        </g>
        <g transform="translate(62 17)">
          <g className={s.sway} style={tm(3.6, 0.8, { "--sw": "10deg" })}>
            <path d="M-4 0 C-6 -10 -2 -18 6 -22 C12 -24 16 -20 12 -16 C6 -12 5 -6 5 0Z" fill="#fafaf9" stroke="#e7e5e4" strokeWidth={0.6} />
            <path d="M-1 -2 C-2 -10 2 -16 7 -19 C10 -20 11 -18 9 -16 C5 -12 3 -7 3 -2Z" fill="#fbcfe8" className={FINE} />
          </g>
        </g>
        <Sparkle x={82} y={28} r={2} fill="#fbcfe8" />
      </>
    ),
  },
  "fox-ears": {
    glow: "rgba(234, 88, 12, 0.45)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38} fill="none" stroke="#fb923c" strokeWidth={k.sw(1.3)} />
        {[false, true].map((mirror) => (
          <g key={String(mirror)} transform={mirror ? "translate(74 25) scale(-1 1)" : "translate(26 25)"}>
            <g className={s.twitch} style={tm(5, mirror ? 2.4 : 0, { "--tw": "-8deg" })}>
              <path d="M-9 5 L-5 -19 L11 -5 Z" fill="#ea580c" stroke="#7c2d12" strokeWidth={0.6} strokeLinejoin="round" />
              <path d="M-5 -19 L-6.6 -10 L-2 -14Z" fill="#1c1917" />
              <path d="M-5.5 1.5 L-3.6 -11 L5.4 -4 Z" fill="#fff7ed" className={FINE} />
            </g>
          </g>
        ))}
        <g transform="translate(86 86)">
          <g className={s.sway} style={tm(2.8, 0, { "--sw": "10deg" })}>
            <path d="M0 0 C8 -2 14 -10 12 -20 C18 -12 18 0 8 6 C4 8 0 6 0 0Z" fill="#ea580c" stroke="#7c2d12" strokeWidth={0.5} />
            <path d="M12 -20 C16 -14 16 -8 14 -4 C12 -8 12 -14 12 -20Z" fill="#fff7ed" />
          </g>
        </g>
      </>
    ),
  },
  "bubble-pearl": {
    glow: "rgba(147, 197, 253, 0.45)",
    render: (k) => {
      const pearls = around(k.compact ? 18 : 30);
      return (
        <>
          <defs>
            <radialGradient id={k.id("p")} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#f5f3ff" />
              <stop offset="100%" stopColor="#c7d2fe" />
            </radialGradient>
            <linearGradient id={k.id("b")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#93c5fd" />
              <stop offset="50%" stopColor="#f5d0fe" />
              <stop offset="100%" stopColor="#99f6e4" />
            </linearGradient>
          </defs>
          {pearls.map((a) => {
            const [x, y] = pol(39, a);
            return <circle key={a} cx={x} cy={y} r={k.compact ? 2.4 : 2} fill={`url(#${k.id("p")})`} stroke="#a5b4fc" strokeWidth={0.2} />;
          })}
          {[
            { x: 14, y: 84, r: 5.4, dl: 0 },
            { x: 86, y: 80, r: 4.2, dl: 1.6 },
            { x: 90, y: 30, r: 3, dl: 0.8 },
            { x: 8, y: 40, r: 3.4, dl: 2.4 },
          ].map((b, i) => (
            <g key={i} className={cx(s.rise, i > 1 && FINE)} style={tm(4.4, b.dl, { "--ry": "22px", "--rx": i % 2 ? "-3px" : "3px" })}>
              <circle cx={b.x} cy={b.y} r={b.r} fill="rgba(224,242,254,0.18)" stroke={`url(#${k.id("b")})`} strokeWidth={0.8} />
              <path d={`M${b.x - b.r * 0.5} ${b.y - b.r * 0.3} A${b.r * 0.6} ${b.r * 0.6} 0 0 1 ${b.x - b.r * 0.1} ${b.y - b.r * 0.62}`} stroke="#ffffff" strokeWidth={0.6} fill="none" strokeLinecap="round" />
            </g>
          ))}
        </>
      );
    },
  },
  "heart-orbit": {
    glow: "rgba(251, 113, 133, 0.55)",
    render: (k) => {
      const hearts = around(k.compact ? 3 : 5);
      return (
        <>
          <circle cx={50} cy={50} r={38.5} fill="none" stroke="#fda4af" strokeOpacity={0.6} strokeWidth={k.sw(1)} strokeDasharray="0.6 2.4" strokeLinecap="round" />
          <g className={s.spin} style={tm(16)}>
            {hearts.map((a, i) => {
              const [x, y] = pol(43, a);
              return (
                <g key={a} transform={`translate(${x} ${y})`}>
                  <path d={heartPath(0, 0, i % 2 ? 5 : 6.6)} fill={i % 2 ? "#fecdd3" : "#fb7185"} stroke="#be123c" strokeWidth={0.35} className={s.beat} style={tm(1.4, i * 0.28)} />
                </g>
              );
            })}
          </g>
        </>
      );
    },
  },
  "candy-stars": {
    glow: "rgba(240, 171, 252, 0.5)",
    render: (k) => {
      const colours = ["#f0abfc", "#fde68a", "#a5f3fc", "#fda4af", "#bbf7d0", "#c4b5fd"];
      const stars = around(6, -80);
      const sprinkles = around(k.compact ? 8 : 16, -70);
      return (
        <>
          <g className={FINE}>
            {sprinkles.map((a, i) => {
              const [x, y] = pol(39, a);
              return <line key={a} x1={x - 1.2} y1={y} x2={x + 1.2} y2={y} stroke={colours[i % colours.length]} strokeWidth={1.2} strokeLinecap="round" transform={`rotate(${(i * 47) % 180} ${x} ${y})`} />;
            })}
          </g>
          <circle cx={50} cy={50} r={37.8} fill="none" stroke="#f5d0fe" strokeOpacity={0.6} strokeWidth={k.sw(1)} />
          {stars.map((a, i) => {
            const [x, y] = pol(44, a);
            return (
              <path key={a} d={starPath(x, y, i % 2 ? 4 : 5.2, i % 2 ? 1.9 : 2.4)} fill={colours[i % colours.length]} stroke="#ffffff" strokeWidth={0.6} strokeLinejoin="round" className={cx(s.pop, i > 3 && FINE)} style={tm(3.2, i * 0.5)} />
            );
          })}
        </>
      );
    },
  },
  "cloud-puff": {
    glow: "rgba(224, 231, 255, 0.55)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("c")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#c7d2fe" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#e0e7ff" strokeOpacity={0.6} strokeWidth={k.sw(1)} />
        <g className={s.float} style={tm(4.6)}>
          <g fill={`url(#${k.id("c")})`}>
            <circle cx={24} cy={88} r={9} />
            <circle cx={38} cy={92} r={10} />
            <circle cx={52} cy={94} r={9} />
            <circle cx={66} cy={92} r={10} />
            <circle cx={78} cy={87} r={8} />
            <rect x={18} y={88} width={66} height={10} rx={5} />
          </g>
          <path d="M28 86 Q34 82 40 85" stroke="#ffffff" strokeWidth={1} fill="none" strokeLinecap="round" className={FINE} />
        </g>
        <Sparkle x={18} y={18} r={2.8} fill="#ffffff" />
        <Sparkle x={84} y={22} r={2.2} fill="#e0e7ff" dl={1} />
        <Sparkle x={90} y={56} r={1.6} fill="#ffffff" dl={1.8} />
      </>
    ),
  },
  "ribbon-bow": {
    glow: "rgba(244, 63, 94, 0.45)",
    render: (k) => (
      <>
        <defs>
          <linearGradient id={k.id("r")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fda4af" />
            <stop offset="100%" stopColor="#e11d48" />
          </linearGradient>
        </defs>
        <circle cx={50} cy={50} r={38.6} fill="none" stroke="#f43f5e" strokeWidth={k.sw(2)} />
        <circle cx={50} cy={50} r={38.6} fill="none" stroke="#fecdd3" strokeOpacity={0.6} strokeWidth={0.5} strokeDasharray="2 2" className={FINE} />
        <g transform="translate(77 18) rotate(32)">
          <g className={s.sway} style={tm(3.6, 0, { "--sw": "5deg" })}>
            <path d="M0 0 C-6 -9 -15 -6 -13 1 C-11 6 -5 4 0 0Z" fill={`url(#${k.id("r")})`} stroke="#9f1239" strokeWidth={0.5} />
            <path d="M0 0 C6 -9 15 -6 13 1 C11 6 5 4 0 0Z" fill={`url(#${k.id("r")})`} stroke="#9f1239" strokeWidth={0.5} />
            <path d="M-1 1 L-6 12 L-3 10.5 L-2 13 Z" fill="#e11d48" />
            <path d="M1 1 L6 12 L3 10.5 L2 13 Z" fill="#e11d48" />
            <ellipse cx={0} cy={0.4} rx={2.4} ry={2.8} fill="#be123c" />
            <path d="M-10 -2 C-8 -5 -5 -4 -3 -2" stroke="#ffe4e6" strokeWidth={0.6} fill="none" opacity={0.8} className={FINE} />
          </g>
        </g>
      </>
    ),
  },

  // ─── Scholar ────────────────────────────────────────────────────────────
  "graduation-cap": {
    glow: "rgba(250, 204, 21, 0.35)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#facc15" strokeOpacity={0.4} strokeWidth={k.sw(1)} />
        <g className={s.float} style={tm(4.2)}>
          <path d="M37 14 L37 20 Q50 25 63 20 L63 14Z" fill="#0f172a" stroke="#334155" strokeWidth={0.5} />
          <path d="M50 2 L78 11 L50 20 L22 11Z" fill="#1e293b" stroke="#475569" strokeWidth={0.6} strokeLinejoin="round" />
          <path d="M50 3.4 L74 11 L50 4.8 L26 11Z" fill="#334155" opacity={0.7} className={FINE} />
          <circle cx={50} cy={11} r={1.2} fill="#facc15" />
          <path d="M50 11 L70 15.5" stroke="#facc15" strokeWidth={0.7} />
          <g transform="translate(70 15.5)">
            <g className={s.swayTop} style={tm(2.4, 0, { "--sw": "14deg" })}>
              <line x1={0} y1={0} x2={0} y2={11} stroke="#facc15" strokeWidth={0.7} />
              <path d="M-1.8 11 L1.8 11 L2.4 18 L-2.4 18Z" fill="#facc15" />
              <path d="M-1.6 15 V18 M0 15 V18.4 M1.6 15 V18" stroke="#a16207" strokeWidth={0.35} className={FINE} />
            </g>
          </g>
        </g>
        <Sparkle x={18} y={24} r={2} fill="#fef08a" />
      </>
    ),
  },
  "lofi-headphones": {
    glow: "rgba(139, 92, 246, 0.45)",
    render: (k) => (
      <>
        <path d="M14 50 C14 22 30 8 50 8 C70 8 86 22 86 50" fill="none" stroke="#8b5cf6" strokeWidth={k.sw(3.4)} strokeLinecap="round" />
        <path d="M18 44 C20 24 34 13 50 13 C66 13 80 24 82 44" fill="none" stroke="#c4b5fd" strokeWidth={0.8} strokeLinecap="round" opacity={0.7} className={FINE} />
        {[false, true].map((mirror) => (
          <g key={String(mirror)} transform={mirror ? "translate(100 0) scale(-1 1)" : undefined}>
            <rect x={7} y={44} width={11} height={20} rx={5} fill="#6d28d9" stroke="#4c1d95" strokeWidth={0.6} />
            <rect x={14} y={46} width={6} height={16} rx={3} fill="#f9a8d4" />
            <rect x={8.6} y={48} width={2} height={11} rx={1} fill="#a78bfa" opacity={0.7} className={FINE} />
          </g>
        ))}
        {[
          { x: 86, y: 34, glyph: "♪", dl: 0 },
          { x: 10, y: 30, glyph: "♫", dl: 1.4 },
          { x: 80, y: 22, glyph: "♪", dl: 2.6 },
        ].map((n, i) => (
          <text key={i} x={n.x} y={n.y} fontSize={i === 1 ? 8 : 7} fill={i % 2 ? "#f9a8d4" : "#c4b5fd"} className={cx(s.rise, i > 1 && FINE)} style={tm(3.4, n.dl, { "--ry": "14px", "--rx": i % 2 ? "-4px" : "4px" })}>
            {n.glyph}
          </text>
        ))}
      </>
    ),
  },
  "coffee-steam": {
    glow: "rgba(253, 230, 138, 0.35)",
    render: (k) => (
      <>
        <circle cx={50} cy={50} r={38.5} fill="none" stroke="#d6a16a" strokeOpacity={0.45} strokeWidth={k.sw(1)} strokeDasharray="6 3" />
        <g transform="translate(80 84)">
          <path d="M-9 -9 L9 -9 L7.4 6 Q7 9 4 9 L-4 9 Q-7 9 -7.4 6Z" fill="#f5f5f4" stroke="#a8a29e" strokeWidth={0.6} />
          <path d="M9 -5 Q15 -5 14 1 Q13 5 8 4" fill="none" stroke="#f5f5f4" strokeWidth={2} strokeLinecap="round" />
          <ellipse cx={0} cy={-9} rx={9} ry={2} fill="#78350f" />
          <path d={heartPath(0, -9, 3.2)} fill="#fde68a" opacity={0.85} transform="scale(1 0.5) translate(0 -9)" className={FINE} />
          <path d="M-7 -2 H7" stroke="#d6d3d1" strokeWidth={0.5} className={FINE} />
        </g>
        {[-4, 0, 4].map((dx, i) => (
          <path key={dx} d={`M${80 + dx} 70 c-2 -3 2 -5 0 -8 c-2 -3 2 -5 0 -8`} fill="none" stroke="#fef3c7" strokeWidth={0.9} strokeLinecap="round" opacity={0.8} className={cx(s.rise, i === 2 && FINE)} style={tm(3, i * 0.9, { "--ry": "10px" })} />
        ))}
      </>
    ),
  },
  "focus-ring": {
    glow: "rgba(127, 104, 236, 0.6)",
    render: (k) => {
      const circ = fx(2 * Math.PI * 39);
      const ticks = around(12);
      return (
        <>
          <defs>
            <linearGradient id={k.id("f")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#7f68ec" />
              <stop offset="100%" stopColor="#35e2b5" />
            </linearGradient>
          </defs>
          <circle cx={50} cy={50} r={39} fill="none" stroke="#7f68ec" strokeOpacity={0.2} strokeWidth={k.sw(2.6)} />
          <g transform="rotate(-90 50 50)">
            <circle cx={50} cy={50} r={39} fill="none" stroke={`url(#${k.id("f")})`} strokeWidth={k.sw(2.6)} strokeLinecap="round" strokeDasharray={`${circ} ${circ}`} className={s.sweep} style={tm(10, 0, { "--circ": String(circ) })} />
          </g>
          <g className={s.spin} style={tm(10)}>
            <circle cx={50} cy={11} r={2.4} fill="#ffffff" />
            <circle cx={50} cy={11} r={4.4} fill="#35e2b5" opacity={0.3} />
          </g>
          <g className={FINE}>
            {ticks.map((a, i) => {
              const [x1, y1] = pol(43.5, a);
              const [x2, y2] = pol(i % 3 === 0 ? 47 : 45.5, a);
              return <line key={a} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#c4b5fd" strokeWidth={i % 3 === 0 ? 0.9 : 0.5} opacity={0.75} />;
            })}
          </g>
        </>
      );
    },
  },
  "doodle-margin": {
    glow: "rgba(96, 165, 250, 0.3)",
    render: (k) => {
      const rand = seeded("doodle");
      let wobble = "";
      for (let i = 0; i <= 40; i += 1) {
        const [x, y] = pol(39 + (rand() - 0.5) * 1.8, -90 + i * 9.3);
        wobble += `${i === 0 ? "M" : "L"}${x} ${y} `;
      }
      return (
        <>
          <path d={wobble} fill="none" stroke="#60a5fa" strokeWidth={k.sw(1.4)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="300" className={s.draw} style={tm(7, 0, { "--len": "300" })} />
          <g transform="translate(16 16)">
            <g className={s.sway} style={tm(2.4, 0, { "--sw": "8deg" })}>
              <path d={starPath(0, 0, 6, 2.6)} fill="none" stroke="#facc15" strokeWidth={k.sw(1.1)} strokeLinejoin="round" />
            </g>
          </g>
          <g transform="translate(86 78)" className={FINE}>
            <path d={heartPath(0, 0, 7)} fill="none" stroke="#f472b6" strokeWidth={1} className={s.beat} style={tm(1.8)} />
          </g>
          <path d="M70 6 q3 -4 6 0 t6 0 t6 0" fill="none" stroke="#a78bfa" strokeWidth={k.sw(1)} strokeLinecap="round" className={FINE} />
          <path d="M8 76 l6 6 m0 0 l-1 -4 m1 4 l-4 -1" fill="none" stroke="#4ade80" strokeWidth={1} strokeLinecap="round" className={FINE} />
          <Sparkle x={88} y={36} r={2.2} fill="#facc15" fine={false} />
        </>
      );
    },
  },
};

export interface AvatarDecorationSvgProps {
  decoration: AvatarDecorationId;
  compact: boolean;
  className?: string;
}

export const AvatarDecorationSvg = memo(function AvatarDecorationSvg({
  decoration,
  compact,
  className,
}: AvatarDecorationSvgProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (decoration === "none") return null;
  const def = DECORATIONS[decoration];
  if (!def) return null;

  const kit: Kit = {
    id: (name) => `dec-${uid}-${name}`,
    compact,
    sw: (n) => (compact ? fx(n * 1.55) : n),
  };

  return (
    <svg
      viewBox="0 0 100 100"
      className={cx(s.layer, compact && s.compact, className)}
      style={
        {
          "--dec-glow": def.glow,
          "--dec-glow-size": `${def.glowSize ?? 1.6}px`,
        } as React.CSSProperties
      }
      aria-hidden="true"
      data-decoration={decoration}
    >
      {def.render(kit)}
    </svg>
  );
});
