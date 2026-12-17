/**
 * Il fuso orario del club (spec 023).
 *
 * Gli slot del calendario sono orari "da muro" (DATE + TIME, senza fuso): il
 * fuso serve solo a decidere che giorno è oggi, che ore sono per il batch
 * delle notifiche e quando inizia uno slot per la durata di una push. Il
 * processo gira in UTC nei container, quindi "oggi" non si può chiedere a
 * `new Date()` senza dirgli dove si trova il club.
 *
 * CLUB_TIMEZONE è un identificativo IANA ("Europe/Rome"), mai uno scostamento
 * fisso: con "+01:00" l'ora legale sposterebbe tutto di un'ora per metà anno.
 */

const PREDEFINITO = 'Europe/Rome';

/** Il fuso del club; uno non valido ricade sul predefinito con un avviso. */
export function fusoClub(): string {
  const valore = process.env.CLUB_TIMEZONE?.trim();
  if (!valore) return PREDEFINITO;
  try {
    new Intl.DateTimeFormat('it-IT', { timeZone: valore });
    return valore;
  } catch {
    console.warn(`[fuso] CLUB_TIMEZONE "${valore}" non è un fuso valido: uso ${PREDEFINITO}`);
    return PREDEFINITO;
  }
}

/** Le parti di data e ora di `istante` nel fuso del club. */
function parti(istante: Date): Record<string, string> {
  const formato = new Intl.DateTimeFormat('en-CA', {
    timeZone: fusoClub(),
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p: Record<string, string> = {};
  for (const { type, value } of formato.formatToParts(istante)) p[type] = value;
  return p;
}

/** La data di oggi nel fuso del club, "AAAA-MM-GG". */
export function oggi(istante = new Date()): string {
  const p = parti(istante);
  return `${p.year}-${p.month}-${p.day}`;
}

/** L'ora corrente nel fuso del club, "HH:MM". */
export function oraAdesso(istante = new Date()): string {
  const p = parti(istante);
  return `${p.hour}:${p.minute}`;
}

/** `data` ("AAAA-MM-GG") spostata di `giorni` (anche negativi). */
export function piuGiorni(data: string, giorni: number): string {
  const [a, m, g] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, g + giorni)).toISOString().slice(0, 10);
}

/** Giorni da `da` ad `a` (date "AAAA-MM-GG"): 0 se uguali, negativo se `a` viene prima. */
export function giorniFra(da: string, a: string): number {
  const [a1, m1, g1] = da.split('-').map(Number);
  const [a2, m2, g2] = a.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, g2) - Date.UTC(a1, m1 - 1, g1)) / 86_400_000);
}

/**
 * L'istante in cui nel fuso del club è `data` alle `ora` ("HH:MM"). Si parte
 * dall'ora letta come UTC e si corregge con lo scostamento del fuso in quel
 * momento; la seconda passata sistema i giorni del cambio d'ora.
 */
export function istanteNelFuso(data: string, ora = '00:00'): Date {
  const [a, m, g] = data.split('-').map(Number);
  const [h, min] = ora.split(':').map(Number);
  const comeUtc = Date.UTC(a, m - 1, g, h, min);
  let istante = comeUtc;
  for (let i = 0; i < 2; i++) {
    const p = parti(new Date(istante));
    const letto = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
    istante += comeUtc - letto;
  }
  return new Date(istante);
}

/** "martedì 15 dicembre" per una data "AAAA-MM-GG". */
export function giornoEsteso(data: string): string {
  const [a, m, g] = data.split('-').map(Number);
  return new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date(Date.UTC(a, m - 1, g)));
}

/** "9:00" da "09:00" o "09:00:00": l'ora come si scrive in italiano. */
export function oraBreve(ora: string): string {
  const [h, m] = ora.split(':');
  return `${Number(h)}:${m}`;
}
