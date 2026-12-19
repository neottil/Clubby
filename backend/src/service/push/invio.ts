/**
 * Invio di una notifica push a un dispositivo (spec 019).
 *
 * È l'UNICO file che importa `web-push`, come `service/email/invio.ts` per
 * Nodemailer: cambiare libreria tocca solo questo. Qui non si parla con il
 * database: chi chiama passa le chiavi già lette e l'iscrizione.
 *
 * Della libreria si usano la firma VAPID e la cifratura del contenuto
 * (RFC 8291, `aes128gcm`), che sono la parte difficile. La richiesta HTTP la
 * fa `fetch`: `sendNotification` parla solo https, e la suite manda le
 * notifiche a un servizio push finto in http (vedi `tests/api/pushFinto.ts`).
 */

import { generateRequestDetails, generateVAPIDKeys } from 'web-push';

export interface ChiaviVapid {
  pubblica: string;
  privata: string;
}

export interface Iscrizione {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Cosa ha risposto il servizio push.
 *
 *   accettata  lo consegnerà quando il dispositivo è raggiungibile
 *   scaduta    404 o 410: l'iscrizione non esiste più (app rimossa, permesso
 *              revocato, iscrizione rinnovata dal browser). Va cancellata
 *   errore     tutto il resto: servizio irraggiungibile, firma rifiutata...
 */
export type Esito =
  | { stato: 'accettata' }
  | { stato: 'scaduta' }
  | { stato: 'errore'; messaggio: string };

/**
 * Quanto un servizio push conserva il messaggio se il dispositivo è spento:
 * una settimana per le ricevute. Le notifiche del calendario passano un TTL
 * proprio (spec 023): un promemoria consegnato dopo l'incontro è rumore.
 */
export const TTL_SECONDI = 7 * 24 * 60 * 60;

/** Tempo massimo di una richiesta al servizio push. */
const TIMEOUT_MS = 10_000;

/** Una coppia nuova di chiavi VAPID (P-256, base64url). */
export function generaChiavi(): ChiaviVapid {
  const { publicKey, privateKey } = generateVAPIDKeys();
  return { pubblica: publicKey, privata: privateKey };
}

/**
 * Il `subject` della firma VAPID: chi contattare se le notifiche danno
 * problemi. Apple rifiuta (403 BadJwtToken) tutto ciò che non è un URL https
 * o un mailto ben formato, quindi si usa il dominio dell'app.
 */
export function soggetto(): string {
  const dominio = process.env.APP_DOMAIN?.trim();
  return `https://${dominio || 'localhost'}`;
}

export async function inviaPush(
  chiavi: ChiaviVapid,
  iscrizione: Iscrizione,
  contenuto: Record<string, unknown>,
  ttl: number = TTL_SECONDI
): Promise<Esito> {
  let richiesta;
  try {
    richiesta = generateRequestDetails(
      { endpoint: iscrizione.endpoint, keys: { p256dh: iscrizione.p256dh, auth: iscrizione.auth } },
      JSON.stringify(contenuto),
      {
        vapidDetails: { subject: soggetto(), publicKey: chiavi.pubblica, privateKey: chiavi.privata },
        // Almeno un minuto: con 0 un servizio push scarta subito il messaggio
        // se il dispositivo non è raggiungibile in quell'istante.
        TTL: Math.max(60, Math.floor(ttl)),
        contentEncoding: 'aes128gcm',
        // Né una ricevuta né un incontro sono urgenti: "normal" lascia al
        // telefono scegliere il momento, senza svegliarlo apposta dal
        // risparmio energetico. Il calendario tiene la stessa priorità (spec 023).
        urgency: 'normal',
      }
    );
  } catch (e) {
    // Chiavi del dispositivo malformate: il servizio non la consegnerebbe mai.
    return { stato: 'errore', messaggio: `Iscrizione non valida: ${(e as Error).message}` };
  }

  try {
    const risposta = await fetch(richiesta.endpoint, {
      method: richiesta.method,
      headers: richiesta.headers as Record<string, string>,
      body: richiesta.body ? new Uint8Array(richiesta.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (risposta.ok) return { stato: 'accettata' };
    if (risposta.status === 404 || risposta.status === 410) return { stato: 'scaduta' };
    const testo = (await risposta.text().catch(() => '')).trim().slice(0, 200);
    return { stato: 'errore', messaggio: `Il servizio di notifica ha risposto ${risposta.status}${testo ? `: ${testo}` : ''}` };
  } catch (e) {
    const causa = e instanceof Error && e.name === 'TimeoutError'
      ? 'nessuna risposta entro 10 secondi'
      : (e as Error).message;
    return { stato: 'errore', messaggio: `Servizio di notifica non raggiungibile: ${causa}` };
  }
}
