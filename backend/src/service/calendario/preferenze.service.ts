/**
 * Le preferenze delle notifiche programmate del calendario (spec 023, R24 e
 * R26), sull'ACCOUNT di chi chiama: un istruttore può non avere una scheda
 * socio, e il riepilogo è suo come istruttore.
 *
 *   riepilogo           solo per gli istruttori (altrimenti 403)
 *   giorni_promemoria   1–7, o null per nessuno; solo con una scheda socio
 *                       (altrimenti 409), perché si è nello slot come socio
 */

import { query } from '../../db/client.js';
import { type AuthContext, BadRequestError, ConflictError, ForbiddenError } from '../../middleware/auth.js';
import { getSocioByViewerId } from '../soci.service.js';
import { elencaDispositivi, type Dispositivo } from '../push/iscrizioni.service.js';

export interface PreferenzeCalendario {
  riepilogo: boolean;
  giorni_promemoria: number | null;
  /** Se chi chiama è istruttore, cioè se il riepilogo lo riguarda. */
  istruttore: boolean;
  /** Se ha una scheda socio, cioè se il promemoria lo riguarda. */
  scheda: boolean;
  /**
   * I dispositivi dell'account con le notifiche attive: la card Notifiche
   * li mostra anche a chi non ha il modulo Ricevute né una scheda.
   */
  dispositivi: Dispositivo[];
}

export async function leggiPreferenzeCalendario(auth: AuthContext): Promise<PreferenzeCalendario> {
  const [r, socio, dispositivi] = await Promise.all([
    query(`SELECT riepilogo, giorni_promemoria FROM calendario_preferenza WHERE id_viewer = :id`, { id: auth.userId }),
    getSocioByViewerId(auth.userId),
    elencaDispositivi(auth.userId),
  ]);
  const riga = r.rows[0];
  return {
    riepilogo: riga ? Boolean(riga.riepilogo) : false,
    giorni_promemoria: riga?.giorni_promemoria == null ? null : Number(riga.giorni_promemoria),
    istruttore: auth.isIstruttore,
    scheda: socio !== null,
    dispositivi,
  };
}

export async function aggiornaPreferenzeCalendario(auth: AuthContext, corpo: Record<string, unknown>): Promise<PreferenzeCalendario> {
  const attuali = await leggiPreferenzeCalendario(auth);
  let { riepilogo, giorni_promemoria: giorni } = attuali;

  if ('riepilogo' in corpo) {
    if (typeof corpo.riepilogo !== 'boolean') throw new BadRequestError('riepilogo deve essere vero o falso');
    if (!auth.isIstruttore) throw new ForbiddenError('Il riepilogo del giorno è per gli istruttori');
    riepilogo = corpo.riepilogo;
  }
  if ('giorni_promemoria' in corpo) {
    const v = corpo.giorni_promemoria;
    if (v !== null && !(Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 7)) {
      throw new BadRequestError('giorni_promemoria deve essere un numero da 1 a 7, o null per nessun promemoria');
    }
    if (v !== null && !attuali.scheda) {
      throw new ConflictError('Nessuna scheda socio collegata a questo account');
    }
    giorni = v as number | null;
  }

  await query(
    `INSERT INTO calendario_preferenza (id_viewer, riepilogo, giorni_promemoria)
     VALUES (:id, :riepilogo, :giorni)
     ON CONFLICT (id_viewer) DO UPDATE
       SET riepilogo = EXCLUDED.riepilogo,
           giorni_promemoria = EXCLUDED.giorni_promemoria,
           updated_at = NOW()`,
    { id: auth.userId, riepilogo, giorni }
  );
  return leggiPreferenzeCalendario(auth);
}
