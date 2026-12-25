import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

// The look of the Salesive dashboard, so the app feels like part of it.
export default {
    content: [path.join(here, "index.html"), path.join(here, "src/**/*.{js,jsx}")],
    theme: {
        extend: {
            colors: {
                ink: { DEFAULT: "#0B1220", 2: "#475569", 3: "#64748B" },
                line: "#E2E8F0",
                soft: { DEFAULT: "#F8FAFC", 2: "#F1F5F9" },
                brand: { DEFAULT: "#0D65D9", soft: "#EAF2FD", dark: "#0A52B3" },
            },
            fontFamily: {
                sans: ["Inter Variable", "Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
            },
            keyframes: {
                "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
                "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
                "slide-in": { from: { opacity: "0", transform: "translateX(16px)" }, to: { opacity: "1", transform: "none" } },
                "pop-in": { from: { opacity: "0", transform: "scale(.96)" }, to: { opacity: "1", transform: "none" } },
            },
            animation: {
                "fade-in": "fade-in 160ms ease-out both",
                "fade-up": "fade-up 220ms cubic-bezier(.22,1,.36,1) both",
                "slide-in": "slide-in 240ms cubic-bezier(.22,1,.36,1) both",
                "pop-in": "pop-in 180ms cubic-bezier(.22,1,.36,1) both",
            },
        },
    },
    plugins: [],
};
