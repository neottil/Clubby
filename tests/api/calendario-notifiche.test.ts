/**
 * Le notifiche immediate del calendario (spec 023, R19–R23), al servizio push
 * finto della suite. Il backend di questo file ha il solo modulo Calendario:
 * i dispositivi si iscrivono lo stesso (le rotte /api/push/* esistono con
 * l'uno o l'altro modulo), le ricevute no.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso } from './helpers.ts';
import { push, usaAmbiente } from './ambiente.ts';
import { iscrivi, type DispositivoFinto } from './pushFinto.ts';
import { abilita, creaAccount, creaAttivita, creaSocio } from './fabbrica.ts';
import { corpoSlot, creaSlot, giorno, giornoEsteso, preparaClub, type Club } from './calendario-comune.ts';
import { rotteRicevute } from './moduli.ts';

usaAmbiente({ ENABLE_MODULE_CALENDARIO: 'true', ENABLE_MODULE_RICEVUTE: 'false' });

describe('Calendario: notifiche immediate', () => {
  let club: Club;
  let d1: DispositivoFinto;
  let d2: DispositivoFinto;

  beforeEach(async () => {
    club = await preparaClub();
    d1 = push.dispositivo();
    d2 = push.dispositivo();
    await iscrivi(club.socio1.utente, d1);
    await iscrivi(club.socio2.utente, d2);
  });

  const testo = (data: string, ora: string, attivita = 'agility_test') =>
    `${giornoEsteso(data)} alle ${ora} · ${attivita} con Paolo_test Bruni_test`;

  it('con il solo modulo calendario le rotte push rispondono e quelle delle ricevute no', async () => {
    assert.equal((await api(club.socio1.utente, 'GET', '/api/push/chiave')).status, 200);
    const ricevute = rotteRicevute(club.socio1.id).filter(([, p]) => !p.startsWith('/api/push/'));
    for (const [metodo, percorso, corpo] of ricevute) {
      assert.equal((await api(club.admin, metodo, percorso, corpo)).status, 404, `${metodo} ${percorso}`);
    }
  });

  it('la creazione notifica i soci partecipanti', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club, { soci: [club.socio1.id, club.socio2.id] }));
    for (const d of [d1, d2]) {
      assert.deepEqual(await d.notifiche(), [{
        tipo: 'calendario',
        titolo: 'Nuovo incontro',
        testo: testo(giorno(3), '9:00'),
        url: `/calendario?data=${giorno(3)}`,
        tag: `calendario-${s.id}`,
      }]);
    }
  });

  it('le push del calendario hanno urgency normal', async () => {
    await creaSlot(club.istruttore, corpoSlot(club));
    const [arrivata] = push.ricevute();
    assert.equal(arrivata.headers.urgency, 'normal');
    // Durano fino all'inizio dello slot, fra tre giorni alle 9: meno di 4 giorni.
    const ttl = Number(arrivata.headers.ttl);
    assert.ok(ttl > 2 * 86_400 && ttl <= 4 * 86_400, `TTL ${ttl}`);
  });

  it('una modifica notifica aggiunti, tolti e rimasti', async () => {
    const terzo = push.dispositivo();
    const u3 = await creaAccount(club.admin, 'luca');
    const s3 = await creaSocio(club.admin, 'luca', { account: u3, nome: 'luca', cognome: 'verdi' });
    await iscrivi(u3, terzo);

    const s = await creaSlot(club.istruttore, corpoSlot(club, { soci: [club.socio1.id, club.socio2.id] }));
    push.azzera();
    atteso(await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, {
      data: giorno(4), ora_inizio: '16:00', ora_fine: '17:00', soci: [club.socio1.id, s3.id],
    }), 200, 'modifica');

    const [rimasto] = await d1.notifiche();
    assert.equal(rimasto.titolo, 'Incontro spostato');
    assert.equal(rimasto.testo, testo(giorno(4), '16:00'));
    const [tolto] = await d2.notifiche();
    assert.equal(tolto.titolo, 'Non sei più in questo incontro');
    // Con il giorno e l'ora di prima: quelli che il socio aveva in mente.
    assert.equal(tolto.testo, testo(giorno(3), '9:00'));
    const [aggiunto] = await terzo.notifiche();
    assert.equal(aggiunto.titolo, 'Nuovo incontro');

    // Solo l'attività: "Incontro cambiato". Solo l'ora di fine: nessuna notifica.
    const rally = await creaAttivita(club.admin, 'rally');
    await abilita(club.admin, club.istruttore, [club.attivita, rally]);
    push.azzera();
    atteso(await api(club.istruttore, 'PATCH', `/api/calendario/${s.id}`, { attivita_id: rally }), 200, 'attività');
    assert.equal((await d1.notifiche())[0].titolo, 'Incontro cambiato');
    assert.equal((await d1.notifiche())[0].testo, testo(giorno(4), '16:00', 'rally_test'));
  });

  it('l\'eliminazione notifica l\'annullamento', async () => {
    const s = await creaSlot(club.istruttore, corpoSlot(club, { data: giorno(0), ora_inizio: '23:00', ora_fine: '23:30' }));
    push.azzera();
    assert.equal((await api(club.istruttore, 'DELETE', `/api/calendario/${s.id}`)).status, 204);
    const [n] = await d1.notifiche();
    assert.equal(n.titolo, 'Incontro annullato');
    assert.equal(n.testo, testo(giorno(0), '23:00'));
  });

  it('un socio senza dispositivi non fa fallire il salvataggio', async () => {
    const senza = await creaSocio(club.admin, 'senza');
    push.rispondi(d1.id, 500);
    const s = await creaSlot(club.istruttore, corpoSlot(club, { soci: [senza.id, club.socio1.id, club.socio2.id] }));
    assert.equal(s.soci.length, 3);
    // Il dispositivo che rifiuta non toglie la notifica all'altro.
    assert.equal((await d2.notifiche()).length, 1);
  });
});
