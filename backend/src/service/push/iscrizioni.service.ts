/**
 * I dispositivi iscritti alle notifiche (spec 019).
 *
 * Un'iscrizione è di un ACCOUNT (`id_viewer`, il `sub` del token), non di una
 * scheda socio: il dispositivo è di chi vi è entrato. Le ricevute di un socio
 * vanno ai dispositivi dell'account collegato alla sua scheda in quel momento.
 */

import { query } from '../../db/client.js';
import { BadRequestError, NotFoundError } from '../../middleware/auth.js';

/** Quanti dispositivi può avere un account: oltre, il più vecchio lascia il posto. */
export const MAX_DISPOSITIVI = 10;

/**
 * Gli host dei servizi push dei browser. L'endpoint lo manda il frontend, quindi
 * chiunque abbia un account può scriverne uno a piacere: senza questo elenco un
 * endpoint come http://backend-interno:5432/ farebbe chiamare al backend la rete
 * interna del cluster (SSRF).
 */
const HOST_AMMESSI: Array<string | RegExp> = [
  'fcm.googleapis.com',                    // Chrome, Edge su Android, browser Chromium
  /^([a-z0-9-]+\.)*push\.apple\.com$/,     // Safari, app installate su iPhone e Mac
  'updates.push.services.mozilla.com',     // Firefox
  /^([a-z0-9-]+\.)*notify\.windows\.com$/, // Edge su Windows
];

/**
 * Le origini ammesse in più, separate da virgola. Esiste per la suite di test,
 * che manda le notifiche a un servizio push finto in http su una porta locale:
 * in un ambiente vero la variabile non c'è.
 */
function originiAggiuntive(): string[] {
  return (process.env.PUSH_ORIGINI_AMMESSE ?? '')
    .split(',').map(o => o.trim().replace(/\/+$/, '')).filter(Boolean);
}

export function endpointAmmesso(endpoint: string): boolean {
  let url: URL;
  try { url = new URL(endpoint); } catch { return false; }
  if (originiAggiuntive().includes(url.origin)) return true;
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return HOST_AMMESSI.some(h => typeof h === 'string' ? h === host : h.test(host));
}

/** Una chiave del browser: base64url, della lunghezza attesa una volta decodificata. */
function chiaveValida(valore: unknown, byte: number): valore is string {
  if (typeof valore !== 'string' || !/^[A-Za-z0-9_-]+=*$/.test(valore)) return false;
  return Buffer.from(valore, 'base64url').length === byte;
}

export interface NuovaIscrizione {
  endpoint: unknown;
  keys: unknown;
  descrizione: unknown;
}

export interface Dispositivo {
  id: string;
  descrizione: string | null;
  created_at: string;
}

