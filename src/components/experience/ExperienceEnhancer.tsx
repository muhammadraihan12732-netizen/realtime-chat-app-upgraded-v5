"use client";

import { useEffect, useState } from "react";
import { ArrowUp, Monitor, Moon, Sun } from "lucide-react";

type ThemeMode = "auto" | "light" | "dark";
const STORAGE_KEY = "realtime-theme-mode";

function applyTheme(mode: ThemeMode) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", mode === "dark" || (mode === "auto" && prefersDark));
  document.documentElement.dataset.themeMode = mode;
}

export function ExperienceEnhancer() {
  const [mode, setMode] = useState<ThemeMode>("auto");
  const [progress, setProgress] = useState(0);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    const initial: ThemeMode = saved === "dark" || saved === "light" ? saved : "auto";
    setMode(initial);
    applyTheme(initial);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemTheme = () => {
      if ((window.localStorage.getItem(STORAGE_KEY) ?? "auto") === "auto") applyTheme("auto");
    };
    media.addEventListener?.("change", onSystemTheme);

    let ticking = false;
    const update = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const doc = document.documentElement;
        const max = Math.max(1, doc.scrollHeight - window.innerHeight);
        const y = window.scrollY || doc.scrollTop;
        setProgress(Math.min(100, Math.max(0, (y / max) * 100)));
        setShowTop(y > 520);
        ticking = false;
      });
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    update();
    return () => {
      media.removeEventListener?.("change", onSystemTheme);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const changeMode = (next: ThemeMode) => {
    setMode(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, [contenteditable=true]")) return;
      const search = document.querySelector<HTMLInputElement>(
        'input[type="search"], input[placeholder*="Search" i], input[aria-label*="search" i]'
      );
      if (search) {
        event.preventDefault();
        search.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const modes: Array<{ value: ThemeMode; label: string; Icon: typeof Sun }> = [
    { value: "light", label: "Light theme", Icon: Sun },
    { value: "dark", label: "Dark theme", Icon: Moon },
    { value: "auto", label: "System theme", Icon: Monitor },
  ];
  const active = modes.find((item) => item.value === mode) ?? modes[2];

  return (
    <>
      <div className="rt-scroll-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${progress / 100})` }} />
      </div>
      <div className="rt-theme-control" role="group" aria-label="Theme mode">
        {modes.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={mode === value}
            onClick={() => changeMode(value)}
            className={mode === value ? "is-active" : ""}
          >
            <Icon size={15} aria-hidden="true" />
          </button>
        ))}
      </div>
      <button
        type="button"
        className={`rt-back-top ${showTop ? "is-visible" : ""}`}
        aria-label="Back to top"
        tabIndex={showTop ? 0 : -1}
        onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
      >
        <ArrowUp size={18} />
      </button>
    </>
  );
}
