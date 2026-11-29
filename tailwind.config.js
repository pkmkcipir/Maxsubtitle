/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        studio: {
          frame: '#111316',
          panel: '#171A1F',
          surface: '#1E2229',
          elevated: '#252A33',
          border: '#2C323D',
          borderStrong: '#3A4250',
          text: '#E6E9EF',
          muted: '#9AA3B2',
          subtle: '#6E7787',
          amber: '#D98A2B',
          amberHover: '#E59B3E',
          amberDim: '#332515',
          green: '#2FA36B',
          red: '#D64545',
          blue: '#4A8FE7'
        }
      },
      fontFamily: {
        sans: ['"Segoe UI Variable Text"', '"Segoe UI"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Mono"', 'Consolas', 'monospace']
      }
    }
  },
  plugins: []
};
