/**
 * Invio delle ricevute per email (spec 017): dall'elenco, una per volta, e
 * con "Crea e invia" all'emissione.
 *
 * La posta arriva al Mailpit della suite (vedi posta.ts), che accetta una sola
 * casella: i test la configurano dalle API come farebbe l'admin
 * (`casellaDiProva()`), e rileggono da Mailpit ciò che il destinatario vedrebbe.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, scaricaBinario, type Sessione } from './helpers.ts';
import { casellaDiProva, db, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaIstruttore, creaSocio } from './fabbrica.ts';
import { attendi, arrivatiA, byteAllegato, indirizzo } from './posta.ts';

usaAmbiente();

const TESTO = 'Buongiorno,\nin allegato la ricevuta.\n\nASD Prova_test';

/** "2026-12-08" → "08/12/2026", come nell'oggetto. */
function dataItaliana(iso: string): string {
  const [a, m, g] = iso.slice(0, 10).split('-');
  return `${g}/${m}/${a}`;
}

describe('Documenti: invio per email', () => {
  let admin: Sessione;

  beforeEach(async () => {
    admin = await creaAdmin();
    atteso(await api(admin, 'PATCH', '/api/impostazioni', casellaDiProva({ ricevuta_email_testo: TESTO })), 200, 'casella');
  });

  /** Un socio con l'email indicata e una ricarica da documentare. */
  async function socioConVoce(email: string) {
    const socio = await creaSocio(admin, 'socio1', { ricarica: 80, email });
    const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${socio.id}`), 200, 'voci');
    return { socio, voce: { tipo: voci.data[0].tipo, id: voci.data[0].id } };
  }

  /** Una ricevuta emessa per un socio con l'email indicata. */
  async function ricevutaDi(email: string, extra: Record<string, unknown> = {}) {
    const { socio, voce } = await socioConVoce(email);
    const emessa = atteso(await api(admin, 'POST', '/api/documenti', {
      socio_id: socio.id, causale: 'ricarica_test', voci: [voce], ...extra,
    }), 201, 'emissione');
    return { socio, emessa };
  }

  const libera = (extra: Record<string, unknown> = {}) => api(admin, 'POST', '/api/documenti', {
    intestatario: 'Ospite_test', causale: 'gara_test',
    righe: [{ descrizione: 'Iscrizione', importo: 15 }], ...extra,
  });

  const invia = (id: string, corpo: Record<string, unknown> = {}, s: Sessione = admin) =>
    api(s, 'POST', `/api/documenti/${id}/invio`, corpo);

  const righeInvio = async (documentoId: string) =>
    (await db.app.query('SELECT * FROM documento_invio WHERE documento_id = $1 ORDER BY created_at', [documentoId])).rows;

  it('invia la ricevuta con oggetto, testo e allegato', async () => {
    const a = indirizzo('socio');
    const { emessa } = await ricevutaDi(a);

    const r = await invia(emessa.id);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.esito, 'inviato');
    assert.equal(r.body.destinatario, a);

    const [m] = await attendi(a);
    assert.ok(m, 'nessuna email arrivata');
    assert.equal(m.Subject, `Ricevuta numero ${emessa.numero} del ${dataItaliana(emessa.data_documento)}`);
    assert.equal(m.Text.trim().replace(/\r\n/g, '\n'), TESTO);
    assert.equal(m.From.Address, process.env.TEST_SMTP_UTENTE);
    assert.equal(m.From.Name, 'ASD Prova_test');
    // Nessun Reply-To: le risposte vanno al mittente.
    assert.deepEqual(m.ReplyTo ?? [], []);
    assert.equal(m.Attachments.length, 1);
    assert.equal(m.Attachments[0].FileName, `ricevuta_${emessa.anno}_${emessa.numero}.pdf`);
    // Il PDF conservato, byte per byte: non uno rigenerato.
    const conservato = await scaricaBinario(admin, `/api/documenti/${emessa.id}`);
    assert.ok((await byteAllegato(m, m.Attachments[0])).equals(conservato.byte), 'allegato diverso dal PDF conservato');
  });

  it('senza destinatario usa l\'email del socio, letta al momento dell\'invio', async () => {
    const vecchia = indirizzo('vecchia');
    const { socio, emessa } = await ricevutaDi(vecchia);
    const nuova = indirizzo('nuova');
    atteso(await api(admin, 'PATCH', `/api/soci/${socio.id}`, { email: nuova }), 200, 'nuova email');

    const r = atteso(await invia(emessa.id), 200, 'invio');
    assert.equal(r.destinatario, nuova);
    assert.equal((await attendi(nuova)).length, 1);
    assert.equal((await arrivatiA(vecchia)).length, 0);
  });

  it('un indirizzo modificato non cambia la scheda socio', async () => {
    const delSocio = indirizzo('socio');
    const { socio, emessa } = await ricevutaDi(delSocio);
    const genitore = indirizzo('genitore');

    const r = atteso(await invia(emessa.id, { destinatario: genitore }), 200, 'invio');
    assert.equal(r.destinatario, genitore);
    assert.equal((await attendi(genitore)).length, 1);
    const scheda = atteso(await api(admin, 'GET', `/api/soci/${socio.id}`), 200, 'scheda');
    assert.equal(scheda.email, delSocio);
  });

  it('senza destinatario una libera usa l\'ultimo indirizzo', async () => {
    const a = indirizzo('ospite');
    const emessa = atteso(await libera({ invia_email: true, email: a }), 201, 'libera');
    assert.equal(emessa.invio.esito, 'inviato');

    const r = atteso(await invia(emessa.id), 200, 'reinvio');
    assert.equal(r.destinatario, a);
    assert.equal((await attendi(a, 2)).length, 2);
  });

  it('socio senza email: 400 e nessun invio registrato', async () => {
    const { emessa } = await ricevutaDi('');
    const r = await invia(emessa.id);
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.match(r.body.error, /indirizzo/i);
    assert.equal((await righeInvio(emessa.id)).length, 0);

    // Una libera mai inviata, senza destinatario: lo stesso.
    const l = atteso(await libera(), 201, 'libera');
    assert.equal((await invia(l.id)).status, 400);
  });

  it('rifiuta un destinatario non valido', async () => {
    const { emessa } = await ricevutaDi(indirizzo('socio'));
    for (const destinatario of ['senza-chiocciola', 'a@b.it, c@d.it', 'a@b.it\nBcc: c@d.it', 'a b@c.it', 42]) {
      const r = await invia(emessa.id, { destinatario });
      assert.equal(r.status, 400, `${JSON.stringify(destinatario)}: ${JSON.stringify(r.body)}`);
    }
    assert.equal((await righeInvio(emessa.id)).length, 0);
  });

  it('una ricevuta inesistente risponde 404', async () => {
    const r = await invia('00000000-0000-0000-0000-000000000000');
    assert.equal(r.status, 404);
  });

  it('server di posta irraggiungibile: 502 e tentativo registrato con l\'errore', async () => {
    const { emessa } = await ricevutaDi(indirizzo('socio'));
    // Porta 1: nessuno in ascolto, la connessione è rifiutata subito.
    atteso(await api(admin, 'PATCH', '/api/impostazioni', { smtp_host: '127.0.0.1', smtp_porta: 1 }), 200, 'casella rotta');

    const r = await invia(emessa.id);
    assert.equal(r.status, 502, JSON.stringify(r.body));
    const [riga] = await righeInvio(emessa.id);
    assert.equal(riga.esito, 'errore');
    assert.ok(riga.errore && riga.errore.length <= 500, 'manca il motivo');
    assert.ok(riga.inviato_da, 'manca chi ha inviato');
  });

  it('autenticazione rifiutata: l\'errore registrato non contiene la password', async () => {
    const sbagliata = 'Password_Sbagliata_987';
    atteso(await api(admin, 'PATCH', '/api/impostazioni', { smtp_password: sbagliata }), 200, 'password sbagliata');
    const { emessa } = await ricevutaDi(indirizzo('socio'));

    const r = await invia(emessa.id);
    assert.equal(r.status, 502, JSON.stringify(r.body));
    assert.ok(!JSON.stringify(r.body).includes(sbagliata), 'la password è nella risposta');
    const [riga] = await righeInvio(emessa.id);
    assert.equal(riga.esito, 'errore');
    assert.ok(!String(riga.errore).includes(sbagliata), 'la password è nel registro');
  });

  it('l\'elenco riporta l\'ultimo tentativo, anche quando è fallito dopo un invio riuscito', async () => {
    const a = indirizzo('socio');
    const { emessa } = await ricevutaDi(a);
    const mai = await libera();

    const elenco = async () => atteso(await api(admin, 'GET', '/api/documenti'), 200, 'elenco').data as any[];
    let righe = await elenco();
    assert.equal(righe.find(d => d.id === emessa.id).ultimo_invio, null);
    assert.equal(righe.find(d => d.id === emessa.id).email_proposta, a);
    assert.equal(righe.find(d => d.id === mai.body.id).email_proposta, null);

    atteso(await invia(emessa.id), 200, 'invio');
    righe = await elenco();
    const inviata = righe.find(d => d.id === emessa.id).ultimo_invio;
    assert.equal(inviata.esito, 'inviato');
    assert.equal(inviata.destinatario, a);
    assert.equal(inviata.errore, null);

    atteso(await api(admin, 'PATCH', '/api/impostazioni', { smtp_host: '127.0.0.1', smtp_porta: 1 }), 200, 'casella rotta');
    assert.equal((await invia(emessa.id)).status, 502);
    righe = await elenco();
    const fallita = righe.find(d => d.id === emessa.id).ultimo_invio;
    assert.equal(fallita.esito, 'errore');
    assert.ok(fallita.errore);
  });

  it('Crea e invia: ricevuta emessa e inviata al socio', async () => {
    const a = indirizzo('socio');
    const { emessa } = await ricevutaDi(a, { invia_email: true });
    assert.ok(emessa.pdf_base64, 'manca il PDF');
    assert.equal(emessa.invio.esito, 'inviato');
    assert.equal(emessa.invio.destinatario, a);
    const [m] = await attendi(a);
    assert.equal(m.Subject, `Ricevuta numero ${emessa.numero} del ${dataItaliana(emessa.data_documento)}`);
  });

  it('Crea e invia a un indirizzo modificato', async () => {
    const altro = indirizzo('altro');
    const { emessa } = await ricevutaDi(indirizzo('socio'), { invia_email: true, email: altro });
    assert.equal(emessa.invio.destinatario, altro);
    assert.equal((await attendi(altro)).length, 1);
  });

  it('Crea senza invio: nessuna email e invio null', async () => {
    const a = indirizzo('socio');
    const { emessa } = await ricevutaDi(a);
    assert.equal(emessa.invio, null);
    assert.equal((await arrivatiA(a)).length, 0);
  });

  it('ricevuta libera: inviata all\'indirizzo chiesto', async () => {
    const a = indirizzo('ospite');
    const r = await libera({ invia_email: true, email: a });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.invio.esito, 'inviato');
    assert.equal((await attendi(a)).length, 1);
  });

  it('libera con invia_email senza email: 400 e nessuna ricevuta emessa', async () => {
    const r = await libera({ invia_email: true });
    assert.equal(r.status, 400, JSON.stringify(r.body));
    const elenco = atteso(await api(admin, 'GET', '/api/documenti'), 200, 'elenco');
    assert.equal(elenco.total, 0);

    // Lo stesso per un socio senza email.
    const { socio, voce } = await socioConVoce('');
    const s = await api(admin, 'POST', '/api/documenti', { socio_id: socio.id, causale: 'x_test', voci: [voce], invia_email: true });
    assert.equal(s.status, 400, JSON.stringify(s.body));
    assert.equal(atteso(await api(admin, 'GET', '/api/documenti'), 200, 'elenco').total, 0);
  });

  it('server di posta irraggiungibile all\'emissione: ricevuta emessa, invio in errore', async () => {
    atteso(await api(admin, 'PATCH', '/api/impostazioni', { smtp_host: '127.0.0.1', smtp_porta: 1 }), 200, 'casella rotta');
    const { emessa } = await ricevutaDi(indirizzo('socio'), { invia_email: true });
    assert.equal(emessa.numero, 1);
    assert.equal(emessa.invio.esito, 'errore');
    assert.ok(emessa.invio.errore);
    const [riga] = await righeInvio(emessa.id);
    assert.equal(riga.esito, 'errore');
  });

  it('invia una ricevuta di un anno chiuso', async () => {
    const a = indirizzo('socio');
    const { emessa } = await ricevutaDi(a);
    // L'anno in corso non si chiude dalle API: lo si segna chiuso nel
    // database, che è ciò che il controllo delle scritture legge.
    await db.app.query('INSERT INTO anno_chiuso (anno) VALUES ($1)', [emessa.anno]);
    const r = await invia(emessa.id);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await attendi(a)).length, 1);
  });

  it('socio e istruttore non possono inviare', async () => {
    const { emessa } = await ricevutaDi(indirizzo('socio'));
    const socio = await creaAccount(admin, 'socio2');
    const istruttore = await creaIstruttore(admin, 'istruttore1');
    for (const chi of [socio, istruttore]) {
      assert.equal((await invia(emessa.id, {}, chi)).status, 403);
      assert.equal((await api(chi, 'POST', '/api/impostazioni/email-prova', { destinatario: indirizzo('x') })).status, 403);
    }
    assert.equal((await righeInvio(emessa.id)).length, 0);
  });
});
