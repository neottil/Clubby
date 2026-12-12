/**
 * Notifiche push dell'app installata (spec 019): cosa sa fare questo
 * dispositivo, l'iscrizione al servizio push del browser, la notifica di
 * prova, e le istruzioni per piattaforma (usate dalla card "Le tue ricevute"
 * e dal manuale, scritte una volta sola qui).
 *
 * Il percorso, per tutte le piattaforme:
 *   1. il permesso si chiede SOLO dentro un tocco dell'utente (Safari lo
 *      rifiuta altrimenti, e un permesso negato non si richiede più da codice);
 *   2. `pushManager.subscribe` con la chiave pubblica VAPID del club;
 *   3. l'iscrizione va al backend, che da lì manda le ricevute;
 *   4. una notifica di prova, che il service worker riporta alla pagina
 *      (src/sw.ts): arrivata fin qui vuol dire che la catena funziona, ma se
 *      il socio l'abbia VISTA lo può dire solo lui (Non disturbare, batteria).
 */

import type { createApiClient } from '../api/client';
import { inAppInstallata, suIos } from './installazione';

type Api = ReturnType<typeof createApiClient>;

/** L'id di questo dispositivo sul backend, per segnarlo "Questo dispositivo". */
const CHIAVE_DISPOSITIVO = 'clubby_push_dispositivo';

/** Quanto si aspetta la notifica di prova prima di dire che non è arrivata. */
export const ATTESA_PROVA_MS = 30_000;

export type Piattaforma = 'iphone' | 'android' | 'computer';

export function piattaforma(): Piattaforma {
  if (suIos()) return 'iphone';
  if (/Android/i.test(navigator.userAgent)) return 'android';
  return 'computer';
}

/** La versione di iOS, o null fuori da iOS o se non si legge. */
function versioneIos(): [number, number] | null {
  const m = /OS (\d+)[_.](\d+)/.exec(navigator.userAgent);
  return suIos() && m ? [Number(m[1]), Number(m[2])] : null;
}

/** Il browser ha tutto quello che serve: service worker, Push API, Notification. */
export function pushSupportato(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/**
 * Se su questo dispositivo si può scegliere la notifica, e se no perché
 * (spec 019, R22). Il rimedio lo mostra la card.
 */
export type Disponibilita =
  | { possibile: true }
  | { possibile: false; motivo: 'non-installata' | 'ios-vecchio' | 'non-supportato' };

export function disponibilita(): Disponibilita {
  const ios = versioneIos();
  // iOS prima della 16.4 non ha Web Push, nemmeno nell'app installata.
  if (ios && (ios[0] < 16 || (ios[0] === 16 && ios[1] < 4))) return { possibile: false, motivo: 'ios-vecchio' };
  if (!inAppInstallata()) return { possibile: false, motivo: 'non-installata' };
  if (!pushSupportato()) return { possibile: false, motivo: 'non-supportato' };
  return { possibile: true };
}

/** Il permesso di questo dispositivo: 'default' finché non lo si è chiesto. */
export function permesso(): NotificationPermission | 'non-supportato' {
  return 'Notification' in window ? Notification.permission : 'non-supportato';
}

/** Un nome riconoscibile nell'elenco dei dispositivi. */
export function descrizioneDispositivo(): string {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/Android/i.test(ua)) return 'Telefono Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Computer Windows';
  if (/CrOS/.test(ua)) return 'Chromebook';
  return 'Computer';
}

export function idQuestoDispositivo(): string | null {
  try { return localStorage.getItem(CHIAVE_DISPOSITIVO); } catch { return null; }
}

function ricordaQuestoDispositivo(id: string | null): void {
  try {
    if (id) localStorage.setItem(CHIAVE_DISPOSITIVO, id);
    else localStorage.removeItem(CHIAVE_DISPOSITIVO);
  } catch { /* navigazione privata: manca solo l'etichetta */ }
}

