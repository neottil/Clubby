/**
 * Le chiavi VAPID del club (spec 019, S1).
 *
 * Le genera il backend la prima volta che servono e le salva in `impostazione`,
 * la privata cifrata con SECRETS_ENCRYPTION_KEY come la password della casella
 * (util/cifratura.ts). Stanno nel database insieme alle iscrizioni dei
 * dispositivi perché sono legate: un'iscrizione nasce con QUELLA chiave
 * pubblica, e se la coppia cambia tutte le iscrizioni del club smettono di
 * funzionare. Un ripristino del database riporta così le une con le altre.
 *
 * Le due chiavi non sono nella whitelist di /api/impostazioni: la pubblica
 * esce solo da GET /api/push/chiave, la privata non esce mai.
 */

import { query } from '../../db/client.js';
import { ConflictError } from '../../middleware/auth.js';
import { cifra, cifraturaDisponibile, decifra } from '../../util/cifratura.js';
import { generaChiavi, type ChiaviVapid } from './invio.js';

const SENZA_CHIAVE =
  'Notifiche non disponibili: manca la chiave di cifratura del server (SECRETS_ENCRYPTION_KEY)';
const CHIAVE_DIVERSA =
  'Notifiche non disponibili: la chiave di cifratura del server non è quella con cui sono state create le chiavi delle notifiche';

async function leggiSalvate(): Promise<{ pubblica: string; privata: string } | null> {
  const r = await query(
    `SELECT chiave, valore FROM impostazione WHERE chiave IN ('vapid_pubblica', 'vapid_privata')`,
    {}
  );
  const valori = new Map(r.rows.map(x => [x.chiave as string, x.valore as string]));
  const pubblica = valori.get('vapid_pubblica');
  const privata = valori.get('vapid_privata');
  return pubblica && privata ? { pubblica, privata } : null;
}

/**
 * Le chiavi del club, create se mancano. 409 se non si possono usare:
 *
 * - senza SECRETS_ENCRYPTION_KEY non si generano, perché la privata finirebbe
 *   in chiaro nel database;
 * - con una chiave che non decifra quella salvata NON se ne generano di nuove:
 *   spegnerebbero in silenzio le notifiche di tutti i soci. Si risponde 409
 *   finché non torna la chiave giusta (vedi docs/developer/operazioni-cluster.md
 *   per il caso in cui sia persa davvero).
 */
export async function chiaviVapid(): Promise<ChiaviVapid> {
  if (!cifraturaDisponibile()) throw new ConflictError(SENZA_CHIAVE);

  let salvate = await leggiSalvate();
  if (!salvate) {
    const nuove = generaChiavi();
    // DO NOTHING: due richieste che arrivano insieme al primo uso genererebbero
    // due coppie; vince la prima scritta, e l'altra si rilegge qui sotto.
    await query(
      `INSERT INTO impostazione (chiave, valore) VALUES
         ('vapid_pubblica', :pubblica), ('vapid_privata', :privata)
       ON CONFLICT (chiave) DO NOTHING`,
      { pubblica: nuove.pubblica, privata: cifra(nuove.privata) }
    );
    salvate = await leggiSalvate();
    if (!salvate) throw new Error('Chiavi delle notifiche non salvate');
  }

  const privata = decifra(salvate.privata);
  if (privata === null) throw new ConflictError(CHIAVE_DIVERSA);
  return { pubblica: salvate.pubblica, privata };
}
