/**
 * Il telefono come si legge (spec 021).
 *
 * Il backend lo salva senza spazi né separatori (`3331234567`,
 * `+393331234567`, vedi backend/src/util/telefono.ts); qui lo si mostra
 * formattato. Il formato è solo di lettura: cambiarlo non tocca i dati.
 *
 * - 10 cifre (un cellulare italiano): `333 123 4567`
 * - `+39` seguito da 10 cifre: `+39 333 123 4567`
 * - ogni altro numero (fissi, esteri, valori vecchi con lettere): com'è salvato
 */
export function formattaTelefono(telefono: string | null | undefined): string {
  if (!telefono) return '';
  const m = /^(\+39)?(\d{3})(\d{3})(\d{4})$/.exec(telefono);
  if (!m) return telefono;
  const [, prefisso, a, b, c] = m;
  return `${prefisso ? `${prefisso} ` : ''}${a} ${b} ${c}`;
}