function daBase64Url(valore: string): Uint8Array<ArrayBuffer> {
  const b64 = (valore + '='.repeat((4 - (valore.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const grezzo = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(grezzo.length));
  for (let i = 0; i < grezzo.length; i++) out[i] = grezzo.charCodeAt(i);
  return out;
}

function base64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  let s = '';
  for (const b of new Uint8Array(buffer)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** L'iscrizione attuale di questo dispositivo, se c'è. */
export async function iscrizioneAttuale(): Promise<PushSubscription | null> {
  if (!pushSupportato()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/**
 * Iscrive questo dispositivo e lo registra sul backend. Senza chiedere il
 * permesso: chi chiama lo ha già (o lo chiede dentro un tocco, vedi
 * `chiediPermesso`). Un'iscrizione fatta con una chiave diversa da quella del
 * club (chiavi rigenerate) si rifà da capo.
 */
export async function iscrivi(api: Api): Promise<PushSubscription> {
  const { chiave } = await api.getChiavePush();
  const reg = await navigator.serviceWorker.ready;
  let iscrizione = await reg.pushManager.getSubscription();
  if (iscrizione && base64Url(iscrizione.options.applicationServerKey) !== chiave) {
    await iscrizione.unsubscribe().catch(() => {});
    iscrizione = null;
  }
  iscrizione ??= await reg.pushManager.subscribe({
    // Obbligatorio su tutti i browser: ogni push mostra una notifica.
    userVisibleOnly: true,
    applicationServerKey: daBase64Url(chiave),
  });
  const json = iscrizione.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { id } = await api.iscriviDispositivo({
    endpoint: json.endpoint, keys: json.keys, descrizione: descrizioneDispositivo(),
  });
  ricordaQuestoDispositivo(id);
  return iscrizione;
}

/** Chiede il permesso. Va chiamata DENTRO il gestore di un tocco. */
export async function chiediPermesso(): Promise<NotificationPermission> {
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

/**
 * Manda la notifica di prova a questo dispositivo e aspetta che il service
 * worker dica di averla ricevuta. true se arriva entro `ATTESA_PROVA_MS`.
 */
export async function provaNotifica(api: Api, endpoint: string): Promise<boolean> {
  // In ascolto PRIMA di chiedere la prova: la notifica può arrivare prima
  // della risposta del backend.
  const arrivati = new Set<string>();
  let attesa: ((codice: string) => void) | null = null;
  const ascolta = (e: MessageEvent) => {
    const d = e.data as { tipo?: string; codice?: string } | undefined;
    if (d?.tipo !== 'notifica-di-prova' || !d.codice) return;
    arrivati.add(d.codice);
    attesa?.(d.codice);
  };
  navigator.serviceWorker.addEventListener('message', ascolta);
  try {
    const { codice } = await api.notificaDiProva(endpoint);
    if (arrivati.has(codice)) return true;
    return await new Promise<boolean>(resolve => {
      const timer = window.setTimeout(() => resolve(false), ATTESA_PROVA_MS);
      attesa = c => { if (c === codice) { window.clearTimeout(timer); resolve(true); } };
    });
  } finally {
    navigator.serviceWorker.removeEventListener('message', ascolta);
  }
}

/**
 * Toglie questo dispositivo dal backend (Esci, R27). Non lancia: Esci non
 * deve fallire per questo. L'iscrizione del browser resta: rientrando con la
 * notifica scelta, `controllaAllApertura` la registra di nuovo.
 */
export async function togliQuestoDispositivo(api: Api): Promise<void> {
  try {
    const iscrizione = await iscrizioneAttuale();
    if (iscrizione) await api.togliQuestoDispositivo(iscrizione.endpoint);
  } catch { /* offline o sessione già chiusa: il dispositivo scadrà da solo */ }
  ricordaQuestoDispositivo(null);
}

/**
 * All'apertura dell'app installata, per chi ha scelto la notifica (R25):
 * con il permesso revocato lo si dice; con il permesso, l'iscrizione si
 * rinnova da sola (il browser può cambiarla, e Esci la toglie dal backend).
 */
export async function controllaAllApertura(api: Api): Promise<'ok' | 'permesso-revocato' | 'non-applicabile'> {
  if (!disponibilita().possibile) return 'non-applicabile';
  if (Notification.permission !== 'granted') return 'permesso-revocato';
  await iscrivi(api);
  return 'ok';
}

/**
 * Le istruzioni per piattaforma (R24), per quando il permesso è stato
 * rifiutato o la notifica non si è vista. `club` è il nome dell'app.
 */
export function istruzioni(p: Piattaforma, club: string): string[] {
  if (p === 'iphone') {
    return [
      `Apri Impostazioni › Notifiche › ${club} e attiva Consenti notifiche.`,
      `Se ${club} non compare nell'elenco, togli l'app dalla schermata Home e aggiungila di nuovo da Safari (Condividi › Aggiungi alla schermata Home), poi riprova da qui.`,
      'Se è attiva una Full immersione (Non disturbare, Sonno, Lavoro), controlla che lasci passare le notifiche dell\'app.',
      'Servono iOS 16.4 o successivo e l\'app aperta dalla schermata Home, non da Safari.',
    ];
  }
  if (p === 'android') {
    return [
      `Apri Impostazioni › App › ${club} › Notifiche e attivale. Se l'app non c'è nell'elenco, fallo per Chrome e controlla che le notifiche di questo sito siano consentite.`,
      'In Batteria, togli le restrizioni o l\'ottimizzazione per l\'app (o per Chrome): altrimenti le notifiche possono arrivare in ritardo o non arrivare.',
      'Se è attivo Non disturbare, aggiungi l\'app alle eccezioni o disattivalo.',
    ];
  }
  return [
    'Controlla nelle impostazioni di sistema che le notifiche del browser (o dell\'app installata) siano consentite.',
    'Nel browser, dall\'icona accanto all\'indirizzo, controlla che le notifiche di questo sito siano consentite.',
    'Se è attivo Non disturbare o una modalità concentrazione, disattivala o aggiungi un\'eccezione.',
  ];
}
