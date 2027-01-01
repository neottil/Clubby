/**
 * Tesseramento al club: rinnovi con la loro scadenza e la quota pagata.
 *
 * La quota si paga come un incontro (spec 025): se il socio ha un voucher si
 * scala dal credito con un addebito collegato al rinnovo, e non è una voce da
 * registrare perché la ricevuta l'ha già avuta la ricarica; senza voucher resta
 * una voce registrabile (vedi documenti/voci.service.ts). Quale delle due lo
 * dice `dal_voucher`, fissato al rinnovo.
 */

import { query, withTransaction, type QueryFn } from '../db/client.js';
import { BadRequestError, ConflictError, NotFoundError } from '../middleware/auth.js';
import { getSocioById } from './soci.service.js';
import { annoAperto, anniAperti } from './anni.service.js';
import { voceGiaEmessa } from './documenti/voci.service.js';
import {
  getVoucherBySocioId,
  createMovimento,
  getMovimentoByTesseramentoId,
} from './vouchers.service.js';
import { leggiImpostazioni } from './impostazioni.service.js';
import { dataValida } from '../util/date.js';
import { limiteEOffset, direzione } from '../util/paginazione.js';
import { condizioniRicerca } from '../util/ricerca.js';

export interface Tesseramento {
  id: string;
  socio_id: string;
  data_rinnovo: string;
  scadenza: string;
  importo: number;
  /** null sui tesseramenti registrati prima che il numero si chiedesse. */
  numero_tessera: string | null;
  /**
   * Se la quota è stata scalata dal voucher (spec 025). Fissato al rinnovo:
   * un voucher creato dopo non lo cambia. Un rinnovo dal voucher non è mai una
   * voce da registrare.
   */
  dal_voucher: boolean;
  created_at: string;
  /** Stato della riga rispetto a oggi; presente solo nello storico. */
  stato?: StatoTesseramento;
  /**
   * Se l'admin può modificare o eliminare questo rinnovo: è il più recente
   * del socio, il suo anno è aperto e non è in una ricevuta emessa (spec 025,
   * R8). Solo nello storico. Lo calcola il backend perché a modulo ricevute
   * spento il frontend non vede le ricevute, che contano lo stesso.
   */
  modificabile?: boolean;
  /** L'addebito sul voucher, nella risposta di un rinnovo che lo ha creato. */
  movimento_id?: string | null;
  /**
   * La ricevuta che comprende questa quota, quando ce n'è una. Presenti solo
   * nello storico di un socio e a modulo ricevute attivo.
   */
  documento_id?: string | null;
  documento_anno?: number | null;
  documento_numero?: number | null;
}

/** Riga della tabella Tesseramenti: un socio e il suo ultimo rinnovo. */
export interface SituazioneTesseramento {
  socio_id: string;
  nome: string;
  cognome: string;
  /** null se il socio non è mai stato tesserato. */
  ultimo_rinnovo: string | null;
  scadenza: string | null;
  /** Numero del tesseramento più recente: null se non ne ha uno o mai tesserato. */
  numero_tessera: string | null;
  rinnovi: number;
}

export interface RinnovoInput {
  socio_id: string;
  /** Nuova scadenza, "YYYY-MM-DD". */
  scadenza: string;
  /** Omessa = oggi. */
  data_rinnovo?: string;
  /** Omesso = quota configurata nelle impostazioni. */
  importo?: number;
  /** Il numero stampato sulla tessera: obbligatorio. */
  numero_tessera?: unknown;
}

/** I campi di un rinnovo che l'admin può correggere (spec 025, R8). */
export interface ModificaTesseramentoInput {
  data_rinnovo?: unknown;
  scadenza?: unknown;
  importo?: unknown;
  numero_tessera?: unknown;
}

/** Lunghezza massima del numero di tessera, come la colonna. */
export const LUNGHEZZA_NUMERO_TESSERA = 30;

/**
 * Il numero di tessera ripulito e controllato. Testo e non intero: i numeri
 * degli enti hanno prefissi, lettere e zeri iniziali.
 */
