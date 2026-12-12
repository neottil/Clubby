/**
 * L'email di prova della casella delle ricevute (spec 017, S9).
 *
 * Usa la casella SALVATA, la stessa che useranno le ricevute: una prova con i
 * valori ancora nel form direbbe che funziona una configurazione che non è
 * quella in uso. Non si registra da nessuna parte: non riguarda una ricevuta.
 */

import { BadRequestError, HttpError } from '../../middleware/auth.js';
import { leggiCasella } from '../impostazioni.service.js';
import { inviaEmail, indirizzoValido, InvioFallitoError } from './invio.js';

export async function inviaEmailDiProva(destinatario: unknown): Promise<{ esito: 'inviato'; destinatario: string }> {
  const a = typeof destinatario === 'string' ? destinatario.trim() : '';
  if (!indirizzoValido(a)) {
    throw new BadRequestError('Il destinatario deve essere un solo indirizzo email valido');
  }
  const { casella } = await leggiCasella();
  try {
    await inviaEmail(casella, {
      a,
      oggetto: 'Email di prova da Clubby',
      testo:
        'Questa è un\'email di prova inviata da Clubby.\n\n' +
        'Se la leggi, la casella da cui partono le ricevute è configurata correttamente.',
    });
  } catch (e) {
    if (e instanceof InvioFallitoError) throw new HttpError(502, `Invio non riuscito: ${e.message}`);
    throw e;
  }
  return { esito: 'inviato', destinatario: a };
}
