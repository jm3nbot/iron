"use client";

import { useId, useRef } from "react";

// Coordinates follow the 1000 × 280 lockup. Reuse its actual outlines so that
// the lettering, ink texture and copper star match the rest of the app.
const cuts = [210, 289, 388, 498, 656, 731, 804, 892, 1000];
const star = "M0 -32 Q2 -2 25 0 Q2 2 0 32 Q-2 2 -25 0 Q-2 -2 0 -32Z";

export function Brand({ collapsed }: { collapsed: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const art = useRef<SVGSVGElement>(null);
  const click = useRef<Animation | null>(null);

  function play(pressed: boolean) {
    const svg = art.current;
    if (!svg || (!pressed && click.current?.playState === "running")) return;
    svg.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
    const part = (name: string) => svg.querySelector<SVGElement>("." + name)!;
    const spark = part("brand-spark");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      spark.animate({ filter: ["none", "brightness(1.6)", "none"] }, 300);
      return;
    }

    const time = pressed ? 1340 : 830;
    const turn = pressed ? 360 : 180;
    const ease = "cubic-bezier(.22,.72,.25,1)";
    const pulse = spark.animate([
      { transform: "rotate(0deg) scale(1)" },
      { transform: "rotate(-22deg) scale(.62)", offset: .13 },
      { transform: `rotate(${turn * .58}deg) scale(1.52)`, offset: .39 },
      { transform: `rotate(${turn + 8}deg) scale(.94)`, offset: .69 },
      { transform: `rotate(${turn}deg) scale(1)` },
    ], { duration: time, easing: "ease-in-out" });
    if (pressed) click.current = pulse;

    part("brand-ink").animate([
      { transform: "none" },
      { transform: "scale(1.09,.86) rotate(-6deg)", offset: .19 },
      { transform: "scale(.96,1.08) rotate(4deg)", offset: .48 },
      { transform: "none" },
    ], { duration: pressed ? 690 : 530, easing: "ease-in-out" });
    const sweep = (line: SVGElement, duration: number, delay: number) =>
      line.animate([
        { strokeDasharray: "0 1", strokeDashoffset: "0" },
        { strokeDasharray: ".72 1", strokeDashoffset: "0", offset: .45 },
        { strokeDasharray: "0 1", strokeDashoffset: "-1" },
      ], { duration, delay, easing: "ease-in-out" });
    sweep(part("brand-loop"), pressed ? 680 : 500, 0);

    svg.querySelectorAll(".brand-ray").forEach((ray, i) => {
      const angle = i * 60 + 30;
      ray.animate([
        { transform: "rotate(" + angle + "deg) translateY(-30px) scale(.2)", opacity: 0 },
        { opacity: 1, offset: .24 },
        { transform: "rotate(" + angle + "deg) translateY(-78px) scale(1.1)", opacity: 0 },
      ], { duration: 460, delay: time * .31 + i * 10, easing: ease });
    });

    if (collapsed) {
      if (pressed) sweep(part("brand-orbit"), 860, 320);
      return;
    }
    svg.querySelectorAll(".brand-letter").forEach((letter, i) => {
      letter.animate([
        { transform: "none", filter: "none" },
        { transform: pressed ? "translateY(-25px)" : "translateY(-9px)", filter: "sepia(1) saturate(4) brightness(2.2)", offset: .36 },
        { transform: "translateY(3px)", filter: "none", offset: .74 },
        { transform: "none", filter: "none" },
      ], { duration: pressed ? 480 : 310, delay: (pressed ? 360 : 175) + i * (pressed ? 62 : 36), easing: "ease-in-out" });
    });
    if (pressed) {
      const trail = part("brand-trail") as SVGPathElement;
      // The tip and the line share the same path progress until the ink recedes.
      const draw = { duration: 600, delay: 350, easing: "ease-in-out" };
      trail.animate({ strokeDasharray: ["0 1", "1 1"] }, draw);
      trail.animate({ strokeDasharray: ["1 1", "0 1"], strokeDashoffset: ["0", "-1"] },
        { duration: 345, delay: draw.delay + draw.duration, easing: ease });
      const length = trail.getTotalLength();
      const frames = Array.from({ length: 49 }, (_, i) => {
        const t = i / 48;
        const { x, y } = trail.getPointAtLength(length * t);
        return { transform: `translate(${x}px,${y}px) rotate(${t * 300}deg) scale(${.68 * Math.min(1, 6 * t, 6 * (1 - t))})` };
      });
      part("brand-comet").animate(frames, draw);
    }
  }

  return <div className="brand">
    <button type="button" className="brand-play" aria-label="Animate Ink & Iron"
      onPointerEnter={event => { if (event.pointerType === "mouse") play(false); }}
      onFocus={event => { if (event.currentTarget.matches(":focus-visible")) play(false); }}
      onClick={() => play(true)}>
      <svg ref={art} viewBox={collapsed ? "-38 10 260 260" : "0 0 1000 280"} aria-hidden="true">
        <defs>
          <image id={id+"-art"} href="/brand/ink-and-iron-lockup-transparent.png" width="1000" height="280" />
          <clipPath id={id+"-ink"}><path d="M0 0H118V108L180 134V280H0Z"/></clipPath>
          <clipPath id={id+"-spark"}><rect x="118" y="56" width="58" height="76"/></clipPath>
        </defs>
        <g className="brand-ink">
          <use href={"#"+id+"-art"} clipPath={`url(#${id}-ink)`}/>
          <path className="brand-loop" d="M96 216 C12 214 15 155 80 112 C152 63 89 9 57 50 C24 96 102 125 123 150 C163 200 106 231 55 204"
            fill="none" stroke="#ce8350" strokeWidth="10" pathLength="1" strokeDasharray="0 1"/>
        </g>
        <use className="brand-spark" href={"#"+id+"-art"} clipPath={`url(#${id}-spark)`}/>
        <g transform="translate(145 98)" fill="#ba602d">
          {Array.from({length:6}, (_,i) => <path key={i} className="brand-ray" opacity="0" d="M-3 0L0 -22L3 0Z"/>)}
        </g>
        {collapsed ? <path className="brand-orbit" d="M146 98C270 54 147 213 5 189C-49 178 14 106 145 98"
          fill="none" stroke="#b65e28" strokeWidth="5" pathLength="1" strokeDasharray="0 1"/> : <>
          {cuts.slice(1).map((end, i) => <g key={end} className="brand-letter">
            <clipPath id={id+"-"+i}><rect x={cuts[i]} width={end-cuts[i]} height="280"/></clipPath>
            <use href={"#"+id+"-art"} clipPath={`url(#${id}-${i})`}/>
          </g>)}
          <path className="brand-trail" d="M145 98C227 114 163 258 343 250S789 224 988 251"
            stroke="#b65e28" strokeWidth="5" fill="none" pathLength="1" strokeDasharray="0 1"/>
          <path className="brand-comet" d={star} fill="#cb702f" style={{transform:"scale(0)"}}/>
        </>}
      </svg>
    </button>
  </div>;
}
