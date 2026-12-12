/**
 * Le preferenze del socio su sé stesso (spec 019): oggi solo come ricevere le
 * ricevute, per email o come notifica nell'app.
 *
 * Agiscono sempre sulla scheda collegata a CHI CHIAMA: non c'è un id nel
 * percorso, quindi un socio non può toccare la scheda di un altro.
 */

import { query } from '../db/client.js';
import { BadRequestError, ConflictError } from '../middleware/auth.js';
import { getSocioByViewerId } from './soci.service.js';
import { contaDispositivi, elencaDispositivi, type Dispositivo } from './push/iscrizioni.service.js';

export type CanaleRicevute = 'email' | 'push';

export interface Preferenze {
  invio_ricevute: CanaleRicevute;
  /** L'email della scheda, a cui arrivano le ricevute col canale email. */
  email: string | null;
  /** I dispositivi dell'account con le notifiche attive. */
  dispositivi: Dispositivo[];
}

const SENZA_SCHEDA = 'Nessuna scheda socio collegata a questo account';

async function schedaDi(idViewer: string) {
  const socio = await getSocioByViewerId(idViewer);
  if (!socio) throw new ConflictError(SENZA_SCHEDA);
  return socio;
}

export async function leggiPreferenze(idViewer: string): Promise<Preferenze> {
  const socio = await schedaDi(idViewer);
  return {
    invio_ricevute: socio.invio_ricevute === 'push' ? 'push' : 'email',
    email: socio.email?.trim() || null,
    dispositivi: await elencaDispositivi(idViewer),
  };
}

/**
 * Cambia il canale. La notifica si salva solo con almeno un dispositivo
 * iscritto: una preferenza push senza dove consegnarla sarebbe una ricevuta
 * che non arriva. Se l'app sia installata il backend non lo può sapere: lo
 * controlla il frontend, che offre la scelta solo lì.
 */
export async function aggiornaPreferenze(idViewer: string, input: { invio_ricevute?: unknown }): Promise<Preferenze> {
  const socio = await schedaDi(idViewer);
  const canale = input.invio_ricevute;
  if (canale !== 'email' && canale !== 'push') {
    throw new BadRequestError('invio_ricevute deve essere "email" o "push"');
  }
  if (canale === 'push' && (await contaDispositivi(idViewer)) === 0) {
    throw new ConflictError('Attiva prima le notifiche su questo dispositivo');
  }
  await query(
    `UPDATE socio SET invio_ricevute = :canale, updated_at = NOW() WHERE id = :id`,
    { canale, id: socio.id }
  );
  return leggiPreferenze(idViewer);
}
