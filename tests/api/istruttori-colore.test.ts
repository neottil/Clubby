/**
 * Il colore degli istruttori nel calendario (spec 023, R36-bis): dalla
 * tavolozza, unico nel club, scelto dall'admin. Sta fuori dal modulo
 * Calendario come le abilitazioni: questo file gira col modulo spento.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso } from './helpers.ts';
import { db, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaIstruttore, type Utente } from './fabbrica.ts';

usaAmbiente();

const BLU = '#192DFD';
const ARANCIO = '#B83B07';
const PETROLIO = '#00544D';

describe('Colori degli istruttori', () => {
  let admin: Utente;
  beforeEach(async () => { admin = await creaAdmin(); });

  const colori = async (s = admin) => {
    const elenco = atteso(await api(s, 'GET', '/api/istruttori'), 200, 'istruttori');
    return new Map<string, string>(elenco.map((i: any) => [i.id, i.colore]));
  };

  it('un istruttore nuovo riceve il primo colore libero', async () => {
    const istr = await creaIstruttore(admin, 'istr1');
    const primi = await colori();
    // L'admin (istruttore anche lui) e istr1: i primi due della tavolozza.
    assert.deepEqual(new Set(primi.values()), new Set([BLU, ARANCIO]));
    const nuovo = await creaIstruttore(admin, 'istr2');
    const dopo = await colori();
    assert.equal(dopo.get(nuovo.id), PETROLIO);
    // Il colore di chi l'aveva già non cambia.
    assert.equal(dopo.get(istr.id), primi.get(istr.id));
    // Lo vede anche chi non è admin.
    const socio = await creaAccount(admin, 'socio1');
    assert.equal((await colori(socio)).get(nuovo.id), PETROLIO);
  });

  it('l\'admin cambia il colore e la tavolozza dice chi ha ciascuno', async () => {
    const istr = await creaIstruttore(admin, 'istr1');
    await colori();
    const r = atteso(await api(admin, 'PUT', `/api/istruttori/${istr.id}/colore`, { colore: '#c20c67' }), 200, 'colore');
    assert.deepEqual(r, { istruttore_id: istr.id, colore: '#C20C67' });
    const tavolozza = atteso(await api(admin, 'GET', '/api/istruttori/colori'), 200, 'tavolozza');
    assert.equal(tavolozza.length, 12);
    assert.deepEqual(tavolozza.find((t: any) => t.colore === '#C20C67'), { colore: '#C20C67', nome: 'Lampone', istruttore_id: istr.id });
    // Il suo colore di prima è tornato libero.
    assert.equal(tavolozza.filter((t: any) => t.istruttore_id !== null).length, 2);
  });

  it('un colore che la tavolozza non ha più viene sostituito col primo libero', async () => {
    const istr = await creaIstruttore(admin, 'istr1');
    await colori();
    // Com'era sui database con la tavolozza di prima del 17/12/2026.
    await db.app.query(`UPDATE istruttore_colore SET colore = '#86198F' WHERE istruttore_id = $1`, [istr.id]);
    const dopo = await colori();
    assert.notEqual(dopo.get(istr.id), '#86198F');
    assert.equal(new Set(dopo.values()).size, 2);
    const tavolozza = atteso(await api(admin, 'GET', '/api/istruttori/colori'), 200, 'tavolozza');
    assert.equal(tavolozza.find((t: any) => t.istruttore_id === istr.id)?.colore, dopo.get(istr.id));
  });

  it('rifiuta un colore già di un altro istruttore (409)', async () => {
    const istr = await creaIstruttore(admin, 'istr1');
    const c = await colori();
    const r = await api(admin, 'PUT', `/api/istruttori/${istr.id}/colore`, { colore: c.get(admin.id) });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal((await colori()).get(istr.id), c.get(istr.id));
  });

  it('rifiuta un colore fuori tavolozza (400)', async () => {
    const istr = await creaIstruttore(admin, 'istr1');
    assert.equal((await api(admin, 'PUT', `/api/istruttori/${istr.id}/colore`, { colore: '#123456' })).status, 400);
    assert.equal((await api(admin, 'PUT', `/api/istruttori/${istr.id}/colore`, {})).status, 400);
    // Un account che non è istruttore non ha colore.
    const socio = await creaAccount(admin, 'socio1');
    assert.equal((await api(admin, 'PUT', `/api/istruttori/${socio.id}/colore`, { colore: PETROLIO })).status, 404);
  });

  it('solo l\'admin cambia il colore (403)', async () => {
    const istr = await creaIstruttore(admin, 'istr1');
    assert.equal((await api(istr, 'PUT', `/api/istruttori/${istr.id}/colore`, { colore: PETROLIO })).status, 403);
    assert.equal((await api(istr, 'GET', '/api/istruttori/colori')).status, 403);
  });
});
