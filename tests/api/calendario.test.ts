/**
 * Calendario degli incontri (spec 023): permessi, regole degli slot e chi
 * vede che cosa. Le notifiche stanno in calendario-notifiche.test.ts e
 * calendario-promemoria.test.ts.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso } from './helpers.ts';
import { db, usaAmbiente } from './ambiente.ts';
import { abilita, creaAdmin, creaAttivita, creaIstruttore, creaSocio } from './fabbrica.ts';
import { corpoSlot, creaSlot, giorno, preparaClub, slotPassato, type Club } from './calendario-comune.ts';

usaAmbiente({ ENABLE_MODULE_CALENDARIO: 'true' });

describe('Calendario: permessi', () => {
  let club: Club;
  beforeEach(async () => { club = await preparaClub(); });

  it('un socio e un admin non istruttore non creano slot (403)', async () => {
    const r = await api(club.socio1.utente, 'POST', '/api/calendario', corpoSlot(club));
    assert.equal(r.status, 403, JSON.stringify(r.body));
    const adminSocio = await creaAdmin('admin2', 'socio');
    assert.equal((await api(adminSocio, 'POST', '/api/calendario', corpoSlot(club))).status, 403);
  });

  it('lo slot creato ha come titolare chi lo crea anche se il corpo indica un altro istruttore', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club, { istruttore_id: club.admin.id }));
    assert.equal(s.istruttore.id, club.istruttore.id);
    assert.equal(s.proprio, true);
    assert.equal(s.istruttore.cognome, 'Bruni_test');
    assert.match(s.istruttore.colore, /^#[0-9A-F]{6}$/i);
  });

  it('un istruttore non modifica né elimina lo slot di un altro (404)', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club));
    const altro = await creaIstruttore(club.admin, 'istr2', [club.attivita]);
    assert.equal((await api(altro, 'PATCH', `/api/calendario/${s.id}`, { ora_fine: '11:00' })).status, 404);
    assert.equal((await api(altro, 'DELETE', `/api/calendario/${s.id}`)).status, 404);
    // Nemmeno il socio dello slot, che lo vede.
    assert.equal((await api(club.socio1.utente, 'DELETE', `/api/calendario/${s.id}`)).status, 404);
  });

  it('l\'admin non modifica né elimina lo slot di un istruttore (403)', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club));
    assert.equal((await api(club.admin, 'PATCH', `/api/calendario/${s.id}`, { ora_fine: '11:00' })).status, 403);
    assert.equal((await api(club.admin, 'DELETE', `/api/calendario/${s.id}`)).status, 403);
  });

  it('admin istruttore modifica il proprio slot e riceve 403 su quello di un altro', async () => {
    await abilita(club.admin, club.admin, [club.attivita]);
    const mio = await creaSlot(club.admin, corpoSlot(club, { ora_inizio: '11:00', ora_fine: '12:00' }));
    const r = await api(club.admin, 'PATCH', `/api/calendario/${mio.id}`, { ora_fine: '12:30' });
    assert.equal(atteso(r, 200, 'modifica').ora_fine, '12:30');
    const suo = await creaSlot(club.istruttore, corpoSlot(club, { soci: [club.socio2.id] }));
    assert.equal((await api(club.admin, 'PATCH', `/api/calendario/${suo.id}`, { ora_fine: '10:30' })).status, 403);
  });
});

describe('Calendario: regole dello slot', () => {
  let club: Club;
  beforeEach(async () => { club = await preparaClub(); });

  const crea = (extra: Record<string, unknown>) => api(club.istruttore, 'POST', '/api/calendario', corpoSlot(club, extra));

  it('rifiuta un\'attività a cui l\'istruttore non è abilitato', async () => {
    const altra = await creaAttivita(club.admin, 'obedience');
    const r = await crea({ attivita_id: altra });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /abilitato/);
  });

  it('rifiuta un\'attività disattivata', async () => {
    const spenta = await creaAttivita(club.admin, 'spenta', 30, false);
    await abilita(club.admin, club.istruttore, [club.attivita, spenta]);
    const r = await crea({ attivita_id: spenta });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /disattivata/);
  });

  it('rifiuta fine non successiva all\'inizio', async () => {
    assert.equal((await crea({ ora_inizio: '10:00', ora_fine: '10:00' })).status, 400);
    assert.equal((await crea({ ora_inizio: '10:00', ora_fine: '09:00' })).status, 400);
  });

  it('rifiuta orari non multipli di 15 minuti', async () => {
    assert.equal((await crea({ ora_inizio: '09:10', ora_fine: '10:00' })).status, 400);
    assert.equal((await crea({ ora_inizio: '09:00', ora_fine: '9:45' })).status, 400);
    assert.equal((await crea({ ora_inizio: '09:15', ora_fine: '09:30' })).status, 201);
  });

  it('crea uno slot di tutto il giorno senza orari', async () => {
    const s = atteso(await crea({ tutto_il_giorno: true, ora_inizio: undefined, ora_fine: undefined }), 201, 'tutto il giorno');
    assert.equal(s.tutto_il_giorno, true);
    assert.equal(s.ora_inizio, null);
    assert.equal(s.ora_fine, null);
  });

  it('rifiuta tutto il giorno con orari, o orari senza tutto il giorno', async () => {
    assert.equal((await crea({ tutto_il_giorno: true })).status, 400);
    assert.equal((await crea({ ora_inizio: undefined, ora_fine: undefined })).status, 400);
  });

  it('rifiuta uno slot senza soci', async () => {
    assert.equal((await crea({ soci: [] })).status, 400);
    assert.equal((await crea({ soci: undefined })).status, 400);
    assert.equal((await crea({ soci: ['00000000-0000-0000-0000-000000000000'] })).status, 400);
  });

  it('un socio ripetuto nel corpo compare una volta sola', async () => {
    const s = atteso(await crea({ soci: [club.socio1.id, club.socio1.id, club.socio2.id] }), 201, 'slot');
    assert.deepEqual(s.soci.map((x: any) => x.id).sort(), [club.socio1.id, club.socio2.id].sort());
  });

  it('rifiuta uno slot sovrapposto a un altro dello stesso istruttore (409)', async () => {
    await creaSlot(club.istruttore, corpoSlot(club));
    const r = await crea({ ora_inizio: '09:30', ora_fine: '10:30', soci: [club.socio2.id] });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.deepEqual(r.body.dettagli, {
      conflitto: 'istruttore',
      slot: { data: giorno(3), tutto_il_giorno: false, ora_inizio: '09:00', ora_fine: '10:00' },
    });
    // Uno di tutto il giorno si sovrappone a ogni slot di quel giorno.
    const tutto = await crea({ tutto_il_giorno: true, ora_inizio: null, ora_fine: null, soci: [club.socio2.id] });
    assert.equal(tutto.status, 409);
    const { rows } = await db.app.query('SELECT COUNT(*) AS n FROM calendario_slot');
    assert.equal(Number(rows[0].n), 1);
  });

  it('uno slot che finisce alle 10 e uno che inizia alle 10 non sono sovrapposti', async () => {
    await creaSlot(club.istruttore, corpoSlot(club));
    assert.equal((await crea({ ora_inizio: '10:00', ora_fine: '11:00' })).status, 201);
  });

  it('un socio impegnato in uno slot sovrapposto non viene inserito (409 con l\'elenco)', async () => {
    const altro = await creaIstruttore(club.admin, 'istr2', [club.attivita]);
    await creaSlot(altro, corpoSlot(club, { ora_inizio: '09:30', ora_fine: '10:30' }));
    const r = await crea({ soci: [club.socio1.id, club.socio2.id] });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal(r.body.error, 'mario_test rossi_test ha già un incontro dalle 9:30 alle 10:30');
    // Solo orari: niente attività, istruttore o altri partecipanti.
    assert.deepEqual(r.body.dettagli, {
      conflitto: 'soci',
      soci: [{ id: club.socio1.id, nome: 'mario_test', cognome: 'rossi_test', tutto_il_giorno: false, ora_inizio: '09:30', ora_fine: '10:30' }],
    });
  });

  it('dopo il 409 lo slot esistente del socio è invariato', async () => {
    const altro = await creaIstruttore(club.admin, 'istr2', [club.attivita]);
    const esistente = await creaSlot(altro, corpoSlot(club));
    assert.equal((await crea({ soci: [club.socio1.id, club.socio2.id] })).status, 409);
    const visti = atteso(await api(club.socio1.utente, 'GET', `/api/calendario?da=${giorno(3)}&a=${giorno(3)}`), 200, 'elenco');
    assert.equal(visti.length, 1);
    assert.equal(visti[0].id, esistente.id);
    const { rows } = await db.app.query('SELECT COUNT(*) AS n FROM calendario_slot');
    assert.equal(Number(rows[0].n), 1);
  });

  it('rifiuta uno slot in un giorno passato', async () => {
    assert.equal((await crea({ data: giorno(-1) })).status, 400);
  });

  it('accetta uno slot per oggi', async () => {
    const s = atteso(await crea({ data: giorno(0) }), 201, 'oggi');
    assert.equal(s.modificabile, false);
    assert.equal(s.eliminabile, true);
  });

  it('PATCH cambia orari, attività e soci e rifà i controlli di R6–R10', async () => {
    const seconda = await creaAttivita(club.admin, 'rally');
    await abilita(club.admin, club.istruttore, [club.attivita, seconda]);
    const s = await creaSlot(club.istruttore, corpoSlot(club));
    const r = atteso(await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, {
      ora_inizio: '14:00', ora_fine: '15:30', attivita_id: seconda, soci: [club.socio2.id],
    }), 200, 'modifica');
    assert.equal(r.ora_inizio, '14:00');
    assert.equal(r.ora_fine, '15:30');
    assert.equal(r.attivita.id, seconda);
    assert.deepEqual(r.soci.map((x: any) => x.id), [club.socio2.id]);

    // Gli stessi controlli della creazione.
    const non = await creaAttivita(club.admin, 'non_abilitata');
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { attivita_id: non })).status, 400);
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { soci: [] })).status, 400);
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { ora_fine: '13:00' })).status, 400);
    await creaSlot(club.istruttore, corpoSlot(club, { ora_inizio: '16:00', ora_fine: '17:00' }));
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { ora_fine: '16:30' })).status, 409);
    // Passare a tutto il giorno toglie gli orari; qui si sovrappone all'altro slot.
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { tutto_il_giorno: true })).status, 409);
  });

  it('il giorno dello slot la modifica risponde 409', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(0) }));
    const r = await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { ora_fine: '10:30' });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /puoi solo eliminarlo/);
  });

  it('rifiuta lo spostamento a oggi', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club));
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { data: giorno(0) })).status, 400);
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { data: giorno(1) })).status, 200);
  });

  it('il giorno dello slot l\'eliminazione riesce', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(0) }));
    assert.equal((await api(club.istruttore, 'DELETE', `/api/calendario/${s.id}`)).status, 204);
  });

  it('uno slot di ieri non si elimina (409)', async () => {
    const id = await slotPassato(club.istruttore.id, club.attivita, giorno(-1), club.socio1.id);
    assert.equal((await api(club.istruttore, 'DELETE', `/api/calendario/${id}`)).status, 409);
    assert.equal((await api(club.istruttore, 'PATCH', `/api/calendario/${id}`, { ora_fine: '10:30' })).status, 409);
  });
});

describe('Calendario: chi vede che cosa', () => {
  let club: Club;
  beforeEach(async () => { club = await preparaClub(); });

  const settimana = `da=${giorno(0)}&a=${giorno(6)}`;

  it('il socio vede solo i propri slot e nessun altro partecipante', async () => {
    const suo = await creaSlot(club.istruttore, corpoSlot(club, { soci: [club.socio1.id, club.socio2.id] }));
    await creaSlot(club.istruttore, corpoSlot(club, { ora_inizio: '11:00', ora_fine: '12:00', soci: [club.socio2.id] }));
    const visti = atteso(await api(club.socio1.utente, 'GET', `/api/calendario?${settimana}`), 200, 'elenco');
    assert.equal(visti.length, 1);
    assert.equal(visti[0].id, suo.id);
    assert.ok(!('soci' in visti[0]), 'il socio vede gli altri partecipanti');
    assert.equal(visti[0].istruttore.cognome, 'Bruni_test');
    assert.equal(visti[0].proprio, false);
    assert.equal(visti[0].modificabile, false);
  });

  it('l\'istruttore vede i propri slot completi e quelli altrui solo se vi partecipa, senza gli altri partecipanti', async () => {
    const altro = await creaIstruttore(club.admin, 'istr2', [club.attivita]);
    const { rows } = await db.app.query('SELECT id FROM socio WHERE id_viewer = $1', [club.istruttore.id]);
    const schedaIstruttore = rows[0].id;
    const mio = await creaSlot(club.istruttore, corpoSlot(club));
    const dove = await creaSlot(altro, corpoSlot(club, { data: giorno(4), soci: [schedaIstruttore, club.socio2.id] }));
    await creaSlot(altro, corpoSlot(club, { data: giorno(5), soci: [club.socio2.id] }));

    const visti = atteso(await api(club.istruttore, 'GET', `/api/calendario?${settimana}`), 200, 'elenco');
    assert.deepEqual(visti.map((s: any) => s.id), [mio.id, dove.id]);
    assert.equal(visti[0].soci.length, 1);
    assert.equal(visti[0].modificabile, true);
    assert.ok(!('soci' in visti[1]));
    assert.equal(visti[1].proprio, false);
  });

  it('l\'admin vede tutti gli slot con i partecipanti', async () => {
    const altro = await creaIstruttore(club.admin, 'istr2', [club.attivita]);
    await creaSlot(club.istruttore, corpoSlot(club));
    await creaSlot(altro, corpoSlot(club, { soci: [club.socio2.id] }));
    const visti = atteso(await api(club.admin, 'GET', `/api/calendario?${settimana}`), 200, 'elenco');
    assert.equal(visti.length, 2);
    for (const s of visti) {
      assert.equal(s.soci.length, 1);
      assert.equal(s.modificabile, false);
    }
    // Due istruttori, due colori diversi.
    assert.notEqual(visti[0].istruttore.colore, visti[1].istruttore.colore);
  });

  it('il filtro istruttore restringe l\'elenco', async () => {
    const altro = await creaIstruttore(club.admin, 'istr2', [club.attivita]);
    await creaSlot(club.istruttore, corpoSlot(club));
    const suo = await creaSlot(altro, corpoSlot(club, { soci: [club.socio2.id] }));
    const visti = atteso(await api(club.admin, 'GET', `/api/calendario?${settimana}&istruttore_id=${altro.id}`), 200, 'elenco');
    assert.deepEqual(visti.map((s: any) => s.id), [suo.id]);
  });

  it('rifiuta un intervallo più lungo di 62 giorni', async () => {
    assert.equal((await api(club.admin, 'GET', `/api/calendario?da=${giorno(0)}&a=${giorno(61)}`)).status, 200);
    assert.equal((await api(club.admin, 'GET', `/api/calendario?da=${giorno(0)}&a=${giorno(62)}`)).status, 400);
    assert.equal((await api(club.admin, 'GET', '/api/calendario')).status, 400);
  });
});

describe('Calendario: soci e attività con slot', () => {
  let club: Club;
  beforeEach(async () => { club = await preparaClub(); });

  it('un socio con slot futuri non si elimina (400)', async () => {
    await creaSlot(club.istruttore, corpoSlot(club));
    const r = await api(club.admin, 'DELETE', `/api/soci/${club.socio1.id}`);
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.match(r.body.error, /slot del calendario/);
  });

  it('un socio con soli slot passati si elimina', async () => {
    const solo = await creaSocio(club.admin, 'passato');
    await slotPassato(club.istruttore.id, club.attivita, giorno(-2), solo.id);
    assert.equal((await api(club.admin, 'DELETE', `/api/soci/${solo.id}`)).status, 204);
  });

  it('un\'attività con slot futuri non si elimina (409), con soli slot passati sì', async () => {
    await creaSlot(club.istruttore, corpoSlot(club));
    assert.equal((await api(club.admin, 'DELETE', `/api/attivita/${club.attivita}`)).status, 409);

    const vecchia = await creaAttivita(club.admin, 'vecchia');
    await slotPassato(club.istruttore.id, vecchia, giorno(-2), club.socio1.id);
    assert.equal((await api(club.admin, 'DELETE', `/api/attivita/${vecchia}`)).status, 204);
  });
});
