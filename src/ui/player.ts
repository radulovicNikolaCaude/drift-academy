const PLAYER_KEY = "da_player_name";

/** Trenutno ulogovani takmičar (čuva se lokalno u browseru). */
export function getPlayerName(): string | null {
  try {
    const raw = localStorage.getItem(PLAYER_KEY);
    const clean = sanitizePlayerName(raw ?? "");
    return clean.length > 0 ? clean : null;
  } catch {
    return null;
  }
}

export function setPlayerName(name: string): string | null {
  const clean = sanitizePlayerName(name);
  if (!clean) return null;
  try { localStorage.setItem(PLAYER_KEY, clean); } catch { /* ignore */ }
  return clean;
}

export function logoutPlayer(): void {
  try { localStorage.removeItem(PLAYER_KEY); } catch { /* ignore */ }
}

export function sanitizePlayerName(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}
