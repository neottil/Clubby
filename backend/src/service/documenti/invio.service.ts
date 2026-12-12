/**
 * Invio delle ricevute per email (spec 017) o come notifica push (spec 019).
 *
 * Il CANALE lo decide la scelta del socio, non l'admin (spec 019): una
 * ricevuta di un socio che ha scelto la notifica nell'app, e ha un account
 * collegato, va ai dispositivi di quell'account; tutto il resto (ricevute
 * libere, soci senza account o con la preferenza email) va per email come
 * nella 017. L'admin sceglie l'email solo dopo una notifica non consegnata,
 * e solo per quella volta (`canale: "email"`, S3).
 *
 * Due strade, una sola composizione del messaggio:
 *
 *   inviaRicevuta        dall'elenco delle ricevute emesse, una alla volta (il
 *                        frontend la chiama N volte per l'invio multiplo). Un
 *                        fallimento è un errore della richiesta: 502, o 409 se
 *                        la casella non è pronta.
 *   inviaDopoEmissione   subito dopo "Crea e invia". Non fallisce mai: la
 *                        ricevuta è già emessa, con il suo numero, e un invio
 *                        non riuscito non la deve far sembrare non emessa.
 *
 * L'invio parte SEMPRE dopo il commit dell'emissione, mai dentro la sua
 * transazione: un server di posta lento terrebbe fermo il contatore della
 * numerazione, e un rollback dopo l'invio lascerebbe in giro un'email con un
 * numero che non esiste.
 *
 * L'allegato è il PDF conservato, non rigenerato: il documento che arriva per
 * email deve essere identico a quello archiviato e scaricabile.
 */

import { query } from '../../db/client.js';
import { BadRequestError, ConflictError, HttpError } from '../../middleware/auth.js';
import { getSocioById } from '../soci.service.js';
import { leggiCasella, leggiImpostazioniEmail } from '../impostazioni.service.js';
import { contaDispositivi } from '../push/iscrizioni.service.js';
import { contenutoRicevuta, notificaATutti, type EsitoNotifica } from '../push/notifiche.service.js';
import { inviaEmail, indirizzoValido, InvioFallitoError, MAX_ERRORE } from '../email/invio.js';
import { getDocumentoConPdf, nomeFile, type Documento } from './documenti.service.js';

export type Canale = 'email' | 'push';

export interface EsitoInvio {
  canale: Canale;
  esito: 'inviato' | 'errore';
  /** L'indirizzo email, o 'app' per una notifica. */
  destinatario: string;
  inviato_il: string;
  errore: string | null;
  /** Per una notifica: a quanti dispositivi il servizio push l'ha accettata. */
  dispositivi: number | null;
}

/** Il destinatario registrato per una notifica: va all'app, non a un indirizzo. */
export const DESTINATARIO_APP = 'app';

/**
 * Dove andrebbe una ricevuta inviata adesso senza indicare il canale (spec 019):
 * ai dispositivi dell'account del socio se ha scelto la notifica e ha un
 * account collegato, altrimenti per email. Nessun dispositivo iscritto NON
 * fa ripiegare sull'email: la notifica fallisce e l'admin decide (S3).
 */
export type Piano =
  | { canale: 'push'; idViewer: string }
  | { canale: 'email'; a: string };

async function canaleDelSocio(socioId: string | null): Promise<{ canale: 'push'; idViewer: string } | { canale: 'email' }> {
  if (!socioId) return { canale: 'email' };
  const socio = await getSocioById(socioId);
  return socio.invio_ricevute === 'push' && socio.id_viewer
    ? { canale: 'push', idViewer: socio.id_viewer }
    : { canale: 'email' };
}

/** `canale` del corpo: assente, o "email" per la scelta dell'admin dopo una notifica non consegnata. */
function canaleRichiesto(valore: unknown): 'email' | undefined {
  if (valore === undefined || valore === null) return undefined;
  if (valore === 'email') return 'email';
  throw new BadRequestError('canale può valere solo "email"');
}

/** L'oggetto voluto da Luca (S8): "Ricevuta numero 12 del 08/12/2026". */
export function oggettoRicevuta(numero: number, dataDocumento: string): string {
  const [anno, mese, giorno] = dataDocumento.slice(0, 10).split('-');
  return `Ricevuta numero ${numero} del ${giorno}/${mese}/${anno}`;
}

/**
 * L'indirizzo scritto dall'admin, se c'è e se è uno solo e valido. Undefined
 * se non l'ha scritto: allora decide chi chiama.
 */