function numeroTessera(valore: unknown): string {
  const numero = typeof valore === 'string' ? valore.trim() : '';
  if (!numero) throw new BadRequestError('numero_tessera è obbligatorio');
  if (numero.length > LUNGHEZZA_NUMERO_TESSERA) {
    throw new BadRequestError(`numero_tessera può avere al massimo ${LUNGHEZZA_NUMERO_TESSERA} caratteri`);
  }
  return numero;
}


/**
 * Un numero di tessera appartiene a un solo socio; lo stesso socio lo riusa
 * nei rinnovi. Da chiamare dentro la transazione che poi scrive il numero.
 *
 * Il lock consultivo sul numero serve perché il lock sulla riga del socio non
 * basta: due soci diversi che registrano insieme lo stesso numero bloccano
 * due righe diverse, e nessuno dei due vedrebbe l'altro.
 */
async function verificaNumeroLibero(q: QueryFn, numero: string, socioId: string): Promise<void> {
  await q(`SELECT pg_advisory_xact_lock(hashtext(:numero))`, { numero });
  const altro = await q(
    `SELECT s.nome, s.cognome FROM tesseramento t JOIN socio s ON s.id = t.socio_id
      WHERE t.numero_tessera = :numero AND t.socio_id <> :socioId
      LIMIT 1`,
    { numero, socioId }
  );
  if (altro.rows.length > 0) {
    const { nome, cognome } = altro.rows[0];
    throw new ConflictError(`Il numero di tessera ${numero} è già di ${nome} ${cognome}`);
  }
}


/** Tutti i soci, ciascuno con l'ultima scadenza (null se mai tesserato). */
export async function listSituazioneTesseramenti(): Promise<SituazioneTesseramento[]> {
  const result = await query(
    `SELECT s.id AS socio_id, s.nome, s.cognome,
            ultimo.data_rinnovo AS ultimo_rinnovo, ultimo.scadenza, ultimo.numero_tessera,
            (SELECT COUNT(*) FROM tesseramento t WHERE t.socio_id = s.id) AS rinnovi
     FROM socio s
     LEFT JOIN LATERAL (
       SELECT data_rinnovo, scadenza, numero_tessera FROM tesseramento t
       WHERE t.socio_id = s.id
       ORDER BY scadenza DESC, created_at DESC
       LIMIT 1
     ) ultimo ON TRUE
     ORDER BY s.cognome, s.nome`,
    {}
  );
  return result.rows.map(r => ({ ...r, rinnovi: Number(r.rinnovi) }) as SituazioneTesseramento);
}

/** Stato del tesseramento di un socio, rispetto a oggi. */
export type StatoTesseramento = 'attivo' | 'in_scadenza' | 'scaduto' | 'mai';
const STATI: readonly StatoTesseramento[] = ['attivo', 'in_scadenza', 'scaduto', 'mai'];

/** Entro quanti giorni dalla scadenza un tesseramento è "in scadenza". */
export const GIORNI_PREAVVISO = 30;

/**
 * Lo stato di una scadenza, calcolato dal database. Una regola sola per la
 * pagina Tesseramenti dell'admin e per lo storico che legge il socio: due
 * calcoli diversi darebbero ai due uno stato diverso. Richiede il parametro
 * :preavviso.
 */
function statoSql(scadenza: string): string {
  return `CASE
               WHEN ${scadenza} IS NULL THEN 'mai'
               WHEN ${scadenza} < CURRENT_DATE THEN 'scaduto'
               WHEN ${scadenza} <= CURRENT_DATE + CAST(:preavviso AS INTEGER) THEN 'in_scadenza'
               ELSE 'attivo'
             END`;
}

export interface RigaTesseramento extends SituazioneTesseramento {
  stato: StatoTesseramento;
}

export interface ListTesseramentiOptions {
  /** Ricerca parola per parola su cognome e nome. */
  q?: string;
  stato?: string;
  sort?: string;
  dir?: string;
  limit?: number;
  offset?: number;
}

