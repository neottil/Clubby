/**
 * L'anno come filtro degli elenchi e come unità di chiusura (spec 015).
 */

import { BadRequestError } from '../middleware/auth.js';

// Estremi ammessi per un anno chiesto dal client: fuori da qui è quasi certo
// un errore di battitura, e un anno di cinque cifre farebbe fallire il CAST a
// DATE con un errore del driver invece di un 400 leggibile.
const ANNO_MINIMO = 2000;
const ANNO_MASSIMO = 2100;

/**
 * L'anno dalla query string o dal percorso: undefined se assente, 400 se non
 * è un intero a quattro cifre nell'intervallo ammesso.
 */
export function leggiAnno(valore: string | undefined): number | undefined {
  if (valore === undefined || valore === '') return undefined;
  const anno = Number(valore);
  if (!/^\d{4}$/.test(valore) || anno < ANNO_MINIMO || anno > ANNO_MASSIMO) {
    throw new BadRequestError(`anno deve essere un anno fra ${ANNO_MINIMO} e ${ANNO_MASSIMO}`);
  }
  return anno;
}

/**
 * Primo e ultimo giorno dell'anno, inclusi.
 *
 * Un intervallo e non `EXTRACT(YEAR FROM data) = anno`: il confronto su un
 * intervallo usa gli indici sulla colonna data, l'estrazione dell'anno no.
 */
export function estremiAnno(anno: number): { da: string; a: string } {
  return { da: `${anno}-01-01`, a: `${anno}-12-31` };
}

/** L'anno di oggi, nel fuso del processo: lo stesso con cui le ricevute prendono la data. */
export function annoCorrente(): number {
  return new Date().getFullYear();
}

/** L'anno di una data "YYYY-MM-DD", o undefined se la stringa non ne ha uno. */
export function annoDi(data: unknown): number | undefined {
  if (typeof data !== 'string') return undefined;
  const m = /^(\d{4})-/.exec(data);
  return m ? Number(m[1]) : undefined;
}
