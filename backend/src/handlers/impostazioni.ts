/**
 * Handler: /api/impostazioni — solo admin.
 *
 * Col modulo Ricevute attivo comprende anche la casella di posta da cui si
 * inviano le ricevute (spec 017): lettura senza password, scrittura con la
 * password cifrata, e l'email di prova. A modulo spento quei campi non si
 * leggono né si scrivono, e /email-prova non esiste (risponde 404 dal router).
 */

import {
  type RequestEvent,
  type ResponseResult,
  getAuthContext,
  requireAdmin,
  NotFoundError,
} from '../middleware/auth.js';
import { ok, errorResponse } from '../middleware/response.js';
import { corpoJson } from '../util/corpo.js';
import {
  leggiImpostazioni,
  aggiornaImpostazioni,
  leggiImpostazioniEmail,
  aggiornaImpostazioniEmail,
} from '../service/impostazioni.service.js';
import { inviaEmailDiProva } from '../service/email/prova.service.js';
import { moduloAttivo } from '../util/moduli.js';

/** Le impostazioni, con la casella se il modulo Ricevute è attivo. */
async function leggiTutte() {
  const base = await leggiImpostazioni();
  return moduloAttivo('ricevute') ? { ...base, ...(await leggiImpostazioniEmail()) } : base;
}

export const handler = async (
  event: RequestEvent
): Promise<ResponseResult> => {
  try {
    const auth   = getAuthContext(event);
    requireAdmin(auth);
    const method = event.requestContext.http.method;
    const percorso = event.requestContext.http.path;

    // POST /api/impostazioni/email-prova — { destinatario } (spec 017, S9)
    // Con la casella SALVATA: è quella che useranno le ricevute.
    if (method === 'POST' && percorso.endsWith('/email-prova')) {
      const body = corpoJson(event);
      return ok(await inviaEmailDiProva(body.destinatario));
    }

    // GET /api/impostazioni
    if (method === 'GET') {
      return ok(await leggiTutte());
    }

    // PATCH /api/impostazioni
    // Body: { quota_tesseramento?, percentuale_ricarica?,
    //         ricevuta_intestazione?, ricevuta_pie_pagina? }
    //
    // Whitelist esplicita: un campo non previsto viene ignorato, non scritto.
    // Il rovescio è che una chiave nuova dimenticata qui viene scartata in
    // silenzio, e la risposta sembra comunque un successo — quindi ogni
    // impostazione aggiunta al servizio va aggiunta anche a questo elenco.
    if (method === 'PATCH') {
      const body = corpoJson(event);
      // La casella per prima: valida tutto e può rispondere 409 (chiave di
      // cifratura mancante) prima che si scriva qualunque altra cosa.
      if (moduloAttivo('ricevute')) {
        await aggiornaImpostazioniEmail({
          smtp_host: body.smtp_host,
          smtp_porta: body.smtp_porta,
          smtp_sicurezza: body.smtp_sicurezza,
          smtp_utente: body.smtp_utente,
          smtp_password: body.smtp_password,
          email_mittente_nome: body.email_mittente_nome,
          email_mittente_indirizzo: body.email_mittente_indirizzo,
          ricevuta_email_testo: body.ricevuta_email_testo,
        });
      }
      await aggiornaImpostazioni({
        quota_tesseramento: body.quota_tesseramento,
        percentuale_ricarica: body.percentuale_ricarica,
        ricevuta_intestazione: body.ricevuta_intestazione,
        ricevuta_pie_pagina: body.ricevuta_pie_pagina,
      });
      return ok(await leggiTutte());
    }

    return errorResponse(new NotFoundError('Route non trovata'));
  } catch (error) {
    return errorResponse(error);
  }
};
