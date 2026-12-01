export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Mapped to theme tokens so legacy `text-white/50`, `bg-white/5`, `bg-white text-black` automatically
        // invert correctly between Daylight and Dark OLED surfaces.
        white: 'rgb(var(--fg-rgb) / <alpha-value>)',
        black: 'rgb(var(--bg-rgb) / <alpha-value>)',
        ink: 'rgb(var(--bg-rgb) / <alpha-value>)',
        panel: 'var(--surface)',
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        volt: 'rgb(var(--accent-rgb) / <alpha-value>)',
      },
    },
  },
  plugins: [],
}
