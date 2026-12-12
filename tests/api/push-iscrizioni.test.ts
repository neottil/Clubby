/**
 * Chiavi VAPID e dispositivi iscritti alle notifiche (spec 019).
 *
 * I dispositivi sono finti (pushFinto.ts): hanno chiavi vere, come un browser,
 * e un endpoint sul servizio push finto della suite, che il backend ammette
 * con PUSH_ORIGINI_AMMESSE.
 */

import { createCipheriv, randomBytes } from 'node:crypto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, type Sessione } from './helpers.ts';
import { db, push, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaIstruttore } from './fabbrica.ts';
import { iscrivi } from './pushFinto.ts';

usaAmbiente();

const dispositiviDi = async (idViewer: string) =>
  (await db.app.query('SELECT * FROM push_iscrizione WHERE id_viewer = $1 ORDER BY created_at', [idViewer])).rows;

const chiaviSalvate = async () => Object.fromEntries(
  (await db.app.query(`SELECT chiave, valore FROM impostazione WHERE chiave LIKE 'vapid_%'`)).rows
    .map((r: { chiave: string; valore: string }) => [r.chiave, r.valore])
);

describe('Notifiche push: chiavi e dispositivi', () => {
  let admin: Sessione;
  let socio: Sessione & { id: string };

  beforeEach(async () => {
    admin = await creaAdmin();
    socio = await creaAccount(admin, 'socio1');
  });

  it('la chiave pubblica è stabile fra le chiamate ed è quella salvata', async () => {
    const prima = atteso(await api(socio, 'GET', '/api/push/chiave'), 200, 'chiave').chiave;
    // Un punto P-256 non compresso: è quello che vuole pushManager.subscribe.
    assert.equal(Buffer.from(prima, 'base64url').length, 65);
    const istruttore = await creaIstruttore(admin, 'istruttore1');
    for (const s of [socio, admin, istruttore]) {
      assert.equal(atteso(await api(s, 'GET', '/api/push/chiave'), 200, 'chiave').chiave, prima);
    }
    // Dal database, non dalla memoria del processo: sopravvive a un riavvio.
    assert.equal((await chiaviSalvate()).vapid_pubblica, prima);
  });

  it('la chiave privata non esce dalle API e nel database non è in chiaro', async () => {
    atteso(await api(socio, 'GET', '/api/push/chiave'), 200, 'chiave');
    const { vapid_privata } = await chiaviSalvate();
    assert.match(vapid_privata, /^v1:[^:]+:[^:]+:[^:]+$/, 'privata non cifrata');

    const impostazioni = atteso(await api(admin, 'GET', '/api/impostazioni'), 200, 'impostazioni');
    assert.ok(!JSON.stringify(impostazioni).includes('vapid'), 'le chiavi VAPID sono nelle impostazioni');
    const r = atteso(await api(socio, 'GET', '/api/push/chiave'), 200, 'chiave');
    assert.deepEqual(Object.keys(r), ['chiave']);
  });

  it('con una chiave di cifratura diversa: 409 e la coppia salvata resta', async () => {
    // Una coppia salvata con un'altra SECRETS_ENCRYPTION_KEY: GCM non la decifra.
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', randomBytes(32), iv);
    const cifrato = Buffer.concat([c.update('privata-di-un-altro-server', 'utf8'), c.final()]);
    const altra = ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), cifrato.toString('base64')].join(':');
    const pubblica = 'B'.repeat(87);
    await db.app.query(
      `INSERT INTO impostazione (chiave, valore) VALUES ('vapid_pubblica', $1), ('vapid_privata', $2)`,
      [pubblica, altra]
    );

    const r = await api(socio, 'GET', '/api/push/chiave');
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(r.body.error, /Notifiche non disponibili/);
    // Nessuna coppia nuova: spegnerebbe in silenzio i dispositivi di tutti.
    assert.deepEqual(await chiaviSalvate(), { vapid_pubblica: pubblica, vapid_privata: altra });

    const d = push.dispositivo();
    await iscrivi(socio, d);
    const prova = await api(socio, 'POST', '/api/push/prova', { endpoint: d.iscrizione.endpoint });
    assert.equal(prova.status, 409, JSON.stringify(prova.body));
    assert.equal(push.ricevute().length, 0);
  });

  it('registra un dispositivo e non lo duplica', async () => {
    const d = push.dispositivo();
    const id = await iscrivi(socio, d, 'iPhone');
    let righe = await dispositiviDi(socio.id);
    assert.equal(righe.length, 1);
    assert.equal(righe[0].id, id);
    assert.equal(righe[0].endpoint, d.iscrizione.endpoint);
    assert.equal(righe[0].descrizione, 'iPhone');

    // Stesso endpoint, chiavi rinnovate: la stessa riga, aggiornata.
    const rinnovato = push.dispositivo();
    const corpo = { endpoint: d.iscrizione.endpoint, keys: rinnovato.iscrizione.keys, descrizione: 'iPhone di Anna' };
    assert.equal(atteso(await api(socio, 'POST', '/api/push/iscrizioni', corpo), 201, 'di nuovo').id, id);
    righe = await dispositiviDi(socio.id);
    assert.equal(righe.length, 1);
    assert.equal(righe[0].chiave_p256dh, rinnovato.iscrizione.keys.p256dh);
    assert.equal(righe[0].descrizione, 'iPhone di Anna');

    // Lo stesso telefono, entrato con un altro account: passa a quello.
    const altro = await creaAccount(admin, 'socio2');
    await iscrivi(altro, d);
    assert.equal((await dispositiviDi(socio.id)).length, 0);
    assert.equal((await dispositiviDi(altro.id)).length, 1);
  });

  it('rifiuta endpoint verso host non ammessi e chiavi non valide', async () => {
    const buone = push.dispositivo().iscrizione.keys;
    const endpoint = [
      'http://fcm.googleapis.com/fcm/send/abc',          // non https
      'https://fcm.googleapis.com:8443/fcm/send/abc',    // porta
      'https://utente:segreto@fcm.googleapis.com/x',     // credenziali
      'https://backend.clubby.svc.cluster.local/api',    // rete interna
      'https://fcm.googleapis.com.esempio.it/x',         // host che finge
      'https://web.push.apple.com.esempio.it/x',
      'http://127.0.0.1:5432/',
      'non un url',
      42,
    ];
    for (const e of endpoint) {
      const r = await api(socio, 'POST', '/api/push/iscrizioni', { endpoint: e, keys: buone });
      assert.equal(r.status, 400, `${JSON.stringify(e)}: ${JSON.stringify(r.body)}`);
    }
    const valido = push.dispositivo().iscrizione.endpoint;
    const chiavi = [
      undefined,
      {},
      { p256dh: buone.p256dh },
      { auth: buone.auth },
      { p256dh: buone.p256dh.slice(0, 40), auth: buone.auth },
      { p256dh: buone.p256dh, auth: `${buone.auth}AA` },
      { p256dh: 'non/base64+url', auth: buone.auth },
    ];
    for (const keys of chiavi) {
      const r = await api(socio, 'POST', '/api/push/iscrizioni', { endpoint: valido, keys });
      assert.equal(r.status, 400, `${JSON.stringify(keys)}: ${JSON.stringify(r.body)}`);
    }
    assert.equal((await dispositiviDi(socio.id)).length, 0);

    // I servizi veri passano.
    for (const e of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://web.push.apple.com/QGx',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://wns2-db5p.notify.windows.com/w/?token=abc',
    ]) {
      atteso(await api(socio, 'POST', '/api/push/iscrizioni', { endpoint: e, keys: buone }), 201, e);
    }
  });

  it('toglie solo i propri dispositivi', async () => {
    const mio = await iscrivi(socio, push.dispositivo());
    const altro = await creaAccount(admin, 'socio2');
    const suo = await iscrivi(altro, push.dispositivo());

    assert.equal((await api(socio, 'DELETE', `/api/push/iscrizioni/${suo}`)).status, 404);
    assert.equal((await api(admin, 'DELETE', `/api/push/iscrizioni/${suo}`)).status, 404, 'nemmeno l\'admin');
    assert.equal((await dispositiviDi(altro.id)).length, 1);
    assert.equal((await api(socio, 'DELETE', '/api/push/iscrizioni/non-un-id')).status, 404);

    assert.equal((await api(socio, 'DELETE', `/api/push/iscrizioni/${mio}`)).status, 204);
    assert.equal((await dispositiviDi(socio.id)).length, 0);
  });

  it('toglie il dispositivo dal suo endpoint', async () => {
    const d = push.dispositivo();
    await iscrivi(socio, d);
    const altro = await creaAccount(admin, 'socio2');
    const suo = push.dispositivo();
    await iscrivi(altro, suo);

    assert.equal((await api(socio, 'DELETE', '/api/push/iscrizioni', { endpoint: d.iscrizione.endpoint })).status, 204);
    assert.equal((await dispositiviDi(socio.id)).length, 0);
    // Esci non deve fallire: un endpoint che non c'è (o non è suo) dà 204 lo stesso.
    assert.equal((await api(socio, 'DELETE', '/api/push/iscrizioni', { endpoint: d.iscrizione.endpoint })).status, 204);
    assert.equal((await api(socio, 'DELETE', '/api/push/iscrizioni', { endpoint: suo.iscrizione.endpoint })).status, 204);
    assert.equal((await dispositiviDi(altro.id)).length, 1, 'il dispositivo di un altro resta');
  });

  it('all\'undicesimo dispositivo il più vecchio sparisce', async () => {
    const id: string[] = [];
    for (let i = 0; i < 11; i++) id.push(await iscrivi(socio, push.dispositivo(), `Dispositivo ${i + 1}`));
    const rimasti = (await dispositiviDi(socio.id)).map((r: { id: string }) => r.id);
    assert.equal(rimasti.length, 10);
    assert.ok(!rimasti.includes(id[0]), 'il primo doveva sparire');
    assert.deepEqual(rimasti, id.slice(1));
  });
});