// Whitelist delle colonne ordinabili. Lo stato si ordina per urgenza, non
// alfabeticamente: prima gli scaduti, poi quelli in scadenza.
const ORDINAMENTO_TESSERAMENTI: Record<string, string[]> = {
  socioNome:      ['cognome', 'nome'],
  ultimo_rinnovo: ['ultimo_rinnovo'],
  scadenza:       ['scadenza'],
  stato:          [`CASE stato WHEN 'scaduto' THEN 0 WHEN 'in_scadenza' THEN 1 WHEN 'attivo' THEN 2 ELSE 3 END`],
  rinnovi:        ['rinnovi'],
};

/**
 * Tesseramenti di tutti i soci, a pagine, con lo stato calcolato dal
 * database. Restituisce anche quanti soci ci sono in ogni stato, su tutti i
 * soci e non sulla sola pagina: sono i numeri del filtro per stato.
 */
export async function listTesseramentiPaginati(options: ListTesseramentiOptions = {}): Promise<{
  rows: RigaTesseramento[];
  total: number;
  conteggi: Record<StatoTesseramento, number>;
}> {
  const { limit, offset } = limiteEOffset(options);
  const params: Record<string, unknown> = { limit, offset, preavviso: GIORNI_PREAVVISO };

  const where = condizioniRicerca(options.q, ['cognome', 'nome'], params);
  if (options.stato) {
    if (!STATI.includes(options.stato as StatoTesseramento)) {
      throw new BadRequestError(`stato non valido. Valori ammessi: ${STATI.join(', ')}`);
    }
    where.push('stato = :stato');
    params.stato = options.stato;
  }

  const colonne = ORDINAMENTO_TESSERAMENTI[options.sort ?? ''] ?? ORDINAMENTO_TESSERAMENTI.socioNome;
  const dir = direzione(options.dir);
  // NULLS LAST: chi non è mai stato tesserato resta in fondo in entrambe le
  // direzioni, invece di comparire in cima ordinando per data decrescente.
  const orderBy = [...colonne.map(c => `${c} ${dir} NULLS LAST`), 'socio_id'].join(', ');

  // Stessa situazione di listSituazioneTesseramenti, più lo stato. Le date sono
  // confrontate dal database: nessuna conversione di fuso in mezzo.
  const situazione = `
    WITH t AS (
      SELECT s.id AS socio_id, s.nome, s.cognome,
             ultimo.data_rinnovo AS ultimo_rinnovo, ultimo.scadenza,
             ultimo.numero_tessera,
             CAST((SELECT COUNT(*) FROM tesseramento x WHERE x.socio_id = s.id) AS INTEGER) AS rinnovi,
             ${statoSql('ultimo.scadenza')} AS stato
      FROM socio s
      LEFT JOIN LATERAL (
        SELECT data_rinnovo, scadenza, numero_tessera FROM tesseramento x
        WHERE x.socio_id = s.id
        ORDER BY scadenza DESC, created_at DESC
        LIMIT 1
      ) ultimo ON TRUE
    )`;

  const [pagina, perStato] = await Promise.all([
    query(
      `${situazione}
       SELECT *, COUNT(*) OVER() AS total_count
       FROM t
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY ${orderBy}
       LIMIT :limit OFFSET :offset`,
      params
    ),
    // CAST e non "::int": il convertitore dei parametri con nome leggerebbe
    // ":int" come un parametro (vedi db/client.ts).
    query(`${situazione} SELECT stato, CAST(COUNT(*) AS INTEGER) AS n FROM t GROUP BY stato`, { preavviso: GIORNI_PREAVVISO }),
  ]);

  const conteggi: Record<StatoTesseramento, number> = { attivo: 0, in_scadenza: 0, scaduto: 0, mai: 0 };
  for (const r of perStato.rows) conteggi[r.stato as StatoTesseramento] = Number(r.n);

  const total = pagina.rows.length > 0 ? Number(pagina.rows[0].total_count) : 0;
  const rows = pagina.rows.map(row => {
    const { total_count: _n, ...riga } = row as Record<string, unknown>;
    return riga as unknown as RigaTesseramento;
  });
  return { rows, total, conteggi };
}

/**
 * Rinnovi di un socio, dal più recente, ciascuno con il proprio stato: quello
 * della prima riga è lo stato del socio ("mai" se lo storico è vuoto).
 */
