const { palette, fonts } = require('./src/theme/tokens');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: palette,
      fontFamily: Object.fromEntries(Object.entries(fonts).map(([name, font]) => [name, [font]])),
    },
  },
};
