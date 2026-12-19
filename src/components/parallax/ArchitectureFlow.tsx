"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useTransform, type MotionValue } from "framer-motion";
import { FLOW_EDGES, FLOW_NODES, type FlowNode } from "./content";
import { useElementProgress, useScrollRoot } from "./ScrollRoot";

interface EdgeProps {
  d: string;
  color: string;
  draw: MotionValue<number>;
  active: boolean;
  dim: boolean;
  delay: number;
  animate: boolean;
}

function FlowEdge({ d, color, draw, active, dim, delay, animate }: EdgeProps) {
  // garis digambar mengikuti scroll; setelah penuh, aliran putus-putus dan "paket data" muncul
  const flowOpacity = useTransform(draw, [0.9, 1], [0, 1]);
  return (
    <g style={{ opacity: dim ? 0.2 : 1, transition: "opacity 0.2s" }}>
      <motion.path d={d} fill="none" stroke={color} strokeLinecap="round" strokeWidth={active ? 4 : 2.5} strokeOpacity={active ? 1 : 0.45} style={{ pathLength: draw }} />
      {animate && (
        <motion.g style={{ opacity: flowOpacity }}>
          <path d={d} fill="none" stroke={color} strokeWidth={active ? 4 : 2} strokeLinecap="round" className="dash-flow" strokeOpacity={active ? 0.9 : 0.5} />
          <circle r={active ? 5.5 : 3.5} fill={color}>
            <animateMotion dur={active ? "1.4s" : "3.2s"} begin={`${delay}s`} repeatCount="indefinite" path={d} />
          </circle>
        </motion.g>
      )}
    </g>
  );
}

function NodeCard({
  n,
  hovered,
  dim,
  setRef,
  onEnter,
  onLeave,
}: {
  n: FlowNode;
  hovered: boolean;
  dim: boolean;
  setRef: (el: HTMLDivElement | null) => void;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const Icon = n.icon;
  const core = n.id === "api";
  return (
    <div
      ref={setRef}
      tabIndex={0}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      data-cursor="Sorot jalur data"
      className={`card cursor-pointer p-5 outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-brand-500/40 ${core ? "border-2 shadow-xl" : ""} ${dim ? "opacity-60" : ""}`}
      style={{ borderColor: hovered || core ? n.color : undefined, transform: hovered ? "translateY(-3px)" : undefined }}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: `${n.color}1f`, color: n.color }}>
          {n.tag}
        </span>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ background: n.color }}>
          <Icon size={18} />
        </span>
      </div>
      <h3 className="text-lg font-bold">{n.title}</h3>
      <p className="muted mt-1 text-xs leading-relaxed">{n.body}</p>
    </div>
  );
}

/**
 * Diagram arsitektur: posisi garis dihitung dari posisi kartu sebenarnya (responsif),
 * digambar mengikuti scroll, dan menyorot jalur data saat kartu di-hover / difokus.
 */
export function ArchitectureFlow() {
  const ref = useRef<HTMLElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [hover, setHover] = useState<string | null>(null);
  const { reduce } = useScrollRoot();
  const progress = useElementProgress(ref, "pass", 1);
  const draw = useTransform(progress, [0.3, 0.56], [0, 1]);

  const measure = useCallback(() => {
    const w = wrapRef.current;
    if (!w) return;
    const wr = w.getBoundingClientRect();
    const ox = wr.left + w.clientLeft;
    const oy = wr.top + w.clientTop;
    const next: Record<string, string> = {};
    for (const e of FLOW_EDGES) {
      const a = nodeRefs.current[e.from]?.getBoundingClientRect();
      const b = nodeRefs.current[e.to]?.getBoundingClientRect();
      if (!a || !b) continue;
      const x1 = a.right - ox;
      const y1 = a.top + a.height / 2 - oy;
      const x2 = b.left - ox;
      const y2 = b.top + b.height / 2 - oy;
      const dx = (x2 - x1) * 0.5;
      next[e.id] = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    }
    setPaths(next);
  }, []);

  useEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const touches = (id: string) => (hover ? FLOW_EDGES.some((e) => e.id === id && (e.from === hover || e.to === hover)) : false);
  const nodeLinked = (id: string) =>
    !hover || id === hover || FLOW_EDGES.some((e) => (e.from === hover && e.to === id) || (e.to === hover && e.from === id));

  const col = (c: number) => FLOW_NODES.filter((n) => n.col === c);
  const renderCol = (c: number, cls: string) => (
    <div className={cls}>
      {col(c).map((n) => (
        <NodeCard
          key={n.id}
          n={n}
          hovered={hover === n.id}
          dim={!nodeLinked(n.id)}
          setRef={(el) => {
            nodeRefs.current[n.id] = el;
          }}
          onEnter={() => setHover(n.id)}
          onLeave={() => setHover(null)}
        />
      ))}
    </div>
  );

  return (
    <section id="arsitektur" ref={ref} className="mx-auto max-w-6xl py-20 sm:py-28">
      <div className="mb-12 text-center">
        <h2 className="text-3xl font-bold tracking-tight sm:text-5xl">Di balik layar</h2>
        <p className="muted mx-auto mt-3 max-w-xl">
          Arahkan kursor ke salah satu kartu untuk menyorot jalur data yang melewatinya.
        </p>
      </div>

      <div ref={wrapRef} className="card relative overflow-hidden p-6 sm:p-10">
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <svg className="pointer-events-none absolute inset-0 hidden h-full w-full md:block" aria-hidden>
          {FLOW_EDGES.map((e, i) =>
            paths[e.id] ? (
              <FlowEdge
                key={e.id}
                d={paths[e.id]}
                color={e.color}
                draw={draw}
                active={touches(e.id)}
                dim={!!hover && !touches(e.id)}
                delay={i * 0.6}
                animate={!reduce}
              />
            ) : null
          )}
        </svg>
        <div className="relative z-10 grid items-center gap-8 md:grid-cols-3 md:gap-16">
          {renderCol(0, "space-y-6")}
          {renderCol(1, "")}
          {renderCol(2, "space-y-5")}
        </div>
      </div>
    </section>
  );
}
