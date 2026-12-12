/**
 * Notifiche push con un backend senza SECRETS_ENCRYPTION_KEY (spec 019,
 * R2-bis): la chiave privata VAPID finirebbe in chiaro nel database, quindi
 * non si genera, e le notifiche rispondono 409.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api } from './helpers.ts';
import { db, push, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin } from './fabbrica.ts';
import { iscrivi } from './pushFinto.ts';

usaAmbiente({ SECRETS_ENCRYPTION_KEY: '' });

describe('Notifiche push senza chiave di cifratura', () => {
  it('senza chiave di cifratura: 409 e nessuna chiave generata', async () => {
    const admin = await creaAdmin();
    const socio = await creaAccount(admin, 'socio1');

    const r = await api(socio, 'GET', '/api/push/chiave');
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(r.body.error, /Notifiche non disponibili.*SECRETS_ENCRYPTION_KEY/);
    const { rows } = await db.app.query(`SELECT chiave FROM impostazione WHERE chiave LIKE 'vapid_%'`);
    assert.equal(rows.length, 0);

    // Un dispositivo si iscrive lo stesso (non servono le chiavi per salvarlo),
    // ma la prova non parte.
    const d = push.dispositivo();
    await iscrivi(socio, d);
    const prova = await api(socio, 'POST', '/api/push/prova', { endpoint: d.iscrizione.endpoint });
    assert.equal(prova.status, 409, JSON.stringify(prova.body));
    assert.equal(push.ricevute().length, 0);
  });
});
