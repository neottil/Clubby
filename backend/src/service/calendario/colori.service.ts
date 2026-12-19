/**
 * Il colore di ogni istruttore nel calendario (spec 023, R36 e R36-bis).
 *
 * Una tavolozza fissa di 12 colori, tutti con contrasto almeno 4,5:1 sia
 * col bianco sia con la loro tinta chiara: il testo dentro i blocchi è bianco
 * o nel colore stesso su sfondo tenue, e deve leggersi in entrambi i casi. Il colore è UNICO nel club (il
 * vincolo UNIQUE di istruttore_colore): due istruttori con lo stesso colore
 * renderebbero il calendario dell'admin illeggibile.
 *
 * Chi diventa istruttore riceve il primo colore libero la prima volta che
 * serve (elenco istruttori o calendario); l'admin lo cambia da Impostazioni.
 * Gli account vivono nell'authorizer, quindi chi è istruttore OGGI lo dice
 * chi chiama, con l'elenco preso dall'authorizer: una riga di un ex
 * istruttore non blocca il suo colore per sempre.
 */

import { query, withTransaction, type QueryFn } from '../../db/client.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../middleware/auth.js';

export interface ColoreTavolozza {
  colore: string;
  nome: string;
}

// L'ordine conta: chi diventa istruttore prende il primo colore libero, e i
// club hanno quasi sempre pochi istruttori. I primi colori sono quindi i più
// lontani fra loro, anche per chi non distingue rosso e verde.
export const TAVOLOZZA: readonly ColoreTavolozza[] = [
  { colore: '#192DFD', nome: 'Blu' },
  { colore: '#B83B07', nome: 'Arancio' },
  { colore: '#00544D', nome: 'Petrolio' },
  { colore: '#AC31A1', nome: 'Fucsia' },
  { colore: '#1800B8', nome: 'Indaco' },
  { colore: '#862108', nome: 'Mattone' },
  { colore: '#6F4CC5', nome: 'Viola' },
  { colore: '#C20C67', nome: 'Lampone' },
  { colore: '#105B88', nome: 'Oceano' },
  { colore: '#36430A', nome: 'Oliva' },
  { colore: '#22683B', nome: 'Verde' },
  { colore: '#82510D', nome: 'Ocra' },
];

const IN_TAVOLOZZA = new Set(TAVOLOZZA.map(t => t.colore));

/**
 * Il colore di chi resta senza: oltre il dodicesimo istruttore, o uno slot di
 * un ex istruttore il cui colore è passato ad altri. Grigio, fuori tavolozza.
 */
export const COLORE_SENZA = '#6b7280';

/**
 * Serializza le assegnazioni: due richieste contemporanee darebbero lo
 * stesso "primo colore libero" a due istruttori, e la seconda fallirebbe sul
 * vincolo UNIQUE con un 500.
 */
async function blocca(q: QueryFn): Promise<void> {
  await q(`SELECT pg_advisory_xact_lock(hashtext('istruttore_colore'))`);
}

/**
 * I colori salvati, solo quelli della tavolozza di oggi. Una riga con un
 * colore che la tavolozza non ha più (è cambiata il 17/12/2026) conta come
 * assente: l'istruttore riceve il primo colore libero, e la riga vecchia
 * viene sostituita alla prima assegnazione.
 */
async function righe(q: QueryFn): Promise<Map<string, string>> {
  const r = await q(`SELECT istruttore_id, colore FROM istruttore_colore`);
  return new Map(
    r.rows
      .map(x => [String(x.istruttore_id), String(x.colore)] as [string, string])
      .filter(([, c]) => IN_TAVOLOZZA.has(c))
  );
}

/**
 * Il colore di ogni istruttore attuale, assegnando il primo libero a chi non
 * ce l'ha. Restituisce anche i colori rimasti agli ex istruttori, che servono
 * ai loro slot passati. Gli attuali senza colore (più di 12) ricevono il
 * grigio, senza riga.
 */
