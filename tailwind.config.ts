import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          50: "#f6f7f9",
          100: "#eceef2",
          200: "#d6dae2",
          300: "#b3bac7",
          400: "#8894a6",
          500: "#68758a",
          600: "#525d70",
          700: "#424b5b",
          800: "#383f4c",
          900: "#1f2530",
          950: "#141920",
        },
        accent: {
          50: "#eefbf7",
          100: "#d5f5ec",
          200: "#aeead9",
          300: "#79d8c1",
          400: "#43bfa4",
          500: "#26a48a",
          600: "#198471",
          700: "#16695c",
          800: "#16544b",
          900: "#15463f",
        },
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "PingFang SC",
          "Hiragino Sans GB",
          "Microsoft YaHei",
          "Source Han Sans SC",
          "Noto Sans CJK SC",
          "sans-serif",
        ],
        mono: ["ui-monospace", "SFMono-Regular", "Consolas", "Menlo", "monospace"],
      },
      maxWidth: {
        reader: "760px",
      },
    },
  },
  plugins: [],
};

export default config;