export interface IscrizioneSalvata {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Registra il dispositivo per l'account. Lo stesso endpoint ripresentato
 * aggiorna la riga, anche se prima era di un altro account: su un telefono
 * condiviso l'iscrizione è di chi è entrato per ultimo.
 */
export async function registraIscrizione(idViewer: string, input: NuovaIscrizione): Promise<{ id: string }> {
  const { endpoint, keys, descrizione } = input;
  if (typeof endpoint !== 'string' || endpoint.length > 2000 || !endpointAmmesso(endpoint)) {
    throw new BadRequestError('endpoint non valido: deve essere quello di un servizio push dei browser');
  }
  const k = (keys ?? {}) as { p256dh?: unknown; auth?: unknown };
  // p256dh è un punto P-256 non compresso (65 byte), auth un segreto di 16.
  if (!chiaveValida(k.p256dh, 65) || !chiaveValida(k.auth, 16)) {
    throw new BadRequestError('keys.p256dh e keys.auth sono obbligatorie e devono essere quelle del browser');
  }
  const testo = typeof descrizione === 'string' ? descrizione.trim().slice(0, 100) || null : null;

  const r = await query(
    `INSERT INTO push_iscrizione (id_viewer, endpoint, chiave_p256dh, chiave_auth, descrizione)
     VALUES (:idViewer, :endpoint, :p256dh, :auth, :descrizione)
     ON CONFLICT (endpoint) DO UPDATE
        SET id_viewer = EXCLUDED.id_viewer,
            chiave_p256dh = EXCLUDED.chiave_p256dh,
            chiave_auth = EXCLUDED.chiave_auth,
            descrizione = EXCLUDED.descrizione
     RETURNING id`,
    { idViewer, endpoint, p256dh: k.p256dh, auth: k.auth, descrizione: testo }
  );
  const id = r.rows[0].id as string;

  // Oltre il massimo, si tolgono i più vecchi tranne quello appena registrato.
  await query(
    `DELETE FROM push_iscrizione
      WHERE id_viewer = :idViewer
        AND id NOT IN (
          SELECT id FROM push_iscrizione
           WHERE id_viewer = :idViewer
           ORDER BY (id = :id) DESC, created_at DESC
           LIMIT :max
        )`,
    { idViewer, id, max: MAX_DISPOSITIVI }
  );
  return { id };
}

export async function elencaDispositivi(idViewer: string): Promise<Dispositivo[]> {
  const r = await query(
    `SELECT id, descrizione, created_at FROM push_iscrizione
      WHERE id_viewer = :idViewer ORDER BY created_at`,
    { idViewer }
  );
  return r.rows as unknown as Dispositivo[];
}

export async function iscrizioniDi(idViewer: string): Promise<IscrizioneSalvata[]> {
  const r = await query(
    `SELECT id, endpoint, chiave_p256dh AS p256dh, chiave_auth AS auth
       FROM push_iscrizione WHERE id_viewer = :idViewer ORDER BY created_at`,
    { idViewer }
  );
  return r.rows as unknown as IscrizioneSalvata[];
}

export async function iscrizionePerEndpoint(idViewer: string, endpoint: unknown): Promise<IscrizioneSalvata> {
  if (typeof endpoint !== 'string' || !endpoint) throw new BadRequestError('endpoint è obbligatorio');
  const r = await query(
    `SELECT id, endpoint, chiave_p256dh AS p256dh, chiave_auth AS auth
       FROM push_iscrizione WHERE id_viewer = :idViewer AND endpoint = :endpoint`,
    { idViewer, endpoint }
  );
  if (r.rows.length === 0) throw new NotFoundError('Questo dispositivo non è iscritto alle notifiche');
  return r.rows[0] as unknown as IscrizioneSalvata;
}

export async function contaDispositivi(idViewer: string): Promise<number> {
  const r = await query(`SELECT COUNT(*) AS n FROM push_iscrizione WHERE id_viewer = :idViewer`, { idViewer });
  return Number(r.rows[0].n);
}

/** Toglie un dispositivo dell'account; 404 se non c'è o è di un altro. */
export async function togliDispositivo(idViewer: string, id: string): Promise<void> {
  // Un id che non è un UUID è comunque un dispositivo che non c'è, non un 500.
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundError('Dispositivo non trovato');
  const r = await query(
    `DELETE FROM push_iscrizione WHERE id = :id AND id_viewer = :idViewer`,
    { id, idViewer }
  );
  if (!r.numberOfRecordsUpdated) throw new NotFoundError('Dispositivo non trovato');
}

/**
 * Toglie l'iscrizione di questo dispositivo (Esci). Nessun errore se non c'era:
 * uscire non deve mai fallire per questo.
 */
export async function togliPerEndpoint(idViewer: string, endpoint: unknown): Promise<void> {
  if (typeof endpoint !== 'string' || !endpoint) throw new BadRequestError('endpoint è obbligatorio');
  await query(
    `DELETE FROM push_iscrizione WHERE endpoint = :endpoint AND id_viewer = :idViewer`,
    { endpoint, idViewer }
  );
}

/** Un dispositivo a cui il servizio push ha risposto 404 o 410 non esiste più. */
export async function togliScaduta(id: string): Promise<void> {
  await query(`DELETE FROM push_iscrizione WHERE id = :id`, { id });
}

export async function segnaUso(id: string): Promise<void> {
  await query(`UPDATE push_iscrizione SET ultimo_uso = NOW() WHERE id = :id`, { id });
}
