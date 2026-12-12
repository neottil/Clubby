/**
 * L'invio di una ricevuta dal frontend (spec 017, 019): la chiamata, con
 * l'esito di un 502 trasformato in un tentativo da mostrare sulla riga, e il
 * testo dello stato. Usati da components/InvioRicevute.tsx e RicevutaEmessa.
 */

import { ApiError, type createApiClient, type Documento, type UltimoInvio } from '../api/client';
import { quandoInviata } from './email';

type Api = ReturnType<typeof createApiClient>;

/** Cosa serve per inviare una ricevuta: l'id e, per l'esito di un 502, il canale previsto. */
export interface DaInviare {
  id: string;
  canale_invio?: Documento['canale_invio'];
  email_proposta?: string | null;
}

/**
 * Invia una ricevuta e restituisce l'ultimo tentativo da mostrare sulla riga.
 * Un 502 è un tentativo arrivato al server di posta o ai servizi push e
 * fallito, che il backend ha registrato: diventa una riga in errore. Gli
 * altri errori (indirizzo mancante, casella non pronta) non lasciano traccia
 * e si rilanciano.
 *
 * @param perEmail la scelta dell'admin dopo una notifica non consegnata.
 */
export async function inviaUna(api: Api, documento: DaInviare, destinatario?: string, perEmail = false): Promise<UltimoInvio> {
  try {
    return await api.inviaDocumento(documento.id, destinatario, perEmail);
  } catch (e) {
    if (e instanceof ApiError && e.status === 502) {
      const push = !perEmail && documento.canale_invio === 'push';
      return {
        inviato_il: new Date().toISOString(),
        destinatario: push ? 'app' : destinatario ?? documento.email_proposta ?? '',
        esito: 'errore',
        errore: e.message,
        canale: push ? 'push' : 'email',
        dispositivi: push ? 0 : null,
      };
    }
    throw e;
  }
}

/** Una notifica non consegnata: l'admin può riprovare o mandarla per email. */
export const notificaNonConsegnata = (invio: UltimoInvio | null | undefined): boolean =>
  !!invio && invio.canale === 'push' && invio.esito === 'errore';

/** Il testo dello stato di un invio, con il canale: è l'unico punto in cui l'admin lo vede. */
export function descriviInvio(invio: UltimoInvio): string {
  const quando = quandoInviata(invio.inviato_il);
  if (invio.canale === 'push') {
    return invio.esito === 'inviato'
      ? `Inviata come notifica nell'app il ${quando}`
      : `Notifica non consegnata il ${quando}: ${invio.errore ?? ''}`;
  }
  return invio.esito === 'inviato'
    ? `Inviata a ${invio.destinatario} il ${quando}`
    : `Invio a ${invio.destinatario} non riuscito il ${quando}: ${invio.errore ?? ''}`;
}
