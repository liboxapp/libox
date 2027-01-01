import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/* The names globals.css adds. A `text-…` it does not know, tailwind-merge takes for a color. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["display", "h1", "h2", "h3", "body", "body-strong", "caption", "micro", "money", "probability"],
      shadow: ["card", "hover", "decision"],
      container: ["page"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** The one container of every page, with its margins (L4 §2.5). What goes in it can be narrower. */
export const pageWidth = "mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8"