export async function storicoTesseramenti(
  socioId: string,
  conDocumento = false
): Promise<Tesseramento[]> {
  await getSocioById(socioId);
  // Le giunture della ricevuta si aggiungono solo a modulo attivo (lo decide
  // il chiamante): a modulo spento i campi non devono comparire affatto.
  // L'indice unico su (tipo, riferimento_id) garantisce al più una riga per
  // rinnovo, quindi la giuntura non duplica lo storico.
  //
  // `modificabile` guarda la ricevuta anche a modulo spento: una ricevuta
  // emessa quando il modulo era acceso blocca la modifica lo stesso. La
  // giuntura per calcolarlo è quindi sempre presente; in uscita compaiono i
  // campi del documento solo se richiesti. Stessa regola di
  // verificaModificabile, che è il controllo vero sulla scrittura.
  const result = await query(
    `SELECT t.*, ${statoSql('t.scadenza')} AS stato,
            d.documento_id, doc.anno AS documento_anno, doc.numero AS documento_numero,
            (ROW_NUMBER() OVER (ORDER BY t.scadenza DESC, t.created_at DESC) = 1
               AND d.id IS NULL
               AND NOT EXISTS (SELECT 1 FROM anno_chiuso c
                                WHERE c.anno = CAST(EXTRACT(YEAR FROM t.data_rinnovo) AS INTEGER))
            ) AS modificabile
       FROM tesseramento t
       LEFT JOIN documento_emesso_voce d ON d.tipo = 'tesseramento' AND d.riferimento_id = t.id
       LEFT JOIN documento doc ON doc.id = d.documento_id
      WHERE t.socio_id = :socioId
      ORDER BY t.scadenza DESC, t.created_at DESC`,
    { socioId, preavviso: GIORNI_PREAVVISO }
  );
  return result.rows.map(row => {
    if (conDocumento) return row as unknown as Tesseramento;
    const { documento_id: _d, documento_anno: _a, documento_numero: _n, ...riga } = row as Record<string, unknown>;
    return riga as unknown as Tesseramento;
  });
}

/**
 * Registra un rinnovo. La nuova scadenza deve seguire sia la data del rinnovo
 * sia la scadenza precedente: un "rinnovo" che accorcia il tesseramento è
 * quasi certamente un errore di battitura, e lo storico non si corregge
 * cancellando righe.
 */
