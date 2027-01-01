import preset from "@lastro/ui/tailwind-preset";
/** @type {import('tailwindcss').Config} */
export default {
  presets: [preset],
  content: ["./index.html", "./ui/**/*.tsx", "../../packages/ui/src/components/ui/{alert,button,card}.tsx"],
};
