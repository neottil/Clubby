/**
 * Il batch delle 9:00 del calendario (spec 023, R24–R29): il riepilogo del
 * giorno agli istruttori che l'hanno chiesto e il promemoria ai soci, N
 * giorni prima dello slot.
 *
 * Gira DENTRO il backend, con un controllo al minuto: quando nel fuso del
 * club sono passate le 9:00 e oggi non risulta fatto, lo fa. Così un backend
 * spento alle 9 recupera al primo avvio della giornata (R28), senza un
 * CronJob per club da generare in pipeline.
 *
 * Una volta sola anche con più repliche o due avvii: il giro comincia
 * inserendo la riga del giorno in `calendario_batch` (chiave primaria), e solo
 * chi la inserisce lavora. Ogni notifica, poi, è registrata in
 * `calendario_notifica_inviata` PRIMA di partire: un secondo giro nello
 * stesso giorno (riga tolta a mano) non rimanda nulla.
 *
 * Variabili, per i test e per chi vuole un'altra ora:
 *   CALENDARIO_ORA_BATCH        "HH:MM" nel fuso del club, default 09:00
 *   CALENDARIO_INTERVALLO_MS    ogni quanto controllare, default 60000
 */

import { query } from '../../db/client.js';
import { moduloAttivo } from '../../util/moduli.js';
import { istanteNelFuso, oggi, oraAdesso, oraBreve, piuGiorni } from '../../util/fuso.js';
import { nomeClub, notificaATutti, type ContenutoNotifica } from '../push/notifiche.service.js';
import { sociPerAccount } from '../soci.service.js';
import { rigaSlot, ttlFinoA } from './notifiche.js';

const ORA_PREDEFINITA = '09:00';
const INTERVALLO_PREDEFINITO = 60_000;

/** Quante righe di slot in un riepilogo, prima di "e altri N". */
export const RIGHE_MASSIME = 6;

export function oraBatch(): string {
  const v = process.env.CALENDARIO_ORA_BATCH?.trim();
  return v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : ORA_PREDEFINITA;
}

function intervallo(): number {
  const v = Number(process.env.CALENDARIO_INTERVALLO_MS);
  return Number.isInteger(v) && v > 0 ? v : INTERVALLO_PREDEFINITO;
}

const ora5 = (v: unknown): string | null => (v == null ? null : String(v).slice(0, 5));

/**
 * Registra la notifica e dice se mandarla: false se oggi era già partita.
 * Registrata prima dell'invio: meglio un promemoria perso per un errore a
 * metà che due uguali.
 */
async function prenota(tipo: 'riepilogo' | 'promemoria', idViewer: string, giorno: string): Promise<boolean> {
  const r = await query(
    `INSERT INTO calendario_notifica_inviata (tipo, id_viewer, giorno)
     VALUES (:tipo, :idViewer, :giorno)
     ON CONFLICT DO NOTHING
     RETURNING tipo`,
    { tipo, idViewer, giorno }
  );
  return r.rows.length > 0;
}

/** Un invio che non può fermare gli altri (R29). */
async function invia(idViewer: string, contenuto: ContenutoNotifica, ttl: number): Promise<void> {
  try {
    const esito = await notificaATutti(idViewer, contenuto, ttl);
    for (const e of esito.errori) console.warn(`[calendario] ${contenuto.tag} non consegnata a ${idViewer}: ${e}`);
  } catch (e) {
    console.warn(`[calendario] ${contenuto.tag} non inviata a ${idViewer}: ${(e as Error).message}`);
  }
}

// ---------------------------------------------------------------
// Riepilogo dell'istruttore (R24, R25)
// ---------------------------------------------------------------

async function riepiloghi(giorno: string): Promise<void> {
  const r = await query(
    `SELECT s.istruttore_id, s.tutto_il_giorno, s.ora_inizio, a.nome AS attivita,
            COALESCE(string_agg(so.cognome, ', ' ORDER BY so.cognome, so.nome), '') AS soci
       FROM calendario_preferenza p
       JOIN calendario_slot s ON s.istruttore_id = p.id_viewer AND s.data = CAST(:giorno AS DATE)
       JOIN attivita a ON a.id = s.attivita_id
       LEFT JOIN calendario_slot_socio ss ON ss.slot_id = s.id
       LEFT JOIN socio so ON so.id = ss.socio_id
      WHERE p.riepilogo
      GROUP BY s.id, a.nome
      ORDER BY s.istruttore_id, s.tutto_il_giorno DESC, s.ora_inizio`,
    { giorno }
  );
  const perIstruttore = new Map<string, string[]>();
  for (const x of r.rows) {
    const riga = x.tutto_il_giorno
      ? `Tutto il giorno · ${x.attivita} · ${x.soci}`
      : `${oraBreve(ora5(x.ora_inizio)!)} ${x.attivita} · ${x.soci}`;
    const righe = perIstruttore.get(String(x.istruttore_id)) ?? [];
    righe.push(riga);
    perIstruttore.set(String(x.istruttore_id), righe);
  }

  // Fino alla fine della giornata: domani il riepilogo di oggi non serve.
  const ttl = Math.floor((istanteNelFuso(piuGiorni(giorno, 1)).getTime() - Date.now()) / 1000);
  for (const [idViewer, righe] of perIstruttore) {
    if (!(await prenota('riepilogo', idViewer, giorno))) continue;
    // Una notifica mostra poche righe: oltre le 6 si dice quante ne restano.
    const testo = righe.length > RIGHE_MASSIME
      ? [...righe.slice(0, RIGHE_MASSIME), `e altri ${righe.length - RIGHE_MASSIME}`].join('\n')
      : righe.join('\n');
    await invia(idViewer, {
      tipo: 'calendario',
      titolo: 'Incontri di oggi',
      testo,
      url: `/calendario?data=${giorno}`,
      tag: `riepilogo-${giorno}`,
    }, ttl);
  }
}

