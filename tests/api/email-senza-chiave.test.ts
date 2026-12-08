/**
 * Un backend senza SECRETS_ENCRYPTION_KEY (spec 017, R28): la password della
 * casella non si può salvare, e quindi non si invia niente. Il backend parte
 * lo stesso: la chiave è facoltativa, e un club che non usa l'invio non la
 * deve configurare.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, type Sessione } from './helpers.ts';
import { casellaDiProva, db, usaAmbiente } from './ambiente.ts';
import { creaAdmin } from './fabbrica.ts';
import { indirizzo } from './posta.ts';

usaAmbiente({ SECRETS_ENCRYPTION_KEY: '' });

describe('Impostazioni: casella senza chiave di cifratura', () => {
  let admin: Sessione;
  beforeEach(async () => { admin = await creaAdmin(); });

  it('senza chiave la password non si salva e l\'invio risponde 409', async () => {
    const imp = atteso(await api(admin, 'GET', '/api/impostazioni'), 200, 'impostazioni');
    assert.equal(imp.email_cifratura_disponibile, false);
    assert.equal(imp.email_configurata, false);

    const r = await api(admin, 'PATCH', '/api/impostazioni', casellaDiProva());
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(r.body.error, /SECRETS_ENCRYPTION_KEY/);
    // Niente scritto: nemmeno il server, che arrivava nello stesso corpo.
    const dopo = atteso(await api(admin, 'GET', '/api/impostazioni'), 200, 'impostazioni');
    assert.equal(dopo.smtp_host, '');
    const { rows } = await db.app.query(`SELECT valore FROM impostazione WHERE chiave = 'smtp_password'`);
    assert.equal(rows[0].valore, '');

    // Gli altri campi della casella si salvano anche senza chiave.
    const senzaPassword = { ...casellaDiProva() };
    delete senzaPassword.smtp_password;
    atteso(await api(admin, 'PATCH', '/api/impostazioni', senzaPassword), 200, 'senza password');

    const p = await api(admin, 'POST', '/api/impostazioni/email-prova', { destinatario: indirizzo('prova') });
    assert.equal(p.status, 409, JSON.stringify(p.body));
  });
});
