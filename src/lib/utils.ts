import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/* The names globals.css adds. A `text-…` it does not know, tailwind-merge takes for a color. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["display", "h1", "h2", "h3", "body", "body-strong", "caption", "micro", "money", "probability"],
      shadow: ["card", "hover", "decision"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
