/**
 * Ricevute come notifica push (spec 019): il canale lo decide la scelta del
 * socio, e la notifica arriva al servizio push finto della suite
 * (pushFinto.ts), firmata VAPID e cifrata per ciascun dispositivo.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, type Sessione } from './helpers.ts';
import { casellaDiProva, db, DOMINIO_APP, NOME_CLUB, push, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaSocio, type Utente } from './fabbrica.ts';
import { attendi, arrivatiA, indirizzo } from './posta.ts';
import { iscrivi, verificaVapid, type DispositivoFinto } from './pushFinto.ts';

usaAmbiente();

/** Una settimana: quanto il servizio push tiene la notifica se il telefono è spento. */
const TTL = String(7 * 24 * 60 * 60);

let progressivo = 0;

describe('Ricevute come notifica push', () => {
  let admin: Sessione;

  beforeEach(async () => {
    admin = await creaAdmin();
  });

  const configuraCasella = async () =>
    atteso(await api(admin, 'PATCH', '/api/impostazioni', casellaDiProva()), 200, 'casella');

  interface SocioPush {
    utente: Utente;
    socioId: string;
    email: string;
    dispositivi: DispositivoFinto[];
    voce: { tipo: string; id: string };
  }

  /**
   * Un socio con account, un'email sua in Mailpit, una ricarica da
   * documentare e `quanti` dispositivi; con `preferenza` push la sceglie lui.
   */
  async function socio(nome: string, quanti: number, preferenza: 'push' | 'email' = 'push'): Promise<SocioPush> {
    // Un nome, e quindi un'email, che nessun altro file usa: Mailpit è
    // condiviso, e l'email di una scheda con account è quella dell'account.
    const unico = `${nome}_t${process.pid}_${++progressivo}`;
    const utente = await creaAccount(admin, unico);
    const { id: socioId } = await creaSocio(admin, unico, { account: utente, ricarica: 80 });
    const email = utente.email;
    const dispositivi: DispositivoFinto[] = [];
    for (let i = 0; i < quanti; i++) {
      const d = push.dispositivo();
      await iscrivi(utente, d, `Dispositivo ${i + 1}`);
      dispositivi.push(d);
    }
    if (preferenza === 'push') {
      atteso(await api(utente, 'PATCH', '/api/preferenze', { invio_ricevute: 'push' }), 200, 'preferenza');
    }
    const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${socioId}`), 200, 'voci');
    return { utente, socioId, email, dispositivi, voce: { tipo: voci.data[0].tipo, id: voci.data[0].id } };
  }

  const emetti = (s: SocioPush, extra: Record<string, unknown> = {}) =>
    api(admin, 'POST', '/api/documenti', { socio_id: s.socioId, causale: 'ricarica_test', voci: [s.voce], ...extra });

  const invia = (id: string, corpo: Record<string, unknown> = {}) =>
    api(admin, 'POST', `/api/documenti/${id}/invio`, corpo);

  const righeInvio = async (documentoId: string) =>
    (await db.app.query('SELECT * FROM documento_invio WHERE documento_id = $1 ORDER BY created_at', [documentoId])).rows;

  /** Dà a Mailpit il tempo di ricevere un'eventuale email che non deve esserci. */
  const nessunaEmail = async (a: string) => {
    await new Promise(r => setTimeout(r, 500));
    assert.equal((await arrivatiA(a)).length, 0, `email inattesa a ${a}`);
  };

  const preferenzaDi = async (socioId: string) =>
    (await db.app.query('SELECT invio_ricevute FROM socio WHERE id = $1', [socioId])).rows[0].invio_ricevute;

  it('la notifica di prova arriva al servizio finto, firmata e decifrabile', async () => {
    const utente = await creaAccount(admin, 'socio1');
    const d = push.dispositivo();
    await iscrivi(utente, d);
    const chiave = atteso(await api(utente, 'GET', '/api/push/chiave'), 200, 'chiave').chiave;

    const r = atteso(await api(utente, 'POST', '/api/push/prova', { endpoint: d.iscrizione.endpoint }), 200, 'prova');
    assert.equal(r.esito, 'accettata');
    assert.match(r.codice, /^[0-9a-f-]{36}$/);

    const [arrivata] = push.ricevute();
    assert.ok(arrivata, 'nessuna richiesta al servizio push');
    assert.equal(arrivata.headers['content-encoding'], 'aes128gcm');
    assert.equal(arrivata.headers.ttl, TTL);
    assert.equal(arrivata.headers.urgency, 'normal');
    const token = verificaVapid(arrivata.headers.authorization as string, chiave, push.origine);
    assert.equal(token.sub, `https://${DOMINIO_APP}`);

    const [contenuto] = await d.notifiche();
    assert.equal(contenuto.tipo, 'prova');
    assert.equal(contenuto.titolo, NOME_CLUB);
    assert.equal(contenuto.codice, r.codice);

    // Un dispositivo che il servizio non conosce più: 502 e tolto.
    push.rispondi(d.id, 410);
    const scaduta = await api(utente, 'POST', '/api/push/prova', { endpoint: d.iscrizione.endpoint });
    assert.equal(scaduta.status, 502, JSON.stringify(scaduta.body));
    assert.equal(atteso(await api(utente, 'GET', '/api/push/chiave'), 200, 'chiave').chiave, chiave);
    const { rows } = await db.app.query('SELECT 1 FROM push_iscrizione WHERE id_viewer = $1', [utente.id]);
    assert.equal(rows.length, 0);

    // L'endpoint di un altro account non si prova.
    const altro = await creaAccount(admin, 'socio2');
    const suo = push.dispositivo();
    await iscrivi(altro, suo);
    assert.equal((await api(utente, 'POST', '/api/push/prova', { endpoint: suo.iscrizione.endpoint })).status, 404);
  });

  it('ricevuta a un socio con due dispositivi: due push, nessuna email in Mailpit', async () => {
    await configuraCasella();
    const s = await socio('socio1', 2);
    const emessa = atteso(await emetti(s), 201, 'emissione');

    const r = await invia(emessa.id);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.canale, 'push');
    assert.equal(r.body.esito, 'inviato');
    assert.equal(r.body.destinatario, 'app');
    assert.equal(r.body.dispositivi, 2);

    const chiave = atteso(await api(s.utente, 'GET', '/api/push/chiave'), 200, 'chiave').chiave;
    for (const d of s.dispositivi) {
      const [n] = await d.notifiche();
      assert.deepEqual(n, {
        tipo: 'ricevuta',
        titolo: NOME_CLUB,
        testo: `Ricevuta numero ${emessa.numero}/${emessa.anno} disponibile`,
        url: `/ricevuta/${emessa.id}`,
        tag: `ricevuta-${emessa.id}`,
      });
    }
    for (const a of push.ricevute()) {
      assert.equal(a.headers.ttl, TTL);
      verificaVapid(a.headers.authorization as string, chiave, push.origine);
    }

    // "Crea e invia" all'emissione: lo stesso canale.
    push.azzera();
    const s2 = await socio('socio2', 2);
    const conInvio = atteso(await emetti(s2, { invia_email: true }), 201, 'crea e invia');
    assert.equal(conInvio.invio.canale, 'push');
    assert.equal(conInvio.invio.esito, 'inviato');
    assert.equal(push.ricevute().length, 2);
    await nessunaEmail(s.email);
    await nessunaEmail(s2.email);
  });

  it('con canale push un indirizzo nel corpo non manda email', async () => {
    await configuraCasella();
    const s = await socio('socio1', 1);
    const a = indirizzo('altro');
    const emessa = atteso(await emetti(s, { invia_email: true, email: a }), 201, 'crea e invia');
    assert.equal(emessa.invio.canale, 'push');
    const r = atteso(await invia(emessa.id, { destinatario: a }), 200, 'invio');
    assert.equal(r.canale, 'push');
    assert.equal(push.ricevute().length, 2);
    await nessunaEmail(a);
    await nessunaEmail(s.email);
  });

  it('un dispositivo scaduto (410) sparisce, l\'invio riesce sull\'altro', async () => {
    const s = await socio('socio1', 2);
    push.rispondi(s.dispositivi[0].id, 410);
    const emessa = atteso(await emetti(s), 201, 'emissione');

    const r = atteso(await invia(emessa.id), 200, 'invio');
    assert.equal(r.esito, 'inviato');
    assert.equal(r.dispositivi, 1);
    const rimasti = (await db.app.query('SELECT endpoint FROM push_iscrizione WHERE id_viewer = $1', [s.utente.id])).rows;
    assert.deepEqual(rimasti.map((x: { endpoint: string }) => x.endpoint), [s.dispositivi[1].iscrizione.endpoint]);
  });

  it('nessun dispositivo: errore registrato e nessuna email in Mailpit', async () => {
    await configuraCasella();
    const s = await socio('socio1', 1);
    // Tolto dopo aver scelto la notifica: la preferenza resta push.
    atteso(await api(s.utente, 'DELETE', '/api/push/iscrizioni', { endpoint: s.dispositivi[0].iscrizione.endpoint }), 204, 'tolto');
    const emessa = atteso(await emetti(s), 201, 'emissione');

    const r = await invia(emessa.id);
    assert.equal(r.status, 502, JSON.stringify(r.body));
    assert.match(r.body.error, /Notifica non consegnata/);
    const [riga] = await righeInvio(emessa.id);
    assert.equal(riga.canale, 'push');
    assert.equal(riga.esito, 'errore');
    assert.equal(riga.destinatario, 'app');
    assert.equal(riga.dispositivi, 0);
    await nessunaEmail(s.email);
    assert.equal(await preferenzaDi(s.socioId), 'push');
  });

  it('tutti i dispositivi rifiutano: errore all\'emissione, ricevuta emessa', async () => {
    const s = await socio('socio1', 2);
    for (const d of s.dispositivi) push.rispondi(d.id, 500);
    const emessa = atteso(await emetti(s, { invia_email: true }), 201, 'crea e invia');
    assert.ok(emessa.id, 'la ricevuta va emessa comunque');
    assert.equal(emessa.invio.canale, 'push');
    assert.equal(emessa.invio.esito, 'errore');
    assert.match(emessa.invio.errore, /500/);
    // Un 500 non toglie i dispositivi: può essere un problema passeggero.
    const { rows } = await db.app.query('SELECT 1 FROM push_iscrizione WHERE id_viewer = $1', [s.utente.id]);
    assert.equal(rows.length, 2);
  });

  it('dopo una notifica non consegnata l\'admin la manda per email e la preferenza resta push', async () => {
    const s = await socio('socio1', 1);
    push.rispondi(s.dispositivi[0].id, 500);
    const emessa = atteso(await emetti(s), 201, 'emissione');
    assert.equal((await invia(emessa.id)).status, 502);

    // Senza casella: 409 come nella 017.
    const senza = await invia(emessa.id, { canale: 'email' });
    assert.equal(senza.status, 409, JSON.stringify(senza.body));

    await configuraCasella();
    const r = atteso(await invia(emessa.id, { canale: 'email' }), 200, 'per email');
    assert.equal(r.canale, 'email');
    assert.equal(r.destinatario, s.email);
    assert.equal((await attendi(s.email)).length, 1);
    assert.equal(await preferenzaDi(s.socioId), 'push');

    // A un altro indirizzo scritto dall'admin.
    const genitore = indirizzo('genitore');
    assert.equal(atteso(await invia(emessa.id, { canale: 'email', destinatario: genitore }), 200, 'altro').destinatario, genitore);
    assert.equal((await attendi(genitore)).length, 1);

    // Solo "email" si può chiedere.
    for (const canale of ['push', 'sms', 1]) {
      assert.equal((await invia(emessa.id, { canale })).status, 400, `canale ${JSON.stringify(canale)}`);
    }
  });

  // Spec 020 (R14, R16): "consegnata" dice solo che i servizi push l'hanno
  // accettata. Se il socio non la vede, l'admin la manda comunque per email.
  it('dopo una notifica consegnata l\'admin la manda comunque per email', async () => {
    await configuraCasella();
    const s = await socio('socio1', 1);
    const emessa = atteso(await emetti(s), 201, 'emissione');
    const notifica = atteso(await invia(emessa.id), 200, 'notifica');
    assert.equal(notifica.canale, 'push');
    assert.equal(notifica.esito, 'inviato');
    await nessunaEmail(s.email);

    const r = atteso(await invia(emessa.id, { canale: 'email' }), 200, 'per email dopo la notifica');
    assert.equal(r.canale, 'email');
    assert.equal(r.esito, 'inviato');
    assert.equal(r.destinatario, s.email);
    assert.equal((await attendi(s.email)).length, 1);
    assert.equal(await preferenzaDi(s.socioId), 'push');
  });

  it('senza canale il nuovo tentativo riprova la push', async () => {
    await configuraCasella();
    const s = await socio('socio1', 1);
    push.rispondi(s.dispositivi[0].id, 500);
    const emessa = atteso(await emetti(s), 201, 'emissione');
    assert.equal((await invia(emessa.id)).status, 502);

    push.rispondi(s.dispositivi[0].id, 201);
    const r = atteso(await invia(emessa.id), 200, 'riprova');
    assert.equal(r.canale, 'push');
    assert.equal(r.esito, 'inviato');
    assert.equal((await s.dispositivi[0].notifiche()).length, 2);
    await nessunaEmail(s.email);
  });

  it('libera, socio senza account e preferenza email: solo email', async () => {
    await configuraCasella();
    // Preferenza email con dispositivi iscritti: email lo stesso.
    const conEmail = await socio('socio1', 1, 'email');
    const r1 = atteso(await emetti(conEmail, { invia_email: true }), 201, 'preferenza email');
    assert.equal(r1.invio.canale, 'email');
    assert.equal((await attendi(conEmail.email)).length, 1);

    // Senza account: nessuna preferenza possibile, email.
    const a = indirizzo('senzaaccount');
    const { id: senzaAccount } = await creaSocio(admin, 'socio2', { email: a, ricarica: 30 });
    const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${senzaAccount}`), 200, 'voci');
    const r2 = atteso(await api(admin, 'POST', '/api/documenti', {
      socio_id: senzaAccount, causale: 'ricarica_test', voci: [{ tipo: voci.data[0].tipo, id: voci.data[0].id }], invia_email: true,
    }), 201, 'senza account');
    assert.equal(r2.invio.canale, 'email');
    assert.equal((await attendi(a)).length, 1);

    // Libera.
    const ospite = indirizzo('ospite');
    const r3 = atteso(await api(admin, 'POST', '/api/documenti', {
      intestatario: 'Ospite_test', causale: 'gara_test', righe: [{ descrizione: 'Iscrizione', importo: 15 }],
      invia_email: true, email: ospite,
    }), 201, 'libera');
    assert.equal(r3.invio.canale, 'email');
    assert.equal((await attendi(ospite)).length, 1);

    assert.equal(push.ricevute().length, 0);
  });

  it('il registro e l\'elenco riportano canale e dispositivi', async () => {
    await configuraCasella();
    const s = await socio('socio1', 2);
    const emessa = atteso(await emetti(s, { invia_email: true }), 201, 'crea e invia');
    const [riga] = await righeInvio(emessa.id);
    assert.equal(riga.canale, 'push');
    assert.equal(riga.dispositivi, 2);

    const conEmail = await socio('socio2', 0, 'email');
    const perEmail = atteso(await emetti(conEmail, { invia_email: true }), 201, 'email');
    const [rigaEmail] = await righeInvio(perEmail.id);
    assert.equal(rigaEmail.canale, 'email');
    assert.equal(rigaEmail.dispositivi, null);

    const elenco = atteso(await api(admin, 'GET', '/api/documenti'), 200, 'elenco').data;
    const diPush = elenco.find((d: { id: string }) => d.id === emessa.id);
    assert.equal(diPush.ultimo_invio.canale, 'push');
    assert.equal(diPush.ultimo_invio.dispositivi, 2);
    assert.equal(diPush.ultimo_invio.destinatario, 'app');
    assert.equal(diPush.canale_invio, 'push');
    assert.equal(diPush.email_proposta, s.email);
    const diEmail = elenco.find((d: { id: string }) => d.id === perEmail.id);
    assert.equal(diEmail.ultimo_invio.canale, 'email');
    assert.equal(diEmail.ultimo_invio.dispositivi, null);
    assert.equal(diEmail.canale_invio, 'email');
  });

  it('l\'anteprima dice se si può inviare e se serve l\'indirizzo, senza il canale', async () => {
    const anteprima = async (s: SocioPush) => atteso(await api(admin, 'POST', '/api/documenti/anteprima', {
      socio_id: s.socioId, causale: 'ricarica_test', voci: [s.voce],
    }), 200, 'anteprima').invio;

    const conPush = await socio('socio1', 1);
    const conEmail = await socio('socio2', 0, 'email');

    // Casella non configurata: con la push si invia lo stesso.
    assert.deepEqual(await anteprima(conPush), { possibile: true, indirizzo: false, email: conPush.email });
    assert.deepEqual(await anteprima(conEmail), { possibile: false, indirizzo: true, email: conEmail.email });

    // Push scelta ma nessun dispositivo rimasto, senza casella: solo Crea.
    atteso(await api(conPush.utente, 'DELETE', '/api/push/iscrizioni', { endpoint: conPush.dispositivi[0].iscrizione.endpoint }), 204, 'tolto');
    assert.deepEqual(await anteprima(conPush), { possibile: false, indirizzo: false, email: conPush.email });

    await configuraCasella();
    assert.deepEqual(await anteprima(conEmail), { possibile: true, indirizzo: true, email: conEmail.email });
    const libera = atteso(await api(admin, 'POST', '/api/documenti/anteprima', {
      intestatario: 'Ospite_test', causale: 'gara_test', righe: [{ descrizione: 'Iscrizione', importo: 15 }],
    }), 200, 'libera').invio;
    assert.deepEqual(libera, { possibile: true, indirizzo: true, email: null });
  });

  it('dopo lo scollegamento le push non vanno più ai vecchi dispositivi', async () => {
    await configuraCasella();
    const s = await socio('socio1', 1);
    atteso(await api(admin, 'DELETE', `/api/admin/associa-viewer/${s.socioId}`), [200, 204], 'scollegamento');
    const emessa = atteso(await emetti(s, { invia_email: true }), 201, 'crea e invia');
    assert.equal(emessa.invio.canale, 'email');
    assert.equal(push.ricevute().length, 0);
    assert.equal((await attendi(s.email)).length, 1);
  });
});
