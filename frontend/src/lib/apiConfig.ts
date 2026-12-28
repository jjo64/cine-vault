export const API_URL = String(
  import.meta.env.VITE_API_URL || "https://api.cinevault.art",
)
  .trim()
  .replace(/\/+$/, "");