export async function rinnovaTesseramento(input: RinnovoInput): Promise<Tesseramento> {
  if (!input.socio_id) throw new BadRequestError('socio_id è obbligatorio');
  if (!dataValida(input.scadenza)) throw new BadRequestError('scadenza è obbligatoria, nel formato YYYY-MM-DD');
  if (input.data_rinnovo !== undefined && input.data_rinnovo !== null && !dataValida(input.data_rinnovo)) {
    throw new BadRequestError('data_rinnovo deve essere nel formato YYYY-MM-DD');
  }

  const numero = numeroTessera(input.numero_tessera);
  await getSocioById(input.socio_id);

  const importo = input.importo === undefined || input.importo === null
    ? (await leggiImpostazioni()).quota_tesseramento
    : Number(input.importo);
  if (!Number.isFinite(importo) || importo < 0) {
    throw new BadRequestError('importo deve essere >= 0');
  }

  return withTransaction(async (q) => {
    // Blocca la riga del socio: due rinnovi simultanei leggerebbero la stessa
    // scadenza precedente e passerebbero entrambi il controllo.
    await q(`SELECT id FROM socio WHERE id = :socioId FOR UPDATE`, { socioId: input.socio_id });
    // Un rinnovo datato in un anno chiuso non si registra (spec 015).
    await annoAperto(input.data_rinnovo, q);

    // Confronti fra date fatti dal database, sulle stesse DATE che salva:
    // nessuna conversione di fuso in mezzo.
    const verifica = await q(
      `SELECT CAST(:scadenza AS DATE) > COALESCE(CAST(:dataRinnovo AS DATE), CURRENT_DATE) AS dopo_rinnovo,
              CAST(:scadenza AS DATE) > COALESCE(MAX(scadenza), CAST(:scadenza AS DATE) - 1) AS dopo_precedente,
              to_char(MAX(scadenza), 'DD/MM/YYYY') AS precedente
       FROM tesseramento WHERE socio_id = :socioId`,
      { scadenza: input.scadenza, dataRinnovo: input.data_rinnovo ?? null, socioId: input.socio_id }
    );
    const { dopo_rinnovo, dopo_precedente, precedente } = verifica.rows[0];
    if (!dopo_rinnovo) {
      throw new BadRequestError('La scadenza deve essere successiva alla data del rinnovo');
    }
    if (!dopo_precedente) {
      throw new BadRequestError(`La nuova scadenza deve essere successiva a quella attuale (${precedente})`);
    }
    await verificaNumeroLibero(q, numero, input.socio_id);

    // Come un incontro (spec 025): con un voucher la quota si scala da lì,
    // anche sotto zero; la conferma la chiede l'interfaccia. La scelta si
    // fissa qui, una volta, in dal_voucher.
    const voucher = await getVoucherBySocioId(input.socio_id, q);
    const result = await q(
      `INSERT INTO tesseramento (socio_id, data_rinnovo, scadenza, importo, numero_tessera, dal_voucher)
       VALUES (:socioId, COALESCE(CAST(:dataRinnovo AS DATE), CURRENT_DATE), CAST(:scadenza AS DATE), :importo, :numero, :dalVoucher)
       RETURNING *`,
      {
        socioId: input.socio_id, dataRinnovo: input.data_rinnovo ?? null, scadenza: input.scadenza,
        importo, numero, dalVoucher: voucher !== null,
      }
    );
    const tesseramento = result.rows[0] as unknown as Tesseramento;

    let movimentoId: string | null = null;
    // Quota 0: nessun addebito (un addebito ha un importo negativo), e il
    // rinnovo resta comunque fuori dalle voci grazie a dal_voucher.
    if (voucher && importo > 0) {
      const movimento = await createMovimento(voucher.id, {
        importo: -importo,
        descrizione: descrizioneAddebito(numero, tesseramento.scadenza),
        tesseramento_id: tesseramento.id,
        tipo: 'addebito',
        data_movimento: tesseramento.data_rinnovo,
      }, q);
      movimentoId = movimento.id;
    }
    return { ...tesseramento, movimento_id: movimentoId };
  });
}

/**
 * Descrizione dell'addebito di un rinnovo: "Tesseramento n. 1234 fino al
 * 31/08/2027". Unico punto in cui si compone, per il rinnovo e per la sua
 * modifica, come descrizioneAddebito degli incontri. La scadenza arriva come
 * "YYYY-MM-DD" (le DATE escono come stringhe, vedi db/client.ts).
 */
function descrizioneAddebito(numero: string, scadenza: string): string {
  const [anno, mese, giorno] = scadenza.slice(0, 10).split('-');
  return `Tesseramento n. ${numero} fino al ${giorno}/${mese}/${anno}`;
}

/**
 * Il rinnovo, se l'admin può ancora cambiarlo (spec 025, R8): il più recente
 * del socio, in un anno aperto, non in una ricevuta emessa. Altrimenti 409 con
 * il motivo. Da chiamare dentro la transazione della scrittura: blocca la riga
 * del socio, come il rinnovo, perché un rinnovo che arrivasse insieme
 * cambierebbe quale sia il più recente.
 */
async function rinnovoModificabile(q: QueryFn, id: string, dateNuove: unknown[] = []): Promise<Tesseramento> {
  const trovato = await q(`SELECT * FROM tesseramento WHERE id = :id`, { id });
  if (trovato.rows.length === 0) throw new NotFoundError('Tesseramento non trovato');
  const attuale = trovato.rows[0] as unknown as Tesseramento;

  await q(`SELECT id FROM socio WHERE id = :socioId FOR UPDATE`, { socioId: attuale.socio_id });
  // Prima degli altri controlli, come per gli incontri: in un anno chiuso non
  // si tocca niente, e il motivo da dire è quello.
  await anniAperti([attuale.data_rinnovo, ...dateNuove], q);

  const ultimo = await q(
    `SELECT id FROM tesseramento WHERE socio_id = :socioId
      ORDER BY scadenza DESC, created_at DESC LIMIT 1`,
    { socioId: attuale.socio_id }
  );
  if (ultimo.rows[0]?.id !== id) {
    throw new ConflictError('Si può cambiare solo il rinnovo più recente del socio');
  }
  if (await voceGiaEmessa('tesseramento', id, q)) {
    throw new ConflictError('Per questo rinnovo è già stata emessa una ricevuta: non si può più cambiare');
  }
  return attuale;
}

