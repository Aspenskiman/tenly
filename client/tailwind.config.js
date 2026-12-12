/** @type {import('tailwindcss').Config} */
// Royal Plum color tokens. Keep these values in step with src/lib/theme.ts,
// which is the source of truth for colors used in inline styles.
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        page: '#1B1530',
        surface: '#251D3F',
        card: { DEFAULT: '#2D244B', hover: '#362C58' },
        line: '#3E335F',
        edge: '#76679F',
        ink: { DEFAULT: '#F5F1FF', mid: '#CDC2EE', mute: '#ABA0D0' },
        accent: { DEFAULT: '#7B47F0', hover: '#6D3BE0', light: '#C9B6FF' },
        'nav-active': '#3A2D63',
      },
    },
  },
  plugins: [],
};
