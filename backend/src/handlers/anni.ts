/**
 * Handler: /api/anni — anni e loro chiusura (spec 015).
 *
 *   GET  /api/anni                           ogni ruolo: anni dal primo con dati, con lo stato
 *   GET  /api/anni/:anno/verifica-chiusura   admin: ciò che impedisce di chiudere l'anno
 *   POST /api/anni/:anno/chiusura            admin: chiude l'anno, se non resta niente da fare
 *
 * Nessuna rotta di riapertura: la chiusura è definitiva.
 */

import {
  type RequestEvent,
  type ResponseResult,
  getAuthContext,
  requireAdmin,
  NotFoundError,
  BadRequestError,
} from '../middleware/auth.js';
import { ok, created, errorResponse } from '../middleware/response.js';
import { leggiAnno } from '../util/anno.js';
import { elencoAnni, verificaChiusura, chiudiAnno } from '../service/anni.service.js';

export const handler = async (
  event: RequestEvent
): Promise<ResponseResult> => {
  try {
    const auth = getAuthContext(event);
    const metodo = event.requestContext.http.method;
    const percorso = event.requestContext.http.path;
    const parametro = event.pathParameters?.anno;

    // GET /api/anni — a tutti: il frontend ne ha bisogno per nascondere i
    // pulsanti di modifica sulle righe degli anni chiusi, per ogni ruolo.
    if (metodo === 'GET' && parametro === undefined) {
      return ok(await elencoAnni());
    }

    requireAdmin(auth);
    const anno = leggiAnno(parametro);
    if (anno === undefined) throw new BadRequestError('anno è obbligatorio');

    // GET /api/anni/:anno/verifica-chiusura — sola lettura, il primo passo
    // della procedura di chiusura.
    if (metodo === 'GET' && percorso.endsWith('/verifica-chiusura')) {
      return ok(await verificaChiusura(anno));
    }

    // POST /api/anni/:anno/chiusura — rifà la verifica e chiude; 409 con
    // `dettagli` (la verifica) se resta qualcosa da fare.
    if (metodo === 'POST' && percorso.endsWith('/chiusura')) {
      return created(await chiudiAnno(anno, auth.userId));
    }

    return errorResponse(new NotFoundError('Route non trovata'));
  } catch (error) {
    return errorResponse(error);
  }
};
