/**
 * Le notifiche programmate del calendario (spec 023, R24–R29): riepilogo
 * dell'istruttore e promemoria del socio, mandati dal batch del giorno.
 *
 * Il backend di questo file fa partire il batch a mezzanotte e controlla ogni
 * 200 ms, così i test non aspettano le 9. Un giro si chiede togliendo la riga
 * di oggi da `calendario_batch` (vedi `giro()`): è anche il recupero di R28,
 * un backend che trova l'ora passata e il giro non fatto.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso } from './helpers.ts';
import { db, NOME_CLUB, push, usaAmbiente } from './ambiente.ts';
import { iscrivi, type DispositivoFinto } from './pushFinto.ts';
import { creaAccount } from './fabbrica.ts';
import { corpoSlot, creaSlot, giorno, giornoEsteso, preparaClub, type Club } from './calendario-comune.ts';

usaAmbiente({ ENABLE_MODULE_CALENDARIO: 'true', CALENDARIO_ORA_BATCH: '00:00', CALENDARIO_INTERVALLO_MS: '200' });

/** Aspetta che il giro di oggi risulti finito. */
async function finito(): Promise<void> {
  const fine = Date.now() + 15_000;
  while (Date.now() < fine) {
    const { rows } = await db.app.query('SELECT completato_at FROM calendario_batch WHERE giorno = $1', [giorno(0)]);
    if (rows[0]?.completato_at) return;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('il batch del calendario non è partito entro 15 secondi');
}

/** Fa girare il batch di oggi e ne aspetta la fine. */
async function giro(): Promise<void> {
  await db.app.query('DELETE FROM calendario_batch WHERE giorno = $1', [giorno(0)]);
  await finito();
}

/** Slot e partecipazioni come se fossero stati programmati ieri, prima del giro di oggi. */
async function programmatiIeri(): Promise<void> {
  await db.app.query(`UPDATE calendario_slot SET spostato_at = NOW() - INTERVAL '1 day'`);
  await db.app.query(`UPDATE calendario_slot_socio SET aggiunto_at = NOW() - INTERVAL '1 day'`);
}

describe('Calendario: notifiche programmate', () => {
  let club: Club;

  beforeEach(async () => {
    // Il giro di oggi risulta fatto: altrimenti il backend lo farebbe a metà
    // della preparazione di un test, con i dati a metà. Se l'ha già fatto
    // sulle tabelle appena azzerate, l'inserimento non cambia nulla.
    await db.app.query(
      'INSERT INTO calendario_batch (giorno, completato_at) VALUES ($1, NOW()) ON CONFLICT DO NOTHING',
      [giorno(0)]
    );
    await finito();
    club = await preparaClub();
  });

  const preferenze = (s: { accessToken: string }, corpo: Record<string, unknown>) =>
    api(s as any, 'PATCH', '/api/preferenze/calendario', corpo);

  it('senza scelta il riepilogo è spento', async () => {
    const p = atteso(await api(club.istruttore, 'GET', '/api/preferenze/calendario'), 200, 'preferenze');
    assert.deepEqual(p, { riepilogo: false, giorni_promemoria: null, istruttore: true, scheda: true, dispositivi: [] });
  });

  it('salva e rilegge il riepilogo attivo', async () => {
    atteso(await preferenze(club.istruttore, { riepilogo: true }), 200, 'riepilogo');
    const p = atteso(await api(club.istruttore, 'GET', '/api/preferenze/calendario'), 200, 'preferenze');
    assert.equal(p.riepilogo, true);
    // Un socio non ha un riepilogo da istruttore.
    assert.equal((await preferenze(club.socio1.utente, { riepilogo: true })).status, 403);
  });

  it('salva i giorni di anticipo e rifiuta 0 o 8', async () => {
    const p = atteso(await preferenze(club.socio1.utente, { giorni_promemoria: 3 }), 200, 'giorni');
    assert.deepEqual(p, { riepilogo: false, giorni_promemoria: 3, istruttore: false, scheda: true, dispositivi: [] });
    for (const v of [0, 8, 1.5, '2']) {
      assert.equal((await preferenze(club.socio1.utente, { giorni_promemoria: v })).status, 400, String(v));
    }
    assert.equal(atteso(await preferenze(club.socio1.utente, { giorni_promemoria: null }), 200, 'nessuno').giorni_promemoria, null);
    // Senza scheda socio non c'è promemoria da ricevere.
    const senza = await creaAccount(club.admin, 'senza_scheda');
    assert.equal((await preferenze(senza, { giorni_promemoria: 1 })).status, 409);
  });

  it('il riepilogo elenca gli slot del giorno in ordine di ora', async () => {
    const d = push.dispositivo();
    await iscrivi(club.istruttore, d);
    await preferenze(club.istruttore, { riepilogo: true });
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(0), ora_inizio: '16:00', ora_fine: '17:00', soci: [club.socio1.id, club.socio2.id] }));
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(0), ora_inizio: '09:00', ora_fine: '10:00' }));
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(1) }));
    push.azzera();

    await giro();
    assert.deepEqual(await d.notifiche(), [{
      tipo: 'calendario',
      titolo: 'Incontri di oggi',
      testo: '9:00 agility_test · rossi_test\n16:00 agility_test · bianchi_test, rossi_test',
      url: `/calendario?data=${giorno(0)}`,
      tag: `riepilogo-${giorno(0)}`,
    }]);
  });

  it('nessun riepilogo in un giorno senza slot', async () => {
    const d = push.dispositivo();
    await iscrivi(club.istruttore, d);
    await preferenze(club.istruttore, { riepilogo: true });
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(1) }));
    push.azzera();
    await giro();
    assert.equal((await d.notifiche()).length, 0);
  });

  it('il promemoria parte N giorni prima alle 9', async () => {
    const d = push.dispositivo();
    await iscrivi(club.socio1.utente, d);
    await preferenze(club.socio1.utente, { giorni_promemoria: 2 });
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(2), ora_inizio: '18:00', ora_fine: '19:00' }));
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(2), ora_inizio: '10:00', ora_fine: '11:00' }));
    // Fra 1 e fra 3 giorni: non oggi.
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(1) }));
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(3) }));
    await programmatiIeri();
    push.azzera();

    await giro();
    const riga = (ora: string) => `${giornoEsteso(giorno(2))} alle ${ora} · agility_test con Paolo_test Bruni_test`;
    assert.deepEqual(await d.notifiche(), [{
      tipo: 'calendario',
      titolo: NOME_CLUB,
      testo: `${riga('10:00')}\n${riga('18:00')}`,
      url: `/calendario?data=${giorno(2)}`,
      tag: `promemoria-${giorno(2)}`,
    }]);
    const [arrivata] = push.ricevute();
    assert.equal(arrivata.headers.urgency, 'normal');
    // Fino all'inizio del primo slot, dopodomani alle 10: meno di 3 giorni.
    assert.ok(Number(arrivata.headers.ttl) <= 3 * 86_400, `TTL ${arrivata.headers.ttl}`);
  });

  it('uno slot creato dopo il momento del promemoria non lo riceve', async () => {
    const d = push.dispositivo();
    await iscrivi(club.socio1.utente, d);
    await preferenze(club.socio1.utente, { giorni_promemoria: 2 });
    // Creato adesso, dopo la mezzanotte del batch di questo file.
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(2) }));
    push.azzera();
    await giro();
    assert.equal((await d.notifiche()).length, 0);
  });

  it('due esecuzioni nello stesso giorno mandano un solo riepilogo e un solo promemoria', async () => {
    const dIstr = push.dispositivo();
    const dSocio = push.dispositivo();
    await iscrivi(club.istruttore, dIstr);
    await iscrivi(club.socio1.utente, dSocio);
    await preferenze(club.istruttore, { riepilogo: true });
    await preferenze(club.socio1.utente, { giorni_promemoria: 1 });
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(0) }));
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(1) }));
    await programmatiIeri();
    push.azzera();

    await giro();
    await giro();
    assert.equal((await dIstr.notifiche()).length, 1);
    assert.equal((await dSocio.notifiche()).length, 1);
    const { rows } = await db.app.query('SELECT tipo FROM calendario_notifica_inviata ORDER BY tipo');
    assert.deepEqual(rows.map(r => r.tipo), ['promemoria', 'riepilogo']);
  });

  it('un servizio push che rifiuta un dispositivo non ferma gli altri invii', async () => {
    const rotto = push.dispositivo();
    const buono = push.dispositivo();
    const altro = push.dispositivo();
    await iscrivi(club.socio1.utente, rotto);
    await iscrivi(club.socio1.utente, buono);
    await iscrivi(club.socio2.utente, altro);
    push.rispondi(rotto.id, 500);
    await preferenze(club.socio1.utente, { giorni_promemoria: 1 });
    await preferenze(club.socio2.utente, { giorni_promemoria: 1 });
    await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(1), soci: [club.socio1.id, club.socio2.id] }));
    await programmatiIeri();
    push.azzera();
    push.rispondi(rotto.id, 500);

    await giro();
    assert.equal((await buono.notifiche()).length, 1);
    assert.equal((await altro.notifiche()).length, 1);
  });
});
