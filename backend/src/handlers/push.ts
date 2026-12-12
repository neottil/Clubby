/**
 * Handler: /api/push — notifiche push dell'app installata (spec 019).
 *
 * Per ogni ruolo autenticato: ciascuno gestisce i dispositivi del PROPRIO
 * account, mai quelli di un altro. Esiste solo col modulo Ricevute (oggi le
 * notifiche servono solo alle ricevute): spento, il router risponde 404.
 *
 *   GET    /api/push/chiave            la chiave pubblica VAPID del club
 *   POST   /api/push/iscrizioni        registra questo dispositivo
 *   DELETE /api/push/iscrizioni        toglie questo dispositivo (Esci)
 *   DELETE /api/push/iscrizioni/:id    toglie un dispositivo dall'elenco
 *   POST   /api/push/prova             notifica di prova a questo dispositivo
 */

import {
  type RequestEvent,
  type ResponseResult,
  getAuthContext,
  HttpError,
  NotFoundError,
} from '../middleware/auth.js';
import { ok, created, noContent, errorResponse } from '../middleware/response.js';
import { corpoJson } from '../util/corpo.js';
import { chiaviVapid } from '../service/push/chiavi.service.js';
import { registraIscrizione, togliDispositivo, togliPerEndpoint } from '../service/push/iscrizioni.service.js';
import { notificaDiProva } from '../service/push/notifiche.service.js';

export const handler = async (event: RequestEvent): Promise<ResponseResult> => {
  try {
    const auth = getAuthContext(event);
    const metodo = event.requestContext.http.method;
    const percorso = event.requestContext.http.path;
    const id = event.pathParameters?.id;

    if (metodo === 'GET' && percorso.endsWith('/chiave')) {
      return ok({ chiave: (await chiaviVapid()).pubblica });
    }

    if (percorso.includes('/iscrizioni')) {
      if (metodo === 'DELETE' && id) {
        await togliDispositivo(auth.userId, id);
        return noContent();
      }
      if (metodo === 'DELETE') {
        await togliPerEndpoint(auth.userId, corpoJson(event).endpoint);
        return noContent();
      }
      if (metodo === 'POST' && !id) {
        const body = corpoJson(event);
        return created(await registraIscrizione(auth.userId, {
          endpoint: body.endpoint, keys: body.keys, descrizione: body.descrizione,
        }));
      }
    }

    if (metodo === 'POST' && percorso.endsWith('/prova')) {
      const r = await notificaDiProva(auth.userId, corpoJson(event).endpoint);
      if (r.esito === 'accettata') return ok(r);
      throw new HttpError(502, r.messaggio);
    }

    return errorResponse(new NotFoundError('Route non trovata'));
  } catch (error) {
    return errorResponse(error);
  }
};
