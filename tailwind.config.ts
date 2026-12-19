import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eef2ff",
          100: "#e0e7ff",
          200: "#c7d2fe",
          300: "#a5b4fc",
          400: "#818cf8",
          500: "#6366f1",
          600: "#4f46e5",
          700: "#4338ca",
          800: "#3730a3",
          900: "#312e81",
        },
        navy: {
          800: "#1e1e3a",
          900: "#171730",
          950: "#101024",
        },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(16,24,40,0.04), 0 4px 16px rgba(79,70,229,0.06)",
      },
      keyframes: {
        bounceDot: {
          "0%, 80%, 100%": { transform: "translateY(0)", opacity: "0.4" },
          "40%": { transform: "translateY(-4px)", opacity: "1" },
        },
        shimmer: {
          from: { transform: "translateX(-100%)" },
          to: { transform: "translateX(100%)" },
        },
        pulseRing: {
          "0%": { boxShadow: "0 0 0 0 rgba(34,197,94,0.5)" },
          "100%": { boxShadow: "0 0 0 10px rgba(34,197,94,0)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
        cue: {
          "0%": { transform: "translateY(0)", opacity: "1" },
          "70%": { transform: "translateY(9px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "0" },
        },
      },
      animation: {
        bounceDot: "bounceDot 1.2s infinite ease-in-out",
        pulseRing: "pulseRing 1.6s infinite",
        shimmer: "shimmer 1.6s infinite ease-in-out",
        float: "float 6s infinite ease-in-out",
        cue: "cue 1.6s infinite ease-in-out",
      },
    },
  },
  plugins: [],
};

export default config;
