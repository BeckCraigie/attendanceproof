import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#5B8CFF",
          dark: "#3E6FE0"
        }
      }
    }
  },
  plugins: []
} satisfies Config;


