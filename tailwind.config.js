const tokens = require('./src/theme/tokens.json');

const toKebab = (key) => key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const mapKeys = (obj) =>
  Object.fromEntries(Object.entries(obj).map(([key, value]) => [toKebab(key), value]));

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: mapKeys(tokens.colors),
      borderRadius: mapKeys(tokens.radius),
      fontFamily: mapKeys(tokens.fontFamily),
    },
  },
  plugins: [],
};
