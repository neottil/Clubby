/**
 * Handler: /api/tesseramenti e /api/tesseramenti/{socioId}.
 *
 * Quasi tutto è dell'admin. L'unica eccezione è lo **storico di un socio**, che
 * il socio stesso può leggere: sono i suoi rinnovi, le sue scadenze e le quote
 * che ha pagato. Il confronto è con la scheda socio collegata all'account, non
 * con il parametro: chiedere l'id di un altro non basta a leggerne lo storico.
 */

import {
  type RequestEvent,
  type ResponseResult,
  getAuthContext,
  requireAdmin,
  ForbiddenError,
  NotFoundError,
} from '../middleware/auth.js';
import { ok, created, noContent, errorResponse } from '../middleware/response.js';
import { corpoJson } from '../util/corpo.js';
import { intParam, paginazioneRichiesta } from '../util/paginazione.js';
import {
  listSituazioneTesseramenti,
  listTesseramentiPaginati,
  storicoTesseramenti,
  rinnovaTesseramento,
  correggiNumeroTessera,
  modificaTesseramento,
  eliminaTesseramento,
} from '../service/tesseramenti.service.js';
import { getSocioByViewerId } from '../service/soci.service.js';
import { moduloAttivo } from '../util/moduli.js';

export const handler = async (
  event: RequestEvent
): Promise<ResponseResult> => {
  try {
    const auth    = getAuthContext(event);
    const method  = event.requestContext.http.method;
    const socioId = event.pathParameters?.id;
    const rinnovoId = event.pathParameters?.rinnovoId;

    // -----------------------------------------------------------
    // GET /api/tesseramenti/{socioId} — storico dei rinnovi di un socio
    //
    // Prima di requireAdmin: è l'unica rotta dell'area aperta oltre l'admin.
    // Il controllo non è "sei un socio" ma "sei QUEL socio".
    // -----------------------------------------------------------
    if (method === 'GET' && socioId) {
      if (!auth.isAdmin) {
        const proprio = await getSocioByViewerId(auth.userId);
        if (!proprio || proprio.id !== socioId) {
          throw new ForbiddenError('Puoi vedere solo i tuoi tesseramenti');
        }
      }
      return ok(await storicoTesseramenti(socioId, moduloAttivo('ricevute')));
    }

    // Da qui in giù è tutto riservato agli amministratori.
    requireAdmin(auth);

    // -----------------------------------------------------------
    // GET /api/tesseramenti — ogni socio con la sua ultima scadenza
    // -----------------------------------------------------------
    if (method === 'GET' && !socioId) {
      const qs = event.queryStringParameters;
      // Con limit/offset: pagina con stato, filtri e conteggi per stato. Senza:
      // l'elenco completo, come prima.
      if (paginazioneRichiesta(qs)) {
        const limit  = intParam(qs?.limit);
        const offset = intParam(qs?.offset);
        const { rows, total, conteggi } = await listTesseramentiPaginati({
          q: qs?.q, stato: qs?.stato, sort: qs?.sort, dir: qs?.dir, limit, offset,
        });
        return ok({ data: rows, total, conteggi, limit: limit ?? rows.length, offset: offset ?? 0 });
      }
      return ok(await listSituazioneTesseramenti());
    }

    // -----------------------------------------------------------
    // PATCH /api/tesseramenti/rinnovi/{id}
    //   Body: { numero_tessera?, data_rinnovo?, scadenza?, importo? }
    //
    // Il solo numero di tessera si corregge sul tesseramento in corso (spec
    // 007). Date e quota, con o senza il numero, solo sul rinnovo più recente,
    // in un anno aperto e senza ricevuta (spec 025). PATCH e non PUT: è una
    // modifica parziale, non la sostituzione del tesseramento.
    //
    // DELETE /api/tesseramenti/rinnovi/{id} — stesse condizioni (spec 025).
    // -----------------------------------------------------------
    if (rinnovoId) {
      if (method === 'DELETE') {
        await eliminaTesseramento(rinnovoId);
        return noContent();
      }
      if (method !== 'PATCH') return errorResponse(new NotFoundError('Route non trovata'));
      const body = corpoJson(event);
      const altriCampi = ['data_rinnovo', 'scadenza', 'importo'].some(c => body[c] !== undefined);
      if (!altriCampi) return ok(await correggiNumeroTessera(rinnovoId, body.numero_tessera));
      return ok(await modificaTesseramento(rinnovoId, {
        data_rinnovo: body.data_rinnovo,
        scadenza: body.scadenza,
        importo: body.importo,
        numero_tessera: body.numero_tessera,
      }));
    }

    // -----------------------------------------------------------
    // POST /api/tesseramenti   Body: { socio_id, scadenza, numero_tessera, data_rinnovo?, importo? }
    // -----------------------------------------------------------
    if (method === 'POST' && !socioId) {
      const body = corpoJson(event);
      return created(await rinnovaTesseramento({
        socio_id: body.socio_id,
        scadenza: body.scadenza,
        data_rinnovo: body.data_rinnovo,
        importo: body.importo,
        numero_tessera: body.numero_tessera,
      }));
    }

    return errorResponse(new NotFoundError('Route non trovata'));
  } catch (error) {
    return errorResponse(error);
  }
};
