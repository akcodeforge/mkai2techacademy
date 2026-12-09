/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: {
          50: '#FDFBF7',
          100: '#FAF7F0',
          200: '#F4EFE6',
          300: '#EDE4D4',
        },
        navy: {
          900: '#0F1E36',
          800: '#172C4C',
          700: '#1E3A63',
          600: '#284E82',
          100: '#E8EFF8',
          50: '#F3F7FC',
        },
        gold: {
          500: '#D4AF37',
          400: '#E5C158',
          300: '#F3D98B',
          100: '#FBF5E2',
        },
        burgundy: {
          900: '#4A1521',
          800: '#681D2E',
          700: '#8A273D',
          100: '#F9ECEF',
          50: '#FDF7F8',
        },
      },
    },
  },
  plugins: [],
}
