/**
 * Gli slot del calendario (spec 023): lettura per ruolo, creazione, modifica
 * ed eliminazione con le regole dei requisiti R3–R18.
 *
 * Uno slot NON è un incontro: non tocca voucher, Resoconti né ricevute. È il
 * programma di un istruttore, con i soci che partecipano.
 *
 * Le date sono "da muro" e "oggi" è quello del club (util/fuso.ts). Le ore
 * escono come "HH:MM": Postgres le dà come "HH:MM:SS", e il frontend non
 * deve sapere dei secondi che non esistono.
 *
 * ATTENZIONE alle query: `runQuery` tratta ogni `:parola` come un parametro,
 * quindi niente cast `::tipo` né orari scritti nel testo SQL (`'09:00'`). Si
 * usa CAST(... AS ...) e gli orari passano come parametri.
 */

import { query, withTransaction, type QueryFn } from '../../db/client.js';
import {
  type AuthContext,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../middleware/auth.js';
import { dataValida } from '../../util/date.js';
import { giorniFra, oggi, oraBreve } from '../../util/fuso.js';
import { verificaAbilitazione } from '../attivita.service.js';

/** Massimo intervallo di una lettura (R17): un mese con le settimane ai bordi. */
export const GIORNI_MASSIMI = 62;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

export interface PersonaSlot {
  id: string;
  nome: string;
  cognome: string;
}

/** Uno slot come esce dal database, prima di decidere chi vede cosa. */
export interface SlotCompleto {
  id: string;
  istruttore_id: string;
  data: string;
  tutto_il_giorno: boolean;
  ora_inizio: string | null;
  ora_fine: string | null;
  attivita: { id: string; nome: string };
  soci: PersonaSlot[];
}

/** Uno slot come lo riceve chi chiama (vedi `GET /api/calendario`). */
export interface SlotVisto {
  id: string;
  data: string;
  tutto_il_giorno: boolean;
  ora_inizio: string | null;
  ora_fine: string | null;
  attivita: { id: string; nome: string };
  istruttore_id: string;
  proprio: boolean;
  modificabile: boolean;
  eliminabile: boolean;
  /** Solo per il titolare e per l'admin (R14–R16). */
  soci?: PersonaSlot[];
}

const ora5 = (v: unknown): string | null => (v == null ? null : String(v).slice(0, 5));

// ---------------------------------------------------------------
// Lettura
// ---------------------------------------------------------------

/** Gli slot con i soci, dati gli id; nell'ordine di data e ora. */
async function slotPerId(ids: string[], q: QueryFn = query): Promise<SlotCompleto[]> {
  if (ids.length === 0) return [];
  const r = await q(
    `SELECT s.id, s.istruttore_id, s.data, s.tutto_il_giorno, s.ora_inizio, s.ora_fine,
            a.id AS attivita_id, a.nome AS attivita_nome,
            COALESCE(json_agg(json_build_object('id', so.id, 'nome', so.nome, 'cognome', so.cognome)
                       ORDER BY so.cognome, so.nome) FILTER (WHERE so.id IS NOT NULL), '[]') AS soci
       FROM calendario_slot s
       JOIN attivita a ON a.id = s.attivita_id
       LEFT JOIN calendario_slot_socio ss ON ss.slot_id = s.id
       LEFT JOIN socio so ON so.id = ss.socio_id
      WHERE s.id = ANY(:ids)
      GROUP BY s.id, a.id
      ORDER BY s.data, s.tutto_il_giorno DESC, s.ora_inizio, s.id`,
    { ids }
  );
  return r.rows.map(x => ({
    id: String(x.id),
    istruttore_id: String(x.istruttore_id),
    data: String(x.data),
    tutto_il_giorno: Boolean(x.tutto_il_giorno),
    ora_inizio: ora5(x.ora_inizio),
    ora_fine: ora5(x.ora_fine),
    attivita: { id: String(x.attivita_id), nome: String(x.attivita_nome) },
    soci: x.soci as PersonaSlot[],
  }));
}

export async function slotCompleto(id: string, q: QueryFn = query): Promise<SlotCompleto | null> {
  if (!UUID.test(id)) return null;
  return (await slotPerId([id], q))[0] ?? null;
}

/** Ciò che chi chiama vede di uno slot (R14–R16), con le azioni ammesse. */
export function comeLoVede(s: SlotCompleto, auth: AuthContext, adesso = oggi()): SlotVisto {
  const proprio = s.istruttore_id === auth.userId;
  const visto: SlotVisto = {
    id: s.id,
    data: s.data,
    tutto_il_giorno: s.tutto_il_giorno,
    ora_inizio: s.ora_inizio,
    ora_fine: s.ora_fine,
    attivita: s.attivita,
    istruttore_id: s.istruttore_id,
    proprio,
    // R12 e R13: modifica fino al giorno prima, eliminazione fino al giorno stesso.
    modificabile: proprio && s.data > adesso,
    eliminabile: proprio && s.data >= adesso,
  };
  if (proprio || auth.isAdmin) visto.soci = s.soci;
  return visto;
}

export interface FiltroElenco {
  da: unknown;
  a: unknown;
  istruttore_id?: unknown;
}

/**
 * Gli slot dell'intervallo che chi chiama può vedere:
 *   admin       tutti, filtrabili per istruttore (R16);
 *   istruttore  i propri, più quelli altrui in cui partecipa come socio (R15);
 *   socio       quelli in cui partecipa (R14).
 */
export async function elencaSlot(auth: AuthContext, filtro: FiltroElenco): Promise<SlotVisto[]> {
  const { da, a } = filtro;
  if (!dataValida(da) || !dataValida(a)) {
    throw new BadRequestError('da e a sono obbligatori, nel formato AAAA-MM-GG');
  }
  const giorni = giorniFra(da, a);
  if (giorni < 0) throw new BadRequestError('a non può venire prima di da');
  if (giorni + 1 > GIORNI_MASSIMI) {
    throw new BadRequestError(`L'intervallo può essere al più di ${GIORNI_MASSIMI} giorni`);
  }

  const istruttore = auth.isAdmin && typeof filtro.istruttore_id === 'string' && filtro.istruttore_id
    ? filtro.istruttore_id
    : null;

  const r = await query(
    `SELECT DISTINCT s.id
       FROM calendario_slot s
       LEFT JOIN calendario_slot_socio ss ON ss.slot_id = s.id
       LEFT JOIN socio so ON so.id = ss.socio_id
      WHERE s.data BETWEEN CAST(:da AS DATE) AND CAST(:a AS DATE)
        AND (
              (CAST(:admin AS BOOLEAN) AND (CAST(:istruttore AS VARCHAR) IS NULL OR s.istruttore_id = :istruttore))
           OR (NOT CAST(:admin AS BOOLEAN) AND (s.istruttore_id = :io OR so.id_viewer = :io))
        )`,
    { da, a, admin: auth.isAdmin, istruttore, io: auth.userId }
  );
  const adesso = oggi();
  return (await slotPerId(r.rows.map(x => String(x.id)))).map(s => comeLoVede(s, auth, adesso));
}

// ---------------------------------------------------------------
// Validazione
// ---------------------------------------------------------------

interface DatiSlot {
  data: string;
  tutto_il_giorno: boolean;
  ora_inizio: string | null;
  ora_fine: string | null;
  attivita_id: string;
  soci: string[];
}

function minuti(ora: string): number {
  const [h, m] = ora.split(':').map(Number);
  return h * 60 + m;
}

/** Controlla i campi di uno slot completo (R6–R8, la parte che non tocca il database). */
function controllaDati(d: { data: unknown; tutto_il_giorno: unknown; ora_inizio: unknown; ora_fine: unknown; attivita_id: unknown; soci: unknown }): DatiSlot {
  if (!dataValida(d.data)) throw new BadRequestError('La data è obbligatoria, nel formato AAAA-MM-GG');
  if (d.tutto_il_giorno !== undefined && d.tutto_il_giorno !== null && typeof d.tutto_il_giorno !== 'boolean') {
    throw new BadRequestError('tutto_il_giorno deve essere vero o falso');
  }
  const tutto = d.tutto_il_giorno === true;
  const vuoto = (v: unknown) => v === undefined || v === null || v === '';

  let inizio: string | null = null;
  let fine: string | null = null;
  if (tutto) {
    // R7-bis: uno slot di tutto il giorno non ha orari. Mandarli insieme è un
    // errore di chi chiama, non un dettaglio da ignorare.
    if (!vuoto(d.ora_inizio) || !vuoto(d.ora_fine)) {
      throw new BadRequestError('Uno slot di tutto il giorno non ha ora di inizio né di fine');
    }
  } else {
    if (typeof d.ora_inizio !== 'string' || !ORA.test(d.ora_inizio) ||
        typeof d.ora_fine !== 'string' || !ORA.test(d.ora_fine)) {
      throw new BadRequestError('Ora di inizio e di fine sono obbligatorie, nel formato HH:MM');
    }
    inizio = d.ora_inizio;
    fine = d.ora_fine;
    if (minuti(inizio) % 15 !== 0 || minuti(fine) % 15 !== 0) {
      throw new BadRequestError('Gli orari vanno a passi di 15 minuti');
    }
    if (minuti(fine) <= minuti(inizio)) {
      throw new BadRequestError("L'ora di fine deve venire dopo l'ora di inizio");
    }
  }

  if (typeof d.attivita_id !== 'string' || !UUID.test(d.attivita_id)) {
    throw new BadRequestError("L'attività è obbligatoria");
  }
  if (!Array.isArray(d.soci) || d.soci.length === 0) {
    throw new BadRequestError('Serve almeno un socio');
  }
  if (!d.soci.every(s => typeof s === 'string' && UUID.test(s))) {
    throw new BadRequestError('soci deve essere un elenco di id di soci');
  }
  // R8: un socio ripetuto compare una volta sola.
  const soci = [...new Set(d.soci as string[])];
  return { data: d.data, tutto_il_giorno: tutto, ora_inizio: inizio, ora_fine: fine, attivita_id: d.attivita_id, soci };
}

// ---------------------------------------------------------------
// Controlli sul database, in transazione
// ---------------------------------------------------------------

/**
 * Un solo lucchetto per tutte le scritture del calendario: le sovrapposizioni
 * si controllano leggendo, e due salvataggi contemporanei passerebbero
 * entrambi. Le scritture sono poche (un istruttore che programma), quindi
 * serializzarle tutte non costa nulla e non può andare in stallo.
 */
async function blocca(q: QueryFn): Promise<void> {
  await q(`SELECT pg_advisory_xact_lock(hashtext('calendario_slot'))`);
}

/** R6: abilitazione e attività attiva. */
async function controllaAttivita(istruttoreId: string, attivitaId: string, q: QueryFn): Promise<void> {
  const r = await q(`SELECT nome, attiva FROM attivita WHERE id = :id`, { id: attivitaId });
  if (r.rows.length === 0) throw new BadRequestError('Attività non trovata');
  await verificaAbilitazione(istruttoreId, attivitaId, q);
  if (!r.rows[0].attiva) {
    throw new BadRequestError(`L'attività "${r.rows[0].nome}" è disattivata`);
  }
}

async function controllaSoci(soci: string[], q: QueryFn): Promise<void> {
  const r = await q(`SELECT id FROM socio WHERE id = ANY(:soci)`, { soci });
  if (r.rows.length !== soci.length) throw new BadRequestError('Uno dei soci indicati non esiste');
}

/**
 * La condizione di sovrapposizione con lo slot descritto dai parametri: lo
 * stesso giorno e, se nessuno dei due è di tutto il giorno, orari che si
 * intersecano (uno che finisce alle 10 e uno che inizia alle 10 no: R9).
 */
const SOVRAPPOSTO = `
  s.data = CAST(:data AS DATE)
  AND (CAST(:escludi AS UUID) IS NULL OR s.id <> CAST(:escludi AS UUID))
  AND (s.tutto_il_giorno OR CAST(:tutto AS BOOLEAN)
       OR (s.ora_inizio < CAST(:fine AS TIME) AND CAST(:inizio AS TIME) < s.ora_fine))`;

/** R9 e R10: lancia il 409 con ciò che è in conflitto. */
async function controllaSovrapposizioni(istruttoreId: string, d: DatiSlot, escludi: string | null, q: QueryFn): Promise<void> {
  const p = { data: d.data, escludi, tutto: d.tutto_il_giorno, inizio: d.ora_inizio, fine: d.ora_fine };

  const proprio = await q(
    `SELECT s.data, s.tutto_il_giorno, s.ora_inizio, s.ora_fine
       FROM calendario_slot s
      WHERE s.istruttore_id = :istruttore AND ${SOVRAPPOSTO}
      ORDER BY s.tutto_il_giorno DESC, s.ora_inizio
      LIMIT 1`,
    { ...p, istruttore: istruttoreId }
  );
  if (proprio.rows.length > 0) {
    const s = proprio.rows[0];
    const quando = s.tutto_il_giorno ? 'tutto il giorno' : `dalle ${oraBreve(String(s.ora_inizio))} alle ${oraBreve(String(s.ora_fine))}`;
    throw new ConflictError(`Hai già uno slot quel giorno ${quando}`, {
      conflitto: 'istruttore',
      slot: { data: String(s.data), tutto_il_giorno: Boolean(s.tutto_il_giorno), ora_inizio: ora5(s.ora_inizio), ora_fine: ora5(s.ora_fine) },
    });
  }

  // R10: solo orari, mai l'attività, l'istruttore o gli altri partecipanti
  // dello slot che impegna il socio: non sono affari di chi programma.
  const soci = await q(
    `SELECT so.id, so.nome, so.cognome, s.tutto_il_giorno, s.ora_inizio, s.ora_fine
       FROM calendario_slot s
       JOIN calendario_slot_socio ss ON ss.slot_id = s.id
       JOIN socio so ON so.id = ss.socio_id
      WHERE ss.socio_id = ANY(:soci) AND ${SOVRAPPOSTO}
      ORDER BY so.cognome, so.nome, s.ora_inizio`,
    { ...p, soci: d.soci }
  );
  if (soci.rows.length > 0) {
    const elenco = soci.rows.map(s => ({
      id: String(s.id),
      nome: String(s.nome),
      cognome: String(s.cognome),
      tutto_il_giorno: Boolean(s.tutto_il_giorno),
      ora_inizio: ora5(s.ora_inizio),
      ora_fine: ora5(s.ora_fine),
    }));
    const primo = elenco[0];
    const quando = primo.tutto_il_giorno ? 'tutto il giorno' : `dalle ${oraBreve(primo.ora_inizio!)} alle ${oraBreve(primo.ora_fine!)}`;
    const messaggio = elenco.length === 1
      ? `${primo.nome} ${primo.cognome} ha già un incontro ${quando}`
      : `${elenco.length} soci hanno già un incontro in quell'orario`;
    throw new ConflictError(messaggio, { conflitto: 'soci', soci: elenco });
  }
}

async function scriviSoci(slotId: string, soci: string[], q: QueryFn): Promise<void> {
  for (const socioId of soci) {
    await q(
      `INSERT INTO calendario_slot_socio (slot_id, socio_id) VALUES (:slotId, :socioId)
       ON CONFLICT DO NOTHING`,
      { slotId, socioId }
    );
  }
}

// ---------------------------------------------------------------
// Scrittura
// ---------------------------------------------------------------

function soloIstruttore(auth: AuthContext): void {
  if (!auth.isIstruttore) throw new ForbiddenError('Solo un istruttore crea gli slot del calendario');
}

/** R3–R11: crea lo slot, titolare chi chiama. */
export async function creaSlot(auth: AuthContext, corpo: Record<string, unknown>): Promise<SlotCompleto> {
  soloIstruttore(auth);
  const d = controllaDati(corpo as Parameters<typeof controllaDati>[0]);
  if (d.data < oggi()) throw new BadRequestError('Non si crea uno slot in un giorno passato');

  return withTransaction(async q => {
    await blocca(q);
    await controllaAttivita(auth.userId, d.attivita_id, q);
    await controllaSoci(d.soci, q);
    await controllaSovrapposizioni(auth.userId, d, null, q);
    const r = await q(
      `INSERT INTO calendario_slot (istruttore_id, attivita_id, data, tutto_il_giorno, ora_inizio, ora_fine)
       VALUES (:istruttore, :attivita, :data, :tutto, CAST(:inizio AS TIME), CAST(:fine AS TIME))
       RETURNING id`,
      { istruttore: auth.userId, attivita: d.attivita_id, data: d.data, tutto: d.tutto_il_giorno, inizio: d.ora_inizio, fine: d.ora_fine }
    );
    const id = String(r.rows[0].id);
    await scriviSoci(id, d.soci, q);
    return (await slotCompleto(id, q))!;
  });
}

/**
 * Lo slot da cambiare, se chi chiama ne è il titolare (R4): chi non lo vede
 * riceve 404, come se non esistesse; l'admin, che lo vede, 403.
 */
async function slotDelTitolare(auth: AuthContext, id: string, q: QueryFn): Promise<SlotCompleto> {
  const s = await slotCompleto(id, q);
  if (!s) throw new NotFoundError('Slot non trovato');
  if (s.istruttore_id !== auth.userId) {
    if (auth.isAdmin) throw new ForbiddenError('Solo il suo istruttore modifica o elimina uno slot');
    throw new NotFoundError('Slot non trovato');
  }
  return s;
}

export interface EsitoModifica {
  prima: SlotCompleto;
  dopo: SlotCompleto;
}

/** R12: modifica fino al giorno prima, con gli stessi controlli della creazione. */
export async function modificaSlot(auth: AuthContext, id: string, corpo: Record<string, unknown>): Promise<EsitoModifica> {
  return withTransaction(async q => {
    await blocca(q);
    const prima = await slotDelTitolare(auth, id, q);
    const adesso = oggi();
    if (prima.data < adesso) throw new ConflictError('Uno slot passato è in sola lettura');
    if (prima.data === adesso) {
      throw new ConflictError('Oggi lo slot non si modifica più: puoi solo eliminarlo');
    }

    // Passare a tutto il giorno toglie gli orari, anche se il corpo non li
    // nomina: lo slot senza orari è quello che si è chiesto.
    const tutto = 'tutto_il_giorno' in corpo ? corpo.tutto_il_giorno : prima.tutto_il_giorno;
    const daTutto = tutto === true;
    const d = controllaDati({
      data: 'data' in corpo ? corpo.data : prima.data,
      tutto_il_giorno: tutto,
      ora_inizio: daTutto && !('ora_inizio' in corpo) ? null : ('ora_inizio' in corpo ? corpo.ora_inizio : prima.ora_inizio),
      ora_fine: daTutto && !('ora_fine' in corpo) ? null : ('ora_fine' in corpo ? corpo.ora_fine : prima.ora_fine),
      attivita_id: 'attivita_id' in corpo ? corpo.attivita_id : prima.attivita.id,
      soci: 'soci' in corpo ? corpo.soci : prima.soci.map(s => s.id),
    });
    if (d.data <= adesso) {
      throw new BadRequestError('Uno slot si sposta solo a un giorno da domani in poi');
    }

    // Un'attività disattivata dopo la creazione non blocca il cambio d'orario:
    // la si controlla solo se cambia.
    if (d.attivita_id !== prima.attivita.id) await controllaAttivita(auth.userId, d.attivita_id, q);
    await controllaSoci(d.soci, q);
    await controllaSovrapposizioni(auth.userId, d, id, q);

    const spostato = d.data !== prima.data || d.tutto_il_giorno !== prima.tutto_il_giorno ||
      d.ora_inizio !== prima.ora_inizio || d.ora_fine !== prima.ora_fine;
    await q(
      `UPDATE calendario_slot
          SET data = :data, tutto_il_giorno = :tutto,
              ora_inizio = CAST(:inizio AS TIME), ora_fine = CAST(:fine AS TIME),
              attivita_id = :attivita, updated_at = NOW(),
              spostato_at = CASE WHEN CAST(:spostato AS BOOLEAN) THEN NOW() ELSE spostato_at END
        WHERE id = :id`,
      { id, data: d.data, tutto: d.tutto_il_giorno, inizio: d.ora_inizio, fine: d.ora_fine, attivita: d.attivita_id, spostato }
    );
    const rimasti = new Set(d.soci);
    const tolti = prima.soci.filter(s => !rimasti.has(s.id)).map(s => s.id);
    if (tolti.length > 0) {
      await q(
        `DELETE FROM calendario_slot_socio WHERE slot_id = :id AND socio_id = ANY(:tolti)`,
        { id, tolti }
      );
    }
    await scriviSoci(id, d.soci, q);
    return { prima, dopo: (await slotCompleto(id, q))! };
  });
}

/** R13: eliminazione fino al giorno stesso; restituisce lo slot com'era. */
export async function eliminaSlot(auth: AuthContext, id: string): Promise<SlotCompleto> {
  return withTransaction(async q => {
    await blocca(q);
    const s = await slotDelTitolare(auth, id, q);
    if (s.data < oggi()) throw new ConflictError('Uno slot passato è in sola lettura');
    await q(`DELETE FROM calendario_slot WHERE id = :id`, { id });
    return s;
  });
}

// ---------------------------------------------------------------
// Vincoli con soci e attività (R18)
// ---------------------------------------------------------------

/** Quanti slot di oggi o futuri ha un socio. */
export async function slotFuturiDelSocio(socioId: string, q: QueryFn = query): Promise<number> {
  const r = await q(
    `SELECT COUNT(*) AS n FROM calendario_slot_socio ss
       JOIN calendario_slot s ON s.id = ss.slot_id
      WHERE ss.socio_id = :socioId AND s.data >= CAST(:oggi AS DATE)`,
    { socioId, oggi: oggi() }
  );
  return Number(r.rows[0].n);
}

/** Toglie il socio dagli slot passati, prima di eliminarlo. */
export async function togliSocioDagliSlotPassati(socioId: string, q: QueryFn = query): Promise<void> {
  await q(`DELETE FROM calendario_slot_socio WHERE socio_id = :socioId`, { socioId });
}

/** Quanti slot di oggi o futuri usano un'attività. */
export async function slotFuturiDellAttivita(attivitaId: string, q: QueryFn = query): Promise<number> {
  const r = await q(
    `SELECT COUNT(*) AS n FROM calendario_slot
      WHERE attivita_id = :attivitaId AND data >= CAST(:oggi AS DATE)`,
    { attivitaId, oggi: oggi() }
  );
  return Number(r.rows[0].n);
}

/** Elimina gli slot passati di un'attività, prima di eliminarla. */
export async function eliminaSlotPassatiDellAttivita(attivitaId: string, q: QueryFn = query): Promise<void> {
  await q(`DELETE FROM calendario_slot WHERE attivita_id = :attivitaId`, { attivitaId });
}
