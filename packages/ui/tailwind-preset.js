import animate from "tailwindcss-animate";
/** Lastro's shared Tailwind theme: shadcn/ui tokens plus the proof colors. Apps add their own `content`. */
/** @type {Partial<import('tailwindcss').Config>} */
export default {
  darkMode: ["selector", '[data-theme="dark"]'],
    theme: {
    extend: {
      fontFamily: {
        sans: ["Inter Variable", "Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono Variable", "JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        brass: "hsl(var(--brass))",
        proved: { DEFAULT: "hsl(var(--proved))", soft: "hsl(var(--proved-soft))" },
        trusted: { DEFAULT: "hsl(var(--trusted))", soft: "hsl(var(--trusted-soft))" },
        evidence: { DEFAULT: "hsl(var(--evidence))", soft: "hsl(var(--evidence-soft))" },
        fail: { DEFAULT: "hsl(var(--fail))", soft: "hsl(var(--fail-soft))" },
        beyond: { DEFAULT: "hsl(var(--beyond))", soft: "hsl(var(--beyond-soft))" },
      },
      borderRadius: { lg: "var(--radius)", md: "calc(var(--radius) - 2px)", sm: "calc(var(--radius) - 4px)" },
      keyframes: {
        "accordion-down": { from: { height: "0" }, to: { height: "var(--radix-accordion-content-height)" } },
        "accordion-up": { from: { height: "var(--radix-accordion-content-height)" }, to: { height: "0" } },
      },
      animation: { "accordion-down": "accordion-down 0.2s ease-out", "accordion-up": "accordion-up 0.2s ease-out" },
    },
  },
  plugins: [
    animate,
    // One type scale for the review app, the sandbox and the docs (P-015): one size and weight per role.
    ({ addComponents }) =>
      addComponents({
        ".type-title": { "font-size": "1.625rem", "line-height": "2rem", "font-weight": "650", "letter-spacing": "-0.015em" },
        ".type-heading": { "font-size": "1.125rem", "line-height": "1.625rem", "font-weight": "600", "letter-spacing": "-0.01em" },
        ".type-name": { "font-size": "0.9375rem", "line-height": "1.375rem", "font-weight": "600" },
        ".type-body": { "font-size": "0.875rem", "line-height": "1.375rem", "font-weight": "400" },
        ".type-label": { "font-size": "0.75rem", "line-height": "1.125rem", "font-weight": "500", color: "hsl(var(--muted-foreground))" },
        ".type-meta": { "font-size": "0.75rem", "line-height": "1.125rem", "font-weight": "400", color: "hsl(var(--muted-foreground))" },
        ".type-id": {
          "font-family": '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          "font-size": "0.75rem",
          "line-height": "1.125rem",
          "font-weight": "500",
          "font-variant-numeric": "tabular-nums",
        },
        // A readable measure for prose: about 75 characters per line, whatever the column's width.
        ".measure": { "max-width": "75ch" },
      }),
    // Tailwind v4 names used by the copied shadcn/ui (new-york-v4) sources.
    ({ addUtilities }) =>
      addUtilities({
        ".outline-hidden": { outline: "2px solid transparent", "outline-offset": "2px" },
        ".rounded-xs": { "border-radius": "0.125rem" },
      }),
  ],
};