/**
 * Corregge data, scadenza, quota (e numero) del rinnovo più recente (spec
 * 025, R8–R10). Se la quota era stata scalata dal voucher, l'addebito segue
 * nella stessa transazione, e con lui il saldo: importo, data e descrizione;
 * quota portata a 0 → l'addebito sparisce, da 0 a un importo → nasce.
 */
export async function modificaTesseramento(id: string, input: ModificaTesseramentoInput): Promise<Tesseramento> {
  if (input.data_rinnovo !== undefined && !dataValida(input.data_rinnovo)) {
    throw new BadRequestError('data_rinnovo deve essere nel formato YYYY-MM-DD');
  }
  if (input.scadenza !== undefined && !dataValida(input.scadenza)) {
    throw new BadRequestError('scadenza deve essere nel formato YYYY-MM-DD');
  }
  let importo: number | undefined;
  if (input.importo !== undefined) {
    importo = input.importo === null || input.importo === '' ? NaN : Number(input.importo);
    if (!Number.isFinite(importo) || importo < 0) throw new BadRequestError('importo deve essere >= 0');
  }
  const numero = input.numero_tessera !== undefined ? numeroTessera(input.numero_tessera) : undefined;

  return withTransaction(async (q) => {
    const attuale = await rinnovoModificabile(q, id, [input.data_rinnovo]);

    const dataRinnovo = (input.data_rinnovo as string | undefined) ?? attuale.data_rinnovo;
    const scadenza = (input.scadenza as string | undefined) ?? attuale.scadenza;
    // Le stesse regole del rinnovo, contro il rinnovo precedente e non contro
    // se stesso.
    const verifica = await q(
      `SELECT CAST(:scadenza AS DATE) > CAST(:dataRinnovo AS DATE) AS dopo_rinnovo,
              CAST(:scadenza AS DATE) > COALESCE(MAX(scadenza), CAST(:scadenza AS DATE) - 1) AS dopo_precedente,
              to_char(MAX(scadenza), 'DD/MM/YYYY') AS precedente
         FROM tesseramento WHERE socio_id = :socioId AND id <> :id`,
      { scadenza, dataRinnovo, socioId: attuale.socio_id, id }
    );
    const { dopo_rinnovo, dopo_precedente, precedente } = verifica.rows[0];
    if (!dopo_rinnovo) throw new BadRequestError('La scadenza deve essere successiva alla data del rinnovo');
    if (!dopo_precedente) {
      throw new BadRequestError(`La scadenza deve essere successiva a quella del rinnovo precedente (${precedente})`);
    }
    if (numero !== undefined) await verificaNumeroLibero(q, numero, attuale.socio_id);

    const result = await q(
      `UPDATE tesseramento
          SET data_rinnovo = CAST(:dataRinnovo AS DATE), scadenza = CAST(:scadenza AS DATE),
              importo = :importo, numero_tessera = :numero
        WHERE id = :id
        RETURNING *`,
      {
        id, dataRinnovo, scadenza,
        importo: importo ?? attuale.importo,
        numero: numero ?? attuale.numero_tessera,
      }
    );
    const aggiornato = result.rows[0] as unknown as Tesseramento;

    if (aggiornato.dal_voucher) await allineaAddebito(q, aggiornato);
    return aggiornato;
  });
}

/**
 * Porta l'addebito di un rinnovo dal voucher allo stato del rinnovo. Il
 * movimento non ha una modifica propria: si riscrive da qui, come quello di
 * un incontro da incontri.service.
 */
