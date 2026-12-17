/**
 * Notifiche ai dispositivi di un account (spec 019): quella di una ricevuta e
 * quella di prova della card "Le tue ricevute". Le notifiche del calendario
 * (spec 023) passano da `notificaATutti` con un contenuto loro.
 */

import { randomUUID } from 'node:crypto';
import { moduloAttivo } from '../../util/moduli.js';
import { chiaviVapid } from './chiavi.service.js';
import { inviaPush, type Iscrizione } from './invio.js';
import { iscrizioniDi, iscrizionePerEndpoint, segnaUso, togliScaduta } from './iscrizioni.service.js';

/**
 * Il titolo di ogni notifica: il nome del club (S4). Il backend lo legge da
 * TENANT_NAME, la stessa Variable che dà il nome all'app installata, perché il
 * service worker non legge config.json.
 */
export function nomeClub(): string {
  return process.env.TENANT_NAME?.trim() || 'Clubby';
}

/** Cosa riceve il service worker (frontend/src/sw.ts). */
export interface ContenutoNotifica {
  tipo: 'ricevuta' | 'prova' | 'calendario';
  titolo: string;
  testo: string;
  /** Dove portare l'app al tocco. */
  url: string;
  /** Una notifica con lo stesso tag sostituisce la precedente invece di sommarsi. */
  tag: string;
  /** Solo per la prova: il service worker lo riporta alla pagina aperta. */
  codice?: string;
}

export interface EsitoNotifica {
  /** Dispositivi a cui il servizio push ha accettato il messaggio. */
  accettati: number;
  /** Dispositivi tolti perché non esistono più (404/410). */
  scaduti: number;
  /** I messaggi dei dispositivi che hanno dato un altro errore. */
  errori: string[];
}

async function aUno(chiavi: Awaited<ReturnType<typeof chiaviVapid>>, i: Iscrizione & { id: string }, contenuto: ContenutoNotifica, esito: EsitoNotifica, ttl?: number) {
  const r = await inviaPush(chiavi, i, contenuto as unknown as Record<string, unknown>, ttl);
  if (r.stato === 'accettata') {
    esito.accettati += 1;
    await segnaUso(i.id);
  } else if (r.stato === 'scaduta') {
    esito.scaduti += 1;
    await togliScaduta(i.id);
  } else {
    esito.errori.push(r.messaggio);
  }
}

/**
 * Manda a tutti i dispositivi dell'account. Le chiavi mancanti sono un 409.
 * `ttl` in secondi: di default quello delle ricevute (vedi invio.ts).
 */
export async function notificaATutti(idViewer: string, contenuto: ContenutoNotifica, ttl?: number): Promise<EsitoNotifica> {
  const chiavi = await chiaviVapid();
  const esito: EsitoNotifica = { accettati: 0, scaduti: 0, errori: [] };
  const iscrizioni = await iscrizioniDi(idViewer);
  // In parallelo: sono richieste a servizi esterni indipendenti, e un telefono
  // il cui servizio non risponde non deve far aspettare gli altri.
  await Promise.all(iscrizioni.map(i => aUno(chiavi, i, contenuto, esito, ttl)));
  return esito;
}

/** La notifica di una ricevuta: "Ricevuta numero 12/2026 disponibile" (S4). */
export function contenutoRicevuta(documento: { id: string; numero: number; anno: number }): ContenutoNotifica {
  return {
    tipo: 'ricevuta',
    titolo: nomeClub(),
    testo: `Ricevuta numero ${documento.numero}/${documento.anno} disponibile`,
    url: `/ricevuta/${documento.id}`,
    tag: `ricevuta-${documento.id}`,
  };
}

/**
 * La notifica di prova a UN dispositivo dell'account (quello da cui il socio
 * sta configurando). Il codice torna anche nella risposta: la pagina lo
 * confronta con quello che il service worker le riporta all'arrivo.
 */
export async function notificaDiProva(idViewer: string, endpoint: unknown): Promise<{ esito: 'accettata'; codice: string } | { esito: 'scaduta' | 'errore'; messaggio: string }> {
  const iscrizione = await iscrizionePerEndpoint(idViewer, endpoint);
  const chiavi = await chiaviVapid();
  const codice = randomUUID();
  const r = await inviaPush(chiavi, iscrizione, {
    tipo: 'prova',
    titolo: nomeClub(),
    // Col solo modulo Calendario (spec 023) le ricevute non ci sono: la prova
    // parla di ciò che arriverà davvero.
    testo: moduloAttivo('ricevute')
      ? 'Notifica di prova: se la vedi, le ricevute ti arriveranno qui.'
      : 'Notifica di prova: se la vedi, le notifiche del calendario ti arriveranno qui.',
    url: '/impostazioni',
    tag: 'prova',
    codice,
  });
  if (r.stato === 'accettata') {
    await segnaUso(iscrizione.id);
    return { esito: 'accettata', codice };
  }
  if (r.stato === 'scaduta') {
    await togliScaduta(iscrizione.id);
    return { esito: 'scaduta', messaggio: 'Il servizio di notifica non riconosce più questo dispositivo: riattiva le notifiche' };
  }
  return { esito: 'errore', messaggio: r.messaggio };
}
