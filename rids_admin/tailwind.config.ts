import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        rids: {
          bg: '#030508',
          secondary: '#080D14',
          blue: '#00C2FF',
          softWhite: '#FFE8EB',
          crimson: '#E11D3A',
        },
      },
      boxShadow: {
        'glass-blue': '0 12px 40px rgba(0, 0, 0, 0.6), 0 0 28px rgba(0, 194, 255, 0.14)',
        'glass-crimson': '0 12px 40px rgba(0, 0, 0, 0.6), 0 0 28px rgba(225, 29, 58, 0.18)',
      },
    },
  },
  plugins: [],
};

export default config;
