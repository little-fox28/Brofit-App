const { tailwindTheme } = require('@brofit/ui-tokens');

/** @type {import('tailwindcss').Config} */
module.exports = {
  // Always use forward-slash POSIX globs so Tailwind's fast-glob scanner works on Windows 11.
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: tailwindTheme,
  },
  plugins: [],
};