// ---------------------------------------------------------------
// Promemoria del socio (R26, R27)
// ---------------------------------------------------------------

async function promemoria(giorno: string): Promise<void> {
  // Solo gli slot programmati prima del giro di oggi: chi è entrato in uno
  // slot, o l'ha visto spostare, dopo le 9 ha già la notifica immediata.
  const momento = istanteNelFuso(giorno, oraBatch()).toISOString();
  const r = await query(
    `SELECT p.id_viewer, s.id, s.istruttore_id, s.data, s.tutto_il_giorno, s.ora_inizio,
            a.id AS attivita_id, a.nome AS attivita_nome
       FROM calendario_preferenza p
       JOIN socio so ON so.id_viewer = p.id_viewer
       JOIN calendario_slot_socio ss ON ss.socio_id = so.id
       JOIN calendario_slot s ON s.id = ss.slot_id
       JOIN attivita a ON a.id = s.attivita_id
      WHERE p.giorni_promemoria IS NOT NULL
        AND s.data = CAST(:giorno AS DATE) + CAST(p.giorni_promemoria AS INTEGER)
        AND GREATEST(s.spostato_at, ss.aggiunto_at) <= CAST(:momento AS TIMESTAMPTZ)
      ORDER BY p.id_viewer, s.tutto_il_giorno DESC, s.ora_inizio`,
    { giorno, momento }
  );
  if (r.rows.length === 0) return;

  const nomi = await sociPerAccount();
  const nomeDi = (id: string) => {
    const s = nomi.get(id);
    return s ? `${s.nome} ${s.cognome}` : null;
  };
  const perSocio = new Map<string, typeof r.rows>();
  for (const x of r.rows) {
    const righe = perSocio.get(String(x.id_viewer)) ?? [];
    righe.push(x);
    perSocio.set(String(x.id_viewer), righe);
  }

  for (const [idViewer, righe] of perSocio) {
    if (!(await prenota('promemoria', idViewer, giorno))) continue;
    const slot = righe.map(x => ({
      data: String(x.data),
      tutto_il_giorno: Boolean(x.tutto_il_giorno),
      ora_inizio: ora5(x.ora_inizio),
      attivita: { id: String(x.attivita_id), nome: String(x.attivita_nome) },
      istruttore: String(x.istruttore_id),
    }));
    await invia(idViewer, {
      tipo: 'calendario',
      titolo: nomeClub(),
      testo: slot.map(s => rigaSlot(s, nomeDi(s.istruttore))).join('\n'),
      url: `/calendario?data=${slot[0].data}`,
      tag: `promemoria-${slot[0].data}`,
    }, ttlFinoA(slot[0]));
  }
}

// ---------------------------------------------------------------
// Il giro e il timer
// ---------------------------------------------------------------

/**
 * Il giro di `giorno`, se nessuno l'ha già fatto. Restituisce false se era
 * già fatto (o in corso altrove).
 */
export async function eseguiBatch(giorno = oggi()): Promise<boolean> {
  const presa = await query(
    `INSERT INTO calendario_batch (giorno) VALUES (:giorno)
     ON CONFLICT DO NOTHING
     RETURNING giorno`,
    { giorno }
  );
  if (presa.rows.length === 0) return false;

  console.log(`[calendario] Batch delle notifiche del ${giorno}`);
  // I due tipi sono indipendenti: un errore nel riepilogo non toglie i
  // promemoria ai soci.
  for (const [nome, passo] of [['riepilogo', riepiloghi], ['promemoria', promemoria]] as const) {
    try {
      await passo(giorno);
    } catch (e) {
      console.error(`[calendario] Errore nel batch (${nome}):`, e);
    }
  }
  await query(`UPDATE calendario_batch SET completato_at = NOW() WHERE giorno = :giorno`, { giorno });
  return true;
}

let inCorso = false;

async function controlla(): Promise<void> {
  if (inCorso || !moduloAttivo('calendario')) return;
  if (oraAdesso() < oraBatch()) return;
  inCorso = true;
  try {
    const giorno = oggi();
    // Una lettura al minuto invece di un inserimento: il giro di oggi è
    // quasi sempre già fatto.
    const fatto = await query(`SELECT 1 FROM calendario_batch WHERE giorno = CAST(:giorno AS DATE)`, { giorno });
    if (fatto.rows.length === 0) await eseguiBatch(giorno);
  } catch (e) {
    // R29: il batch non ferma le API. Al prossimo controllo si riprova.
    console.error('[calendario] Batch non eseguito:', e);
  } finally {
    inCorso = false;
  }
}

/** Avvia il controllo periodico; il primo subito, per il recupero all'avvio. */
export function avviaBatchCalendario(): void {
  void controlla();
  // unref: il timer non tiene in vita il processo allo spegnimento.
  setInterval(() => void controlla(), intervallo()).unref();
}
