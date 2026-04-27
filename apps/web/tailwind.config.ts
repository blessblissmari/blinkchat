import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Theme tokens are CSS variables; these are sensible fallbacks for tailwind autocomplete.
        bc: {
          bg: 'rgb(var(--bc-bg) / <alpha-value>)',
          surface: 'rgb(var(--bc-surface) / <alpha-value>)',
          'surface-alt': 'rgb(var(--bc-surface-alt) / <alpha-value>)',
          text: 'rgb(var(--bc-text) / <alpha-value>)',
          'text-muted': 'rgb(var(--bc-text-muted) / <alpha-value>)',
          accent: 'rgb(var(--bc-accent) / <alpha-value>)',
          'accent-alt': 'rgb(var(--bc-accent-alt) / <alpha-value>)',
          border: 'rgb(var(--bc-border) / <alpha-value>)',
          danger: 'rgb(var(--bc-danger) / <alpha-value>)',
          ok: 'rgb(var(--bc-ok) / <alpha-value>)',
        },
      },
      fontFamily: {
        ui: ['Inter', 'system-ui', 'sans-serif'],
        deco: ['"Press Start 2P"', 'system-ui', 'monospace'],
      },
      boxShadow: {
        retro: '0 2px 0 0 rgb(var(--bc-border)), inset 0 1px 0 0 rgba(255,255,255,.6)',
        glass: '0 10px 30px -10px rgba(20,40,80,.35), inset 0 1px 0 0 rgba(255,255,255,.7)',
      },
      keyframes: {
        nudge: {
          '0%, 100%': { transform: 'translate(0, 0)' },
          '20%': { transform: 'translate(-4px, 2px)' },
          '40%': { transform: 'translate(4px, -2px)' },
          '60%': { transform: 'translate(-3px, -1px)' },
          '80%': { transform: 'translate(3px, 1px)' },
        },
        twinkle: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '.5' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        winkFloat: {
          '0%': { transform: 'translateY(0) scale(1)', opacity: '0' },
          '15%': { transform: 'translateY(-6px) scale(1.1)', opacity: '1' },
          '85%': { transform: 'translateY(-30px) scale(1.2)', opacity: '1' },
          '100%': { transform: 'translateY(-60px) scale(1.4)', opacity: '0' },
        },
      },
      animation: {
        nudge: 'nudge 0.6s ease-in-out',
        twinkle: 'twinkle 2s ease-in-out infinite',
        fadeIn: 'fadeIn 0.18s ease-out',
        winkFloat: 'winkFloat 1.6s ease-out forwards',
      },
    },
  },
  plugins: [],
} satisfies Config;
