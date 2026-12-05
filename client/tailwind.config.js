/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        sand: '#F7F6F2',
        ink: '#131A22',
        pine: {
          50: '#EAF7F3',
          100: '#CEEBE2',
          500: '#0F9D7A',
          600: '#0D7A62',
          700: '#095E4B',
        },
        terracotta: {
          50: '#FEF3EE',
          500: '#E86A33',
          600: '#C9511F',
        },
      },
    },
  },
  plugins: [],
};
