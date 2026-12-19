/**
 * Le notifiche immediate del calendario (spec 023, R19–R23): ai soci di uno
 * slot quando viene creato, cambiato o eliminato.
 *
 * Partono DOPO il salvataggio e non lo possono far fallire (R23): un socio
 * senza dispositivi semplicemente non riceve nulla, un servizio push che
 * rifiuta finisce nel log, e senza chiavi VAPID (SECRETS_ENCRYPTION_KEY
 * mancante) non parte niente ma l'istruttore salva lo stesso.
 */

import { query } from '../../db/client.js';
import { giornoEsteso, istanteNelFuso, oraBreve, piuGiorni } from '../../util/fuso.js';
import { notificaATutti, type ContenutoNotifica } from '../push/notifiche.service.js';
import { sociPerAccount } from '../soci.service.js';
import type { SlotCompleto } from './slot.service.js';

const maiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Martedì 15 dicembre alle 9:00" o "Martedì 15 dicembre, tutto il giorno". */
export function quando(s: Pick<SlotCompleto, 'data' | 'tutto_il_giorno' | 'ora_inizio'>): string {
  const giorno = maiuscola(giornoEsteso(s.data));
  return s.tutto_il_giorno || !s.ora_inizio ? `${giorno}, tutto il giorno` : `${giorno} alle ${oraBreve(s.ora_inizio)}`;
}

/** Nome e cognome dell'istruttore dalla sua scheda socio, se ne ha una. */
export async function nomeIstruttore(istruttoreId: string): Promise<string | null> {
  const socio = (await sociPerAccount()).get(istruttoreId);
  return socio ? `${socio.nome} ${socio.cognome}` : null;
}

/** "Martedì 15 dicembre alle 9:00 · Agility con Mario Rossi". */
export function rigaSlot(s: Pick<SlotCompleto, 'data' | 'tutto_il_giorno' | 'ora_inizio' | 'attivita'>, istruttore: string | null): string {
  return `${quando(s)} · ${s.attivita.nome}${istruttore ? ` con ${istruttore}` : ''}`;
}

/**
 * Per quanti secondi il servizio push tiene la notifica: fino all'inizio
 * dello slot, o alla fine del suo giorno se è di tutto il giorno. Dopo, la
 * notifica parlerebbe di un incontro già cominciato.
 */
export function ttlFinoA(s: Pick<SlotCompleto, 'data' | 'tutto_il_giorno' | 'ora_inizio'>, adesso = Date.now()): number {
  const fine = s.tutto_il_giorno || !s.ora_inizio
    ? istanteNelFuso(piuGiorni(s.data, 1))
    : istanteNelFuso(s.data, s.ora_inizio);
  return Math.floor((fine.getTime() - adesso) / 1000);
}

/** L'account collegato a ciascun socio, per chi ne ha uno. */
async function accountDeiSoci(soci: string[]): Promise<Map<string, string>> {
  if (soci.length === 0) return new Map();
  const r = await query(
    `SELECT id, id_viewer FROM socio WHERE id = ANY(:soci) AND id_viewer IS NOT NULL`,
    { soci }
  );
  return new Map(r.rows.map(x => [String(x.id), String(x.id_viewer)]));
}

interface Invio {
  socioId: string;
  titolo: string;
  slot: SlotCompleto;
}

/**
 * Manda ogni notifica, in parallelo, senza mai lanciare. L'istruttore che è
 * anche fra i soci del proprio slot non riceve la notifica di ciò che ha
 * appena fatto lui.
 */
async function manda(invii: Invio[], istruttoreId: string): Promise<void> {
  if (invii.length === 0) return;
  try {
    const account = await accountDeiSoci(invii.map(i => i.socioId));
    const nome = await nomeIstruttore(istruttoreId);
    const adesso = Date.now();
    await Promise.all(invii.map(async ({ socioId, titolo, slot }) => {
      const idViewer = account.get(socioId);
      if (!idViewer || idViewer === istruttoreId) return;
      const contenuto: ContenutoNotifica = {
        tipo: 'calendario',
        titolo,
        testo: rigaSlot(slot, nome),
        url: `/calendario?data=${slot.data}`,
        // Lo stesso tag per tutte le notifiche dello slot: sul telefono
        // "spostato" sostituisce "nuovo" invece di accumularsi.
        tag: `calendario-${slot.id}`,
      };
      try {
        const esito = await notificaATutti(idViewer, contenuto, ttlFinoA(slot, adesso));
        for (const e of esito.errori) console.warn(`[calendario] Notifica non consegnata a ${idViewer}: ${e}`);
      } catch (e) {
        console.warn(`[calendario] Notifica non inviata a ${idViewer}: ${(e as Error).message}`);
      }
    }));
  } catch (e) {
    console.error('[calendario] Errore nelle notifiche immediate:', e);
  }
}

/** R20: "Nuovo incontro" a ogni socio dello slot appena creato. */
export function notificaCreazione(slot: SlotCompleto): Promise<void> {
  return manda(slot.soci.map(s => ({ socioId: s.id, titolo: 'Nuovo incontro', slot })), slot.istruttore_id);
}

/**
 * R21: i rimasti sanno del cambio (spostato se cambiano giorno o orari,
 * cambiato se solo l'attività), gli aggiunti ricevono "Nuovo incontro", i
 * tolti "Non sei più in questo incontro" con il giorno e l'ora di prima.
 */
export function notificaModifica(prima: SlotCompleto, dopo: SlotCompleto): Promise<void> {
  const primaIds = new Set(prima.soci.map(s => s.id));
  const dopoIds = new Set(dopo.soci.map(s => s.id));
  const spostato = prima.data !== dopo.data || prima.tutto_il_giorno !== dopo.tutto_il_giorno ||
    prima.ora_inizio !== dopo.ora_inizio || prima.ora_fine !== dopo.ora_fine;
  const cambiato = prima.attivita.id !== dopo.attivita.id;

  const invii: Invio[] = [];
  for (const s of dopo.soci) {
    if (!primaIds.has(s.id)) invii.push({ socioId: s.id, titolo: 'Nuovo incontro', slot: dopo });
    else if (spostato) invii.push({ socioId: s.id, titolo: 'Incontro spostato', slot: dopo });
    else if (cambiato) invii.push({ socioId: s.id, titolo: 'Incontro cambiato', slot: dopo });
  }
  for (const s of prima.soci) {
    if (!dopoIds.has(s.id)) invii.push({ socioId: s.id, titolo: 'Non sei più in questo incontro', slot: prima });
  }
  return manda(invii, dopo.istruttore_id);
}

/** R22: "Incontro annullato" a ogni socio dello slot eliminato. */
export function notificaEliminazione(slot: SlotCompleto): Promise<void> {
  return manda(slot.soci.map(s => ({ socioId: s.id, titolo: 'Incontro annullato', slot })), slot.istruttore_id);
}