function indirizzoScritto(valore: unknown): string | undefined {
  if (valore === undefined || valore === null) return undefined;
  const pulito = typeof valore === 'string' ? valore.trim() : valore;
  if (pulito === '') return undefined;
  if (!indirizzoValido(pulito)) {
    throw new BadRequestError('Il destinatario deve essere un solo indirizzo email valido');
  }
  return pulito;
}

/** L'ultimo indirizzo a cui si è provato a mandare questa ricevuta. */
async function ultimoDestinatario(documentoId: string): Promise<string | null> {
  const r = await query(
    `SELECT destinatario FROM documento_invio
      WHERE documento_id = :id ORDER BY created_at DESC LIMIT 1`,
    { id: documentoId }
  );
  return (r.rows[0]?.destinatario as string) ?? null;
}

/** L'email della scheda socio, letta adesso: può essere cambiata dopo l'emissione. */
async function emailSocio(socioId: string): Promise<string | null> {
  const socio = await getSocioById(socioId);
  return socio.email?.trim() || null;
}

const SENZA_INDIRIZZO_SOCIO =
  'Il socio non ha un indirizzo email: scrivilo per questo invio, o aggiungilo alla sua scheda.';
const SENZA_INDIRIZZO_LIBERA =
  'Questa ricevuta non ha un indirizzo email: scrivi a chi mandarla.';

/**
 * A chi va la ricevuta (spec 017, punto 3): l'indirizzo scritto dall'admin per
 * questo invio; altrimenti quello della scheda socio, o per una libera l'ultimo
 * usato. Senza nessuno dei tre, 400: è l'admin a doverlo scrivere.
 */
async function destinatario(documento: Documento, scritto: unknown): Promise<string> {
  const esplicito = indirizzoScritto(scritto);
  if (esplicito) return esplicito;
  if (documento.socio_id) {
    const email = await emailSocio(documento.socio_id);
    if (email && indirizzoValido(email)) return email;
    throw new BadRequestError(SENZA_INDIRIZZO_SOCIO);
  }
  const ultimo = await ultimoDestinatario(documento.id);
  if (ultimo) return ultimo;
  throw new BadRequestError(SENZA_INDIRIZZO_LIBERA);
}

/**
 * Dove va la ricevuta di "Crea e invia", calcolato PRIMA di emettere: una
 * ricevuta non si annulla, e senza un indirizzo è meglio fermarsi e chiederlo
 * che emettere e poi non sapere a chi mandarla (spec 017, R13). Col canale
 * push l'indirizzo non serve e quello scritto si ignora (spec 019, R14).
 */
export async function pianoPerEmissione(
  socioId: string | null,
  scritto: unknown
): Promise<Piano> {
  const c = await canaleDelSocio(socioId);
  if (c.canale === 'push') return c;
  const esplicito = indirizzoScritto(scritto);
  if (esplicito) return { canale: 'email', a: esplicito };
  if (socioId) {
    const email = await emailSocio(socioId);
    if (email && indirizzoValido(email)) return { canale: 'email', a: email };
    throw new BadRequestError(SENZA_INDIRIZZO_SOCIO);
  }
  throw new BadRequestError(SENZA_INDIRIZZO_LIBERA);
}

/**
 * Per il passo di conferma (spec 019, R19): se la ricevuta di questo socio si
 * può inviare (notifica con almeno un dispositivo, o casella configurata) e
 * se serve il campo indirizzo (l'invio andrà per email). Senza il canale: al
 * frontend basta sapere cosa mostrare, all'admin non serve sapere come.
 */
export async function invioPossibile(socioId: string | null): Promise<{ possibile: boolean; indirizzo: boolean; email: string | null }> {
  const c = await canaleDelSocio(socioId);
  const email = socioId ? await emailSocio(socioId) : null;
  const casella = (await leggiImpostazioniEmail()).email_configurata;
  if (c.canale === 'push') {
    return { possibile: (await contaDispositivi(c.idViewer)) > 0 || casella, indirizzo: false, email };
  }
  return { possibile: casella, indirizzo: true, email };
}


async function registra(
  documentoId: string,
  a: string,
  esito: 'inviato' | 'errore',
  errore: string | null,
  inviatoDa: string,
  canale: Canale = 'email',
  dispositivi: number | null = null
): Promise<EsitoInvio> {
  const r = await query(
    `INSERT INTO documento_invio (documento_id, destinatario, esito, errore, inviato_da, canale, dispositivi)
     VALUES (:documentoId, :a, :esito, :errore, :inviatoDa, :canale, :dispositivi)
     RETURNING created_at`,
    { documentoId, a, esito, errore: errore?.slice(0, MAX_ERRORE) ?? null, inviatoDa, canale, dispositivi }
  );
  return { canale, esito, destinatario: a, inviato_il: r.rows[0].created_at as string, errore, dispositivi };
}

