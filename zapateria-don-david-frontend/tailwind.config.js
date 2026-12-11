/** @type {import('tailwindcss').Config} */
// Tokens de identidad visual de Zapatería Don David (agente 03-ui).
// Guía de uso: docs/UI.md
import defaultTheme from 'tailwindcss/defaultTheme';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          // Azul pizarra profundo: barras laterales, encabezados y acciones principales.
          // `brand-primary` (DEFAULT = 700) sobre blanco: contraste 11.6:1.
          primary: {
            DEFAULT: '#1E3A5F',
            50: '#EEF3F9',
            100: '#D6E1EE',
            200: '#ADC3DD',
            300: '#7E9EC6',
            400: '#4F78A8',
            500: '#335C8A',
            600: '#284B73',
            700: '#1E3A5F',
            800: '#172D4A',
            900: '#0F1F34',
            950: '#0A1524',
          },
          // Terracota / ámbar cálido: CTA destacadas, precios de oferta y estados activos.
          // Para texto blanco sobre acento usar 600 o más oscuro (5.0:1, WCAG AA).
          // DEFAULT (500) se reserva para rellenos, bordes e indicadores sin texto encima.
          accent: {
            DEFAULT: '#C26D2D',
            50: '#FCF5EE',
            100: '#F7E6D4',
            200: '#EFCBA8',
            300: '#E3A872',
            400: '#D58847',
            500: '#C26D2D',
            600: '#A85A24',
            700: '#8A4920',
            800: '#6F3B1D',
            900: '#5B3219',
          },
        },
      },
      fontFamily: {
        sans: ['Montserrat', ...defaultTheme.fontFamily.sans],
        mono: ['"Roboto Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
      transitionDuration: {
        DEFAULT: '150ms',
        rapida: '150ms',
        estandar: '300ms',
      },
      zIndex: {
        cajon: '40',
        modal: '50',
        toast: '60',
      },
      maxWidth: {
        ticket: '80mm',
      },
    },
  },
  plugins: [],
};