export async function coloriIstruttori(attuali: string[]): Promise<Map<string, string>> {
  let colori = await righe(query);
  if (attuali.every(id => colori.has(id))) return colori;

  return withTransaction(async q => {
    await blocca(q);
    // Via le righe con un colore fuori tavolozza: libera l'istruttore_id
    // per l'INSERT qui sotto.
    await q(
      `DELETE FROM istruttore_colore WHERE NOT (colore = ANY(CAST(:tavolozza AS TEXT[])))`,
      { tavolozza: [...IN_TAVOLOZZA] }
    );
    colori = await righe(q);
    const attualiSet = new Set(attuali);
    for (const id of attuali) {
      if (colori.has(id)) continue;
      const presiDaAttuali = new Set([...colori].filter(([i]) => attualiSet.has(i)).map(([, c]) => c));
      const libero = TAVOLOZZA.find(t => !presiDaAttuali.has(t.colore));
      if (!libero) continue;
      // Il colore può essere ancora sulla riga di un ex istruttore: passa al
      // nuovo, e gli slot passati di quello diventano grigi.
      await q(`DELETE FROM istruttore_colore WHERE colore = :colore`, { colore: libero.colore });
      for (const [i, c] of colori) if (c === libero.colore) colori.delete(i);
      await q(
        `INSERT INTO istruttore_colore (istruttore_id, colore) VALUES (:id, :colore)`,
        { id, colore: libero.colore }
      );
      colori.set(id, libero.colore);
    }
    return colori;
  });
}

/** Il colore da mostrare per un istruttore: il suo, o il grigio. */
export function coloreDi(colori: Map<string, string>, istruttoreId: string): string {
  return colori.get(istruttoreId) ?? COLORE_SENZA;
}

/** La tavolozza per l'admin, con chi ha ciascun colore fra gli istruttori attuali. */
export async function tavolozzaConAssegnazioni(attuali: string[]): Promise<Array<ColoreTavolozza & { istruttore_id: string | null }>> {
  const colori = await coloriIstruttori(attuali);
  const attualiSet = new Set(attuali);
  const perColore = new Map<string, string>();
  for (const [id, c] of colori) if (attualiSet.has(id)) perColore.set(c, id);
  return TAVOLOZZA.map(t => ({ ...t, istruttore_id: perColore.get(t.colore) ?? null }));
}

/**
 * L'admin sceglie il colore di un istruttore. 400 fuori tavolozza, 404 se
 * l'account non è un istruttore, 409 se il colore è già di un altro
 * istruttore attuale (quello di un ex istruttore si riprende).
 */
export async function impostaColore(istruttoreId: string, colore: unknown, attuali: string[]): Promise<string> {
  const scelto = typeof colore === 'string' ? colore.toUpperCase() : '';
  if (!TAVOLOZZA.some(t => t.colore === scelto)) {
    throw new BadRequestError('Il colore deve essere uno di quelli della tavolozza');
  }
  if (!attuali.includes(istruttoreId)) throw new NotFoundError('Istruttore non trovato');

  return withTransaction(async q => {
    await blocca(q);
    const colori = await righe(q);
    const titolare = [...colori].find(([, c]) => c === scelto)?.[0];
    if (titolare && titolare !== istruttoreId) {
      if (attuali.includes(titolare)) {
        throw new ConflictError('Questo colore è già di un altro istruttore');
      }
      await q(`DELETE FROM istruttore_colore WHERE istruttore_id = :id`, { id: titolare });
    }
    await q(
      `INSERT INTO istruttore_colore (istruttore_id, colore) VALUES (:id, :colore)
       ON CONFLICT (istruttore_id) DO UPDATE SET colore = EXCLUDED.colore, updated_at = NOW()`,
      { id: istruttoreId, colore: scelto }
    );
    return scelto;
  });
}
