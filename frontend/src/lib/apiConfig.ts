export const API_URL = String(
  import.meta.env.VITE_API_URL || "https://api.cinevault.art",
)
  .trim()
  .replace(/\/+$/, "");

export function parseApiErrorMessage(
  err: unknown,
  fallback = "Ocurrió un error inesperado",
): string {
  const raw = err instanceof Error ? err.message : String(err || "");
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    const msg =
      parsed?.error?.message ||
      parsed?.message ||
      (typeof parsed?.error === "string" ? parsed.error : null);
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  } catch {
    // Plain text error message
  }
  return raw.trim() || fallback;
}
