/**
 * Il telefono del socio salvato senza spazi (spec 021, parte 1).
 *
 * Il backend salva il telefono in una forma sola, senza spazi né separatori;
 * il formato di lettura (`333 123 4567`) è del frontend. La migrazione 009
 * porta alla stessa forma i numeri già salvati: qui si prova che, digitati
 * uguali, un numero salvato dalle API e uno allineato dalla migrazione sono
 * identici.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { api, type Sessione } from './helpers.ts';
import { db, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaSocio } from './fabbrica.ts';

usaAmbiente();

const MIGRAZIONE = new URL('../../backend/src/db/migrations/009_telefono_senza_spazi.sql', import.meta.url);

/**
 * I casi della tabella "Casi della migrazione" della spec 021: prima (come
 * digitato o come era salvato) e dopo (come è salvato). `null` dopo = NULL;
 * `undefined` dopo = la migrazione non lo tocca, le API lo rifiutano (400).
 */
const CASI: [prima: string, dopo: string | null | undefined][] = [
  ['3331234567', '3331234567'],
  ['333 1234567', '3331234567'],
  ['333-123-4567', '3331234567'],
  ['333.123.4567', '3331234567'],
  ['(333) 123 4567', '3331234567'],
  ['  333 123 4567  ', '3331234567'],
  ['333/1234567', '3331234567'],
  ['+39 333 1234567', '+393331234567'],
  ['0039 3331234567', '+393331234567'],
  ['02 1234567', '021234567'],
  ['+44 20 7946 0958', '+442079460958'],
  ['333 1234567 (mamma)', undefined],
  ['333+1234567', undefined],
  ['', null],
  ['   ', null],
];

describe('Soci: telefono senza spazi', () => {
  let admin: Sessione;
  beforeEach(async () => { admin = await creaAdmin(); });

  const crea = (telefono: unknown) =>
    api(admin, 'POST', '/api/soci', { nome: 'Tel_test', cognome: 'Fono_test', telefono });
  const telefonoDi = async (id: string) =>
    (await db.app.query('SELECT telefono FROM socio WHERE id = $1', [id])).rows[0].telefono;

  it('salva il telefono senza spazi, punti, trattini, barre e parentesi', async () => {
    const r = await crea(' (333) 123-45.67 ');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.telefono, '3331234567', 'la risposta porta il valore salvato');
    assert.equal(await telefonoDi(r.body.id), '3331234567');

    const modificato = await api(admin, 'PATCH', `/api/soci/${r.body.id}`, { telefono: '333 765/4321' });
    assert.equal(modificato.status, 200, JSON.stringify(modificato.body));
    assert.equal(await telefonoDi(r.body.id), '3337654321');
  });

  it('il prefisso resta in testa, 0039 diventa +39', async () => {
    assert.equal((await crea('+39 333 123 4567')).body.telefono, '+393331234567');
    assert.equal((await crea('0039 333 1234567')).body.telefono, '+393331234567');
  });

  it('fissi ed esteri si salvano senza spazi come i cellulari', async () => {
    assert.equal((await crea('02 1234567')).body.telefono, '021234567');
    assert.equal((await crea('+44 20 7946 0958')).body.telefono, '+442079460958');
  });

  it('un telefono vuoto si salva come null', async () => {
    const vuoto = await crea('');
    assert.equal(vuoto.status, 201, JSON.stringify(vuoto.body));
    assert.equal(await telefonoDi(vuoto.body.id), null);
    const spazi = await crea('   ');
    assert.equal(await telefonoDi(spazi.body.id), null);
    // In una PATCH, svuotarlo lo porta a null; non inviarlo non lo tocca.
    const pieno = await crea('3331234567');
    await api(admin, 'PATCH', `/api/soci/${pieno.body.id}`, { note: 'nota_test' });
    assert.equal(await telefonoDi(pieno.body.id), '3331234567');
    await api(admin, 'PATCH', `/api/soci/${pieno.body.id}`, { telefono: '' });
    assert.equal(await telefonoDi(pieno.body.id), null);
  });

  it('rifiuta un telefono con lettere o con un + in mezzo, 400, socio invariato', async () => {
    for (const telefono of ['333 1234567 (mamma)', '333+1234567', 'abc']) {
      const r = await crea(telefono);
      assert.equal(r.status, 400, `${telefono}: ${JSON.stringify(r.body)}`);
      assert.match(r.body.error, /solo cifre/);
    }
    const socio = await crea('3331234567');
    const r = await api(admin, 'PATCH', `/api/soci/${socio.body.id}`, { telefono: '333 tel', note: 'cambiata_test' });
    assert.equal(r.status, 400, JSON.stringify(r.body));
    const dopo = (await db.app.query('SELECT telefono, note FROM socio WHERE id = $1', [socio.body.id])).rows[0];
    assert.equal(dopo.telefono, '3331234567');
    assert.notEqual(dopo.note, 'cambiata_test', 'un 400 non scrive nemmeno gli altri campi');
  });

  it('ogni caso della tabella della migrazione, salvato dalle API, dà il valore della colonna dopo', async () => {
    for (const [prima, dopo] of CASI) {
      const r = await crea(prima);
      if (dopo === undefined) {
        assert.equal(r.status, 400, `${JSON.stringify(prima)}: atteso 400, ${JSON.stringify(r.body)}`);
        continue;
      }
      assert.equal(r.status, 201, `${JSON.stringify(prima)}: ${JSON.stringify(r.body)}`);
      assert.equal(await telefonoDi(r.body.id), dopo, `${JSON.stringify(prima)} dalle API`);
    }
  });

  it('la migrazione 009 porta i casi della tabella alla colonna dopo, come le API', async () => {
    // I valori "di prima" si scrivono direttamente nel database: è proprio
    // ciò che le API non permettono più di scrivere, ed è quello che la
    // migrazione trova nei club.
    const ids: string[] = [];
    for (const [prima] of CASI) {
      const { rows } = await db.app.query(
        `INSERT INTO socio (nome, cognome, telefono) VALUES ('Mig_test', 'Razione_test', $1) RETURNING id`,
        [prima]
      );
      ids.push(rows[0].id);
    }
    await db.app.query(await readFile(MIGRAZIONE, 'utf8'));
    for (const [i, [prima, dopo]] of CASI.entries()) {
      const atteso = dopo === undefined ? prima : dopo;
      assert.equal(await telefonoDi(ids[i]), atteso, `${JSON.stringify(prima)} dopo la migrazione`);
    }
    // Rilanciata non cambia niente.
    await db.app.query(await readFile(MIGRAZIONE, 'utf8'));
    for (const [i, [prima, dopo]] of CASI.entries()) {
      assert.equal(await telefonoDi(ids[i]), dopo === undefined ? prima : dopo);
    }
  });
});