/** Perché una notifica non è stata consegnata, per l'admin. */
function motivoNotifica(e: EsitoNotifica): string {
  if (e.errori.length > 0) return `Notifica non consegnata: ${e.errori[0]}`;
  if (e.scaduti > 0) {
    return 'Notifica non consegnata: i dispositivi del socio non ricevono più le notifiche (app rimossa o notifiche disattivate)';
  }
  return 'Notifica non consegnata: il socio non ha dispositivi con le notifiche attive';
}

/**
 * Manda la notifica di una ricevuta e registra il tentativo. Riuscita se
 * almeno un dispositivo l'ha accettata. Non lancia per un rifiuto dei servizi
 * push: lo restituisce come esito; lancia solo un 409 (chiavi non disponibili).
 */
async function notifica(documento: Documento, idViewer: string, inviatoDa: string): Promise<EsitoInvio> {
  const e = await notificaATutti(idViewer, contenutoRicevuta(documento));
  return e.accettati > 0
    ? registra(documento.id, DESTINATARIO_APP, 'inviato', null, inviatoDa, 'push', e.accettati)
    : registra(documento.id, DESTINATARIO_APP, 'errore', motivoNotifica(e), inviatoDa, 'push', 0);
}

async function spedisci(documento: Documento, pdf: Buffer, a: string): Promise<void> {
  const { casella, testo } = await leggiCasella();
  await inviaEmail(casella, {
    a,
    oggetto: oggettoRicevuta(documento.numero, documento.data_documento),
    testo,
    allegato: { nome: nomeFile(documento.numero, documento.anno), contenuto: pdf },
  });
}

/**
 * POST /api/documenti/:id/invio. Ogni tentativo che arriva al server di posta
 * si registra; uno fermato prima (indirizzo mancante, casella non pronta) no,
 * perché non è un invio fallito ma una richiesta incompleta.
 */
export async function inviaRicevuta(
  documentoId: string,
  scritto: unknown,
  inviatoDa: string,
  canale?: unknown
): Promise<EsitoInvio> {
  const richiesto = canaleRichiesto(canale);
  const { documento, pdf } = await getDocumentoConPdf(documentoId);

  // La notifica, se è il canale del socio e l'admin non ha chiesto l'email.
  if (!richiesto) {
    const c = await canaleDelSocio(documento.socio_id);
    if (c.canale === 'push') {
      const esito = await notifica(documento, c.idViewer, inviatoDa);
      if (esito.esito === 'errore') throw new HttpError(502, esito.errore ?? 'Notifica non consegnata');
      return esito;
    }
  }

  const a = await destinatario(documento, scritto);
  try {
    await spedisci(documento, pdf, a);
  } catch (e) {
    if (e instanceof InvioFallitoError) {
      await registra(documento.id, a, 'errore', e.message, inviatoDa);
      throw new HttpError(502, `Invio non riuscito: ${e.message}`);
    }
    throw e;
  }
  return registra(documento.id, a, 'inviato', null, inviatoDa);
}

/**
 * Dopo "Crea e invia": la ricevuta è emessa, quindi qualunque problema
 * dell'invio diventa un esito da mostrare e da registrare, non un errore.
 * Anche la casella non configurata si registra: la ricevuta compare così fra
 * le non inviate dell'elenco, e per una libera resta l'indirizzo per riprovare.
 */
export async function inviaDopoEmissione(
  documento: Documento,
  pdf: Buffer,
  piano: Piano,
  inviatoDa: string
): Promise<EsitoInvio> {
  if (piano.canale === 'push') {
    try {
      return await notifica(documento, piano.idViewer, inviatoDa);
    } catch (e) {
      const motivo = e instanceof ConflictError ? e.message : 'Errore imprevisto durante la notifica';
      if (!(e instanceof ConflictError)) console.error('[notifica ricevuta] errore imprevisto:', e);
      return registra(documento.id, DESTINATARIO_APP, 'errore', motivo, inviatoDa, 'push', 0);
    }
  }
  const a = piano.a;
  try {
    await spedisci(documento, pdf, a);
  } catch (e) {
    const motivo = e instanceof InvioFallitoError || e instanceof ConflictError
      ? e.message
      : 'Errore imprevisto durante l\'invio';
    if (!(e instanceof InvioFallitoError || e instanceof ConflictError)) {
      console.error('[invio ricevuta] errore imprevisto:', e);
    }
    return registra(documento.id, a, 'errore', motivo, inviatoDa);
  }
  return registra(documento.id, a, 'inviato', null, inviatoDa);
}
