import { type ClassValue, clsx } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

const customTailwindMerge = extendTailwindMerge({
  extend: {
    // any custom extensions if needed
  }
})

export function cn(...inputs: ClassValue[]) {
  return customTailwindMerge(clsx(inputs))
}
