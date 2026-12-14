/**
 * Formati di visualizzazione condivisi: importi e date di calendario.
 */

/**
 * Importo in euro con due decimali nella convenzione italiana, es. "€ 12,50"
 * e "€ 1.200,00": virgola per i decimali, punto per le migliaia. Accetta anche
 * i DECIMAL che Postgres serializza come stringa.
 */
const formatoImporto = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function euro(valore: number | string | null | undefined): string {
  return `€ ${formatoImporto.format(Number(valore ?? 0))}`;
}

/**
 * La parte "YYYY-MM-DD" di una data, che dal backend può arrivare anche come
 * ISO completa; stringa vuota se assente.
 */
export function dataIso(valore: string | null | undefined): string {
  return valore ? String(valore).split('T')[0] : '';
}

/**
 * Oggi come data di calendario locale, "YYYY-MM-DD". Non toISOString(), che è
 * in UTC: fra mezzanotte e le due di notte in Italia darebbe il giorno prima.
 */
export function oggiIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "2026-07-14" → "14-07-2026". */
export function dataItaliana(valore: string | null | undefined): string {
  const iso = dataIso(valore);
  if (!iso) return '';
  const [anno, mese, giorno] = iso.split('-');
  return `${giorno}-${mese}-${anno}`;
}

/**
 * Importo scritto dall'utente in un campo (spec 022, R4–R5): virgola o punto
 * come separatore dei decimali, al più due decimali, niente separatore delle
 * migliaia. "12,50", "12.5" e "12" danno il numero; vuoto, "1.234,50",
 * "12,505", "-3" e lettere danno null. È la sola lettura degli importi: un
 * parseFloat leggerebbe "12,50" come 12 senza dire niente.
 */
export function leggiImporto(testo: string | null | undefined): number | null {
  const pulito = String(testo ?? '').trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(pulito)) return null;
  return Number(pulito.replace(',', '.'));
}

/**
 * Un importo salvato, da rimettere in un campo per la modifica (R6): "12,50".
 * Senza separatore delle migliaia, perché leggiImporto non lo accetta.
 */
export function importoInCampo(valore: number | string | null | undefined): string {
  if (valore === null || valore === undefined || valore === '') return '';
  const n = Number(valore);
  return Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '';
}

/**
 * Numero scritto dall'utente con virgola o punto e al più `decimali` cifre
 * dopo il separatore (es. la percentuale di ricarica, R7); null se non lo è.
 */
export function leggiDecimale(testo: string | null | undefined, decimali: number): number | null {
  const pulito = String(testo ?? '').trim();
  const regola = decimali > 0 ? new RegExp(`^\\d+([.,]\\d{1,${decimali}})?$`) : /^\d+$/;
  if (!regola.test(pulito)) return null;
  return Number(pulito.replace(',', '.'));
}

/** Numero da mostrare in un campo con la virgola (es. 7.5 → "7,5"). */
export function decimaleInCampo(valore: number | string | null | undefined): string {
  if (valore === null || valore === undefined || valore === '') return '';
  const n = Number(valore);
  return Number.isFinite(n) ? String(n).replace('.', ',') : '';
}
