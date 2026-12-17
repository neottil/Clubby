/**
 * Handler: /api/preferenze — le preferenze di chi chiama sulla propria scheda
 * socio (spec 019): come ricevere le ricevute. Ogni ruolo, purché l'account
 * abbia una scheda collegata (altrimenti 409). Solo col modulo Ricevute.
 *
 * /api/preferenze/calendario — le notifiche programmate del calendario (spec
 * 023), sull'account. Solo col modulo Calendario.
 */

import {
  type RequestEvent,
  type ResponseResult,
  getAuthContext,
  NotFoundError,
} from '../middleware/auth.js';
import { ok, errorResponse } from '../middleware/response.js';
import { corpoJson } from '../util/corpo.js';
import { aggiornaPreferenze, leggiPreferenze } from '../service/preferenze.service.js';
import { aggiornaPreferenzeCalendario, leggiPreferenzeCalendario } from '../service/calendario/preferenze.service.js';

export const handler = async (event: RequestEvent): Promise<ResponseResult> => {
  try {
    const auth = getAuthContext(event);
    const metodo = event.requestContext.http.method;
    if (event.requestContext.http.path.endsWith('/calendario')) {
      if (metodo === 'GET') return ok(await leggiPreferenzeCalendario(auth));
      if (metodo === 'PATCH') return ok(await aggiornaPreferenzeCalendario(auth, corpoJson(event)));
      return errorResponse(new NotFoundError('Route non trovata'));
    }
    if (metodo === 'GET') return ok(await leggiPreferenze(auth.userId));
    if (metodo === 'PATCH') {
      return ok(await aggiornaPreferenze(auth.userId, { invio_ricevute: corpoJson(event).invio_ricevute }));
    }
    return errorResponse(new NotFoundError('Route non trovata'));
  } catch (error) {
    return errorResponse(error);
  }
};
