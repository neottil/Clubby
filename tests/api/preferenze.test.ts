/**
 * Preferenze del socio: come ricevere le ricevute (spec 019).
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, type Sessione } from './helpers.ts';
import { db, push, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaIstruttore, creaSocio, type Utente } from './fabbrica.ts';
import { iscrivi } from './pushFinto.ts';

usaAmbiente();

describe('Preferenze del socio', () => {
  let admin: Sessione;
  let utente: Utente;
  let socioId: string;

  beforeEach(async () => {
    admin = await creaAdmin();
    utente = await creaAccount(admin, 'socio1');
    socioId = (await creaSocio(admin, 'socio1', { account: utente })).id;
  });

  const preferenzaSalvata = async () =>
    (await db.app.query('SELECT invio_ricevute FROM socio WHERE id = $1', [socioId])).rows[0].invio_ricevute;

  it('di default le ricevute arrivano per email', async () => {
    const p = atteso(await api(utente, 'GET', '/api/preferenze'), 200, 'preferenze');
    assert.equal(p.invio_ricevute, 'email');
    assert.equal(p.email, utente.email);
    assert.deepEqual(p.dispositivi, []);
  });

  it('push senza dispositivi: 409; con un dispositivo: salvata', async () => {
    const r = await api(utente, 'PATCH', '/api/preferenze', { invio_ricevute: 'push' });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(r.body.error, /Attiva prima le notifiche/);
    assert.equal(await preferenzaSalvata(), 'email');

    await iscrivi(utente, push.dispositivo());
    const ok = atteso(await api(utente, 'PATCH', '/api/preferenze', { invio_ricevute: 'push' }), 200, 'push');
    assert.equal(ok.invio_ricevute, 'push');
    assert.equal(await preferenzaSalvata(), 'push');

    // Tornare all'email non chiede niente.
    atteso(await api(utente, 'PATCH', '/api/preferenze', { invio_ricevute: 'email' }), 200, 'email');
    assert.equal(await preferenzaSalvata(), 'email');
  });

  it('rifiuta valori sconosciuti', async () => {
    for (const invio_ricevute of ['sms', '', null, 1, undefined]) {
      const r = await api(utente, 'PATCH', '/api/preferenze', { invio_ricevute });
      assert.equal(r.status, 400, `${JSON.stringify(invio_ricevute)}: ${JSON.stringify(r.body)}`);
    }
  });

  it('elenca i dispositivi senza endpoint né chiavi', async () => {
    const d = push.dispositivo();
    const id = await iscrivi(utente, d, 'Pixel 8');
    const p = atteso(await api(utente, 'GET', '/api/preferenze'), 200, 'preferenze');
    assert.equal(p.dispositivi.length, 1);
    assert.deepEqual(Object.keys(p.dispositivi[0]).sort(), ['created_at', 'descrizione', 'id']);
    assert.equal(p.dispositivi[0].id, id);
    assert.equal(p.dispositivi[0].descrizione, 'Pixel 8');
    assert.ok(!JSON.stringify(p).includes(d.iscrizione.keys.auth));
  });

  it('account senza scheda: 409', async () => {
    for (const s of [await creaAccount(admin, 'senzascheda'), await creaIstruttore(admin, 'istruttore1'), admin]) {
      const g = await api(s, 'GET', '/api/preferenze');
      assert.equal(g.status, 409, JSON.stringify(g.body));
      assert.match(g.body.error, /Nessuna scheda socio collegata/);
      const p = await api(s, 'PATCH', '/api/preferenze', { invio_ricevute: 'email' });
      assert.equal(p.status, 409, JSON.stringify(p.body));
    }
  });

  it('ognuno cambia solo la propria scheda', async () => {
    const altro = await creaAccount(admin, 'socio2');
    const altraScheda = (await creaSocio(admin, 'socio2', { account: altro })).id;
    await iscrivi(utente, push.dispositivo());
    atteso(await api(utente, 'PATCH', '/api/preferenze', { invio_ricevute: 'push' }), 200, 'push');
    const { rows } = await db.app.query('SELECT invio_ricevute FROM socio WHERE id = $1', [altraScheda]);
    assert.equal(rows[0].invio_ricevute, 'email');
  });
});
