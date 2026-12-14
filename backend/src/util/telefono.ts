/**
 * Il telefono del socio in un'unica forma (spec 021).
 *
 * Si salva **senza spazi né separatori**: `333 123-4567` diventa
 * `3331234567`, `0039 333 1234567` diventa `+393331234567`. Il formato di
 * lettura (`333 123 4567`) è del frontend (`frontend/src/utils/telefono.ts`):
 * nel database una forma sola, così la ricerca confronta cifre con cifre e un
 * formato diverso domani non richiede un'altra migrazione.
 *
 * La migrazione `009_telefono_senza_spazi.sql` applica la stessa regola in SQL
 * ai numeri già salvati: chi cambia questa funzione deve sapere che i dati
 * esistenti sono stati scritti da quella.
 */

import { BadRequestError } from '../middleware/auth.js';

/** I separatori che si tolgono: spazi, punti, trattini, barre, parentesi. */
const SEPARATORI = /[\s.\-/()]/g;

/** Ammessi: un `+` iniziale facoltativo, poi cifre e separatori. */
const AMMESSO = /^\+?[0-9\s.\-/()]*$/;

export const MESSAGGIO_TELEFONO_NON_VALIDO =
  'Il telefono può contenere solo cifre, spazi e + . - / ( )';

/**
 * Il telefono nella forma da salvare: `null` se vuoto, 400 se contiene
 * caratteri non ammessi (lettere, un `+` in mezzo).
 *
 * `undefined` resta `undefined`: in una PATCH vuol dire "campo non inviato",
 * e il telefono salvato non si tocca.
 */
export function normalizzaTelefono(valore: unknown): string | null | undefined {
  if (valore === undefined) return undefined;
  if (valore === null) return null;
  if (typeof valore !== 'string') {
    throw new BadRequestError(MESSAGGIO_TELEFONO_NON_VALIDO);
  }
  const testo = valore.trim();
  if (testo === '') return null;
  if (!AMMESSO.test(testo)) {
    throw new BadRequestError(MESSAGGIO_TELEFONO_NON_VALIDO);
  }
  const compatto = testo.replace(SEPARATORI, '');
  // Solo separatori ("--", "()"): non c'è un numero, vale come vuoto.
  if (compatto === '' || compatto === '+') return null;
  return compatto.replace(/^0039/, '+39');
}

/**
 * Se una ricerca è un numero di telefono, il numero da cercare nella forma
 * salvata; altrimenti `null`, e la ricerca resta quella per parole.
 *
 * È un numero se ha almeno una cifra e nient'altro che cifre, separatori e un
 * `+` iniziale. Senza la cifra, "-" o "()" cercherebbero il telefono di tutti.
 * `0039` si legge `+39`, come al salvataggio.
 */
export function telefonoDaRicerca(q: string | undefined): string | null {
  const testo = (q ?? '').trim();
  if (!/[0-9]/.test(testo) || !AMMESSO.test(testo)) return null;
  return testo.replace(SEPARATORI, '').replace(/^0039/, '+39');
}
