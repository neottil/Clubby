/**
 * Indirizzi email scritti dall'admin (spec 017).
 *
 * Lo stesso controllo del backend (service/email/invio.ts): un solo
 * indirizzo, senza virgole, spazi o a capo che ne aggiungano altri. Qui serve
 * a spegnere il bottone prima di una richiesta che verrebbe rifiutata; il
 * controllo vero resta quello del backend.
 */
export function indirizzoValido(valore: string): boolean {
  return valore.length <= 254 && /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"()]+$/.test(valore);
}

/** "2026-12-08T17:04:00Z" → "08/12/2026 alle 18:04", nell'ora locale. */
export function quandoInviata(iso: string): string {
  const d = new Date(iso);
  const gg = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${gg}/${mm}/${d.getFullYear()} alle ${hh}:${mi}`;
}