async function allineaAddebito(q: QueryFn, t: Tesseramento): Promise<void> {
  const movimento = await getMovimentoByTesseramentoId(t.id, q);
  const importo = Number(t.importo);
  const descrizione = descrizioneAddebito(t.numero_tessera ?? '', t.scadenza);

  if (importo === 0) {
    if (movimento) await q(`DELETE FROM movimento_voucher WHERE id = :id`, { id: movimento.id });
    return;
  }
  if (movimento) {
    await q(
      `UPDATE movimento_voucher
          SET importo = :importo, data_movimento = CAST(:data AS DATE), descrizione = :descrizione
        WHERE id = :id`,
      { id: movimento.id, importo: -importo, data: t.data_rinnovo, descrizione }
    );
    return;
  }
  // Da 0 a un importo: l'addebito nasce ora, sul voucher che il socio ha. Un
  // voucher non si elimina, quindi c'è: il controllo resta per prudenza.
  const voucher = await getVoucherBySocioId(t.socio_id, q);
  if (voucher) {
    await createMovimento(voucher.id, {
      importo: -importo, descrizione, tesseramento_id: t.id, tipo: 'addebito', data_movimento: t.data_rinnovo,
    }, q);
  }
}

/**
 * Elimina il rinnovo più recente, alle condizioni della modifica (spec 025,
 * R12). L'addebito sul voucher se ne va nella stessa DELETE (ON DELETE
 * CASCADE su movimento_voucher.tesseramento_id), e il saldo torna com'era.
 */
export async function eliminaTesseramento(id: string): Promise<void> {
  return withTransaction(async (q) => {
    await rinnovoModificabile(q, id);
    await q(`DELETE FROM tesseramento WHERE id = :id`, { id });
  });
}

/**
 * Corregge o aggiunge il numero di tessera, e solo sul tesseramento in corso:
 * il più recente del socio, con la scadenza non ancora passata. I tesseramenti
 * chiusi sono storia, e un socio scaduto prende il numero nuovo rinnovando.
 * Date e quota non si toccano da qui: per quelle c'è modificaTesseramento,
 * sul solo rinnovo più recente e senza ricevuta (spec 025).
 */
export async function correggiNumeroTessera(id: string, valore: unknown): Promise<Tesseramento> {
  const numero = numeroTessera(valore);

  return withTransaction(async (q) => {
    const trovato = await q(`SELECT socio_id, data_rinnovo FROM tesseramento WHERE id = :id`, { id });
    if (trovato.rows.length === 0) throw new NotFoundError('Tesseramento non trovato');
    const socioId = trovato.rows[0].socio_id as string;
    // Il numero di tessera è dell'anno del rinnovo: chiuso quell'anno, non
    // cambia più, anche se la tessera è ancora in corso (spec 015).
    await annoAperto(trovato.rows[0].data_rinnovo, q);

    // Stesso lock del rinnovo: un rinnovo che arrivasse insieme cambierebbe
    // quale sia il tesseramento in corso fra la verifica e la scrittura.
    await q(`SELECT id FROM socio WHERE id = :socioId FOR UPDATE`, { socioId });
    const inCorso = await q(
      `SELECT id FROM tesseramento
        WHERE socio_id = :socioId AND scadenza >= CURRENT_DATE
        ORDER BY scadenza DESC, created_at DESC
        LIMIT 1`,
      { socioId }
    );
    // Il più recente con scadenza futura è il più recente in assoluto: un
    // tesseramento più recente avrebbe una scadenza ancora più avanti.
    if (inCorso.rows[0]?.id !== id) {
      throw new ConflictError('Si può correggere solo il numero del tesseramento in corso');
    }
    await verificaNumeroLibero(q, numero, socioId);

    const result = await q(
      `UPDATE tesseramento SET numero_tessera = :numero WHERE id = :id RETURNING *`,
      { numero, id }
    );
    const aggiornato = result.rows[0] as unknown as Tesseramento;
    // Il numero è nella descrizione dell'addebito (spec 025, R7).
    if (aggiornato.dal_voucher) await allineaAddebito(q, aggiornato);
    return aggiornato;
  });
}
