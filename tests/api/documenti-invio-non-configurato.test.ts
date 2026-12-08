/**
 * Invio per email con il modulo Ricevute attivo ma la casella non ancora
 * configurata (spec 017, R2 e R3): è un passo dell'admin che manca, non un
 * modulo spento. Le rotte esistono e rispondono 409, e "Crea e invia" emette
 * comunque la ricevuta.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, type Sessione } from './helpers.ts';
import { db, usaAmbiente } from './ambiente.ts';
import { creaAdmin, creaSocio } from './fabbrica.ts';
import { indirizzo } from './posta.ts';

usaAmbiente();

describe('Documenti: invio con la casella non configurata', () => {
  let admin: Sessione;
  beforeEach(async () => { admin = await creaAdmin(); });

  const righeInvio = async () => (await db.app.query('SELECT * FROM documento_invio')).rows;

  it('senza casella l\'invio risponde 409 e non registra', async () => {
    const emessa = atteso(await api(admin, 'POST', '/api/documenti', {
      intestatario: 'Ospite_test', causale: 'gara_test', righe: [{ descrizione: 'Iscrizione', importo: 10 }],
    }), 201, 'libera');
    const r = await api(admin, 'POST', `/api/documenti/${emessa.id}/invio`, { destinatario: indirizzo('ospite') });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(r.body.error, /non configurato/);
    assert.equal((await righeInvio()).length, 0);

    const p = await api(admin, 'POST', '/api/impostazioni/email-prova', { destinatario: indirizzo('prova') });
    assert.equal(p.status, 409, JSON.stringify(p.body));
  });

  it('Crea e invia senza casella: ricevuta emessa, invio in errore', async () => {
    const a = indirizzo('socio');
    const socio = await creaSocio(admin, 'socio1', { ricarica: 40, email: a });
    const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${socio.id}`), 200, 'voci');
    const r = await api(admin, 'POST', '/api/documenti', {
      socio_id: socio.id, causale: 'ricarica_test',
      voci: [{ tipo: voci.data[0].tipo, id: voci.data[0].id }], invia_email: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.numero, 1);
    assert.equal(r.body.invio.esito, 'errore');
    assert.match(r.body.invio.errore, /non configurato/);
    const [riga] = await righeInvio();
    assert.equal(riga.destinatario, a);
    assert.equal(riga.esito, 'errore');
  });
});
