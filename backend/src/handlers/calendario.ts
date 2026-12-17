/**
 * Handler: /api/calendario e /api/calendario/{id} (spec 023).
 *
 * Esiste solo col modulo Calendario (server.ts). Chi vede che cosa lo decide
 * il service (slot.service.ts); qui si aggiunge a ogni slot il suo
 * istruttore, con nome e colore, e partono le notifiche dopo il salvataggio.
 */

import {
  type RequestEvent,
  type ResponseResult,
  type AuthContext,
  getAuthContext,
  NotFoundError,
  UnauthorizedError,
} from '../middleware/auth.js';
import { ok, created, noContent, errorResponse } from '../middleware/response.js';
import { corpoJson } from '../util/corpo.js';
import { listaIstruttori } from '../service/authorizer.client.js';
import { sociPerAccount } from '../service/soci.service.js';
import { coloriIstruttori, coloreDi } from '../service/calendario/colori.service.js';
import {
  comeLoVede,
  creaSlot,
  elencaSlot,
  eliminaSlot,
  modificaSlot,
  type SlotVisto,
} from '../service/calendario/slot.service.js';
import { notificaCreazione, notificaEliminazione, notificaModifica } from '../service/calendario/notifiche.js';

export interface IstruttoreSlot {
  id: string;
  nome: string | null;
  cognome: string | null;
  /** Per chi non ha una scheda socio collegata: l'interfaccia mostra questa. */
  email: string | null;
  colore: string;
}

/**
 * Aggiunge a ogni slot il suo istruttore. Il nome sta sulla scheda socio
 * collegata all'account, l'email nell'authorizer, il colore qui: tre
 * letture per tutto l'elenco, non tre per slot.
 */
async function conIstruttore(slot: SlotVisto[], token: string): Promise<Array<Omit<SlotVisto, 'istruttore_id'> & { istruttore: IstruttoreSlot }>> {
  const [account, soci] = await Promise.all([listaIstruttori(token), sociPerAccount()]);
  const colori = await coloriIstruttori(account.map(a => a.id));
  const email = new Map(account.map(a => [a.id, a.email]));
  return slot.map(({ istruttore_id, ...s }) => {
    const socio = soci.get(istruttore_id);
    return {
      ...s,
      istruttore: {
        id: istruttore_id,
        nome: socio?.nome ?? null,
        cognome: socio?.cognome ?? null,
        email: email.get(istruttore_id) ?? null,
        colore: coloreDi(colori, istruttore_id),
      },
    };
  });
}

export const handler = async (event: RequestEvent): Promise<ResponseResult> => {
  try {
    const auth: AuthContext = getAuthContext(event);
    const metodo = event.requestContext.http.method;
    const id = event.pathParameters?.id;
    const token = event.headers?.authorization ?? event.headers?.Authorization;
    if (!token) throw new UnauthorizedError('Token mancante');

    // GET /api/calendario?da=&a=&istruttore_id=
    if (metodo === 'GET' && !id) {
      const q = event.queryStringParameters ?? {};
      return ok(await conIstruttore(await elencaSlot(auth, { da: q.da, a: q.a, istruttore_id: q.istruttore_id }), token));
    }

    // POST /api/calendario
    if (metodo === 'POST' && !id) {
      const slot = await creaSlot(auth, corpoJson(event));
      await notificaCreazione(slot);
      return created((await conIstruttore([comeLoVede(slot, auth)], token))[0]);
    }

    // PATCH /api/calendario/{id}
    if (metodo === 'PATCH' && id) {
      const { prima, dopo } = await modificaSlot(auth, id, corpoJson(event));
      await notificaModifica(prima, dopo);
      return ok((await conIstruttore([comeLoVede(dopo, auth)], token))[0]);
    }

    // DELETE /api/calendario/{id}
    if (metodo === 'DELETE' && id) {
      const slot = await eliminaSlot(auth, id);
      await notificaEliminazione(slot);
      return noContent();
    }

    return errorResponse(new NotFoundError('Route non trovata'));
  } catch (error) {
    return errorResponse(error);
  }
};
