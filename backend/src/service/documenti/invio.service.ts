/**
 * Invio delle ricevute per email (spec 017).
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
import { leggiCasella } from '../impostazioni.service.js';
import { inviaEmail, indirizzoValido, InvioFallitoError, MAX_ERRORE } from '../email/invio.js';
import { getDocumentoConPdf, nomeFile, type Documento } from './documenti.service.js';

export interface EsitoInvio {
  esito: 'inviato' | 'errore';
  destinatario: string;
  inviato_il: string;
  errore: string | null;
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
 * Il destinatario di "Crea e invia", calcolato PRIMA di emettere: una ricevuta
 * non si annulla, e senza un indirizzo è meglio fermarsi e chiederlo che
 * emettere e poi non sapere a chi mandarla (spec 017, R13).
 */
export async function destinatarioPerEmissione(
  socioId: string | null,
  scritto: unknown
): Promise<string> {
  const esplicito = indirizzoScritto(scritto);
  if (esplicito) return esplicito;
  if (socioId) {
    const email = await emailSocio(socioId);
    if (email && indirizzoValido(email)) return email;
    throw new BadRequestError(SENZA_INDIRIZZO_SOCIO);
  }
  throw new BadRequestError(SENZA_INDIRIZZO_LIBERA);
}

async function registra(
  documentoId: string,
  a: string,
  esito: 'inviato' | 'errore',
  errore: string | null,
  inviatoDa: string
): Promise<EsitoInvio> {
  const r = await query(
    `INSERT INTO documento_invio (documento_id, destinatario, esito, errore, inviato_da)
     VALUES (:documentoId, :a, :esito, :errore, :inviatoDa)
     RETURNING created_at`,
    { documentoId, a, esito, errore: errore?.slice(0, MAX_ERRORE) ?? null, inviatoDa }
  );
  return { esito, destinatario: a, inviato_il: r.rows[0].created_at as string, errore };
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
  inviatoDa: string
): Promise<EsitoInvio> {
  const { documento, pdf } = await getDocumentoConPdf(documentoId);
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
  a: string,
  inviatoDa: string
): Promise<EsitoInvio> {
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
