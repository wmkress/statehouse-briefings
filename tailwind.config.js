/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/client/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#1a3866",
          deep: "#10243f",
          ink: "#14233a",
        },
        gold: {
          DEFAULT: "#d4a932",
          deep: "#6e5814",
        },
        cream: {
          DEFAULT: "#f6f3ec",
          paper: "#fbf9f4",
        },
        rule: "#d9d0c1",
      },
      fontFamily: {
        serif: ['"Playfair Display"', "Georgia", "Times New Roman", "serif"],
        sans: ['"DM Sans"', "Helvetica Neue", "Arial", "sans-serif"],
      },
      maxWidth: {
        reading: "42rem",
        page: "72rem",
      },
    },
  },
  plugins: [],
};
