/** Server-side guard for new bookings. Existing booking payment and lookup remain available. */
export function isObservatoryCreateBlocked(method: string, path: string[], body: string, enabled: string | undefined): boolean {
  if (method !== "POST" || path.length !== 1 || path[0] !== "bookings" || enabled === "true") return false;
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return true;
    return (parsed as Record<string, unknown>).product_type === "observatory";
  } catch {
    return true;
  }
}