describe('Soci: ricerca per telefono', () => {
  const pagina = async (s: Sessione, percorso: string) => {
    const r = await api(s, 'GET', percorso);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };

  it('una ricerca di sole cifre toglie gli spazi e trova il telefono in qualunque punto', async () => {
    const admin = await creaAdmin();
    const rossi = (await creaSocio(admin, 'rossi')).id;
    await api(admin, 'PATCH', `/api/soci/${rossi}`, { telefono: '333 123 4567' });
    const bianchi = (await creaSocio(admin, 'bianchi')).id;
    await api(admin, 'PATCH', `/api/soci/${bianchi}`, { telefono: '+39 347 000 1111' });

    for (const q of ['3331234567', '333 123', '333123', '333-123', '4567', '123 45']) {
      const b = await pagina(admin, `/api/soci?q=${encodeURIComponent(q)}&limit=50`);
      assert.deepEqual(b.data.map((s: any) => s.id), [rossi], `ricerca ${JSON.stringify(q)}`);
    }
    for (const q of ['+39 347', '0039347', '347 000']) {
      const b = await pagina(admin, `/api/soci?q=${encodeURIComponent(q)}&limit=50`);
      assert.deepEqual(b.data.map((s: any) => s.id), [bianchi], `ricerca ${JSON.stringify(q)}`);
    }
    // Una ricerca con lettere resta per parole.
    const perNome = await pagina(admin, '/api/soci?q=rossi&limit=50');
    assert.deepEqual(perNome.data.map((s: any) => s.id), [rossi]);
  });

  it('un istruttore non cerca sul telefono', async () => {
    const admin = await creaAdmin();
    const istruttore = await creaAccount(admin, 'istruttore1', 'istruttore');
    const rossi = (await creaSocio(admin, 'rossi')).id;
    await api(admin, 'PATCH', `/api/soci/${rossi}`, { telefono: '3331234567' });
    const b = await pagina(istruttore, '/api/soci?q=3331234567&limit=50');
    assert.equal(b.total, 0);
  });

  it('la ricerca degli account con sole cifre toglie gli spazi e trova il telefono', async () => {
    const admin = await creaAdmin();
    const account = await creaAccount(admin, 'socio1');
    const socio = (await creaSocio(admin, 'socio1', { account })).id;
    await api(admin, 'PATCH', `/api/soci/${socio}`, { telefono: '333 123 4567' });

    for (const q of ['333 123', '3331234567', '4567']) {
      const b = await pagina(admin, `/api/admin/users?q=${encodeURIComponent(q)}&limit=50`);
      assert.deepEqual(b.data.map((u: any) => u.id), [account.id], `ricerca ${JSON.stringify(q)}`);
    }
  });
});
