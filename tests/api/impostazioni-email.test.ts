/**
 * La casella da cui partono le ricevute (spec 017): configurata dall'admin in
 * Impostazioni, con la password cifrata e mai restituita, e l'email di prova.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, type Sessione } from './helpers.ts';
import { casellaDiProva, db, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaIstruttore } from './fabbrica.ts';
import { attendi, indirizzo } from './posta.ts';

usaAmbiente();

describe('Impostazioni: casella delle ricevute', () => {
  let admin: Sessione;
  beforeEach(async () => { admin = await creaAdmin(); });

  const patch = (corpo: Record<string, unknown>, s: Sessione = admin) => api(s, 'PATCH', '/api/impostazioni', corpo);
  const leggi = async () => atteso(await api(admin, 'GET', '/api/impostazioni'), 200, 'impostazioni');
  const prova = (destinatario: unknown) => api(admin, 'POST', '/api/impostazioni/email-prova', { destinatario });
  const passwordNelDb = async () =>
    (await db.app.query(`SELECT valore FROM impostazione WHERE chiave = 'smtp_password'`)).rows[0].valore as string;

  it('all\'inizio la casella non è configurata e il testo ha un valore di partenza', async () => {
    const imp = await leggi();
    assert.equal(imp.smtp_host, '');
    assert.equal(imp.smtp_porta, 587);
    assert.equal(imp.smtp_sicurezza, 'starttls');
    assert.equal(imp.smtp_password_impostata, false);
    assert.equal(imp.email_configurata, false);
    assert.equal(imp.email_cifratura_disponibile, true);
    assert.ok(imp.ricevuta_email_testo.includes('in allegato la ricevuta'));
  });

  it('salva la casella e non restituisce la password', async () => {
    const casella = casellaDiProva({ ricevuta_email_testo: 'Saluti_test' });
    const r = await patch(casella);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    for (const corpo of [r.body, await leggi()]) {
      assert.equal(corpo.smtp_host, casella.smtp_host);
      assert.equal(corpo.smtp_porta, casella.smtp_porta);
      assert.equal(corpo.smtp_utente, casella.smtp_utente);
      assert.equal(corpo.ricevuta_email_testo, 'Saluti_test');
      assert.equal(corpo.smtp_password_impostata, true);
      assert.equal(corpo.email_configurata, true);
      assert.ok(!('smtp_password' in corpo), 'la password è nella risposta');
    }
  });

  it('la password non torna in nessuna risposta', async () => {
    const casella = casellaDiProva();
    atteso(await patch(casella), 200, 'casella');
    const password = String(casella.smtp_password);
    for (const percorso of ['/api/impostazioni', '/api/documenti']) {
      const r = await api(admin, 'GET', percorso);
      assert.ok(!JSON.stringify(r.body).includes(password), `${percorso} contiene la password`);
    }
  });

  it('la password è cifrata nel database', async () => {
    const casella = casellaDiProva();
    atteso(await patch(casella), 200, 'casella');
    const valore = await passwordNelDb();
    assert.match(valore, /^v1:[^:]+:[^:]+:[^:]+$/);
    assert.ok(!valore.includes(String(casella.smtp_password)), 'password in chiaro');

    // Ogni salvataggio cifra con un IV nuovo: due valori diversi.
    atteso(await patch({ smtp_password: casella.smtp_password }), 200, 'di nuovo');
    assert.notEqual(await passwordNelDb(), valore);
  });

  it('password omessa invariata, null la cancella', async () => {
    atteso(await patch(casellaDiProva()), 200, 'casella');
    const prima = await passwordNelDb();
    atteso(await patch({ smtp_host: 'smtp.altro.test' }), 200, 'senza password');
    assert.equal(await passwordNelDb(), prima);

    const r = atteso(await patch({ smtp_password: null }), 200, 'cancella');
    assert.equal(r.smtp_password_impostata, false);
    assert.equal(r.email_configurata, false);
    assert.equal(await passwordNelDb(), '');
  });

  it('rifiuta porta, sicurezza, indirizzi e testo non validi, senza scrivere niente', async () => {
    const non_validi: Array<Record<string, unknown>> = [
      { smtp_porta: 0 }, { smtp_porta: 70000 }, { smtp_porta: 'abc' }, { smtp_porta: 25.5 },
      { smtp_sicurezza: 'tls' },
      { smtp_host: 'smtp.esempio.it\nX: y' }, { smtp_host: 'due parole' },
      { email_mittente_indirizzo: 'non-un-indirizzo' },
      { email_mittente_indirizzo: 'a@b.it, c@d.it' },
      { email_mittente_nome: 'Nome\nBcc: x@y.it' },
      { ricevuta_email_testo: 'x'.repeat(2001) },
    ];
    for (const corpo of non_validi) {
      // Insieme a un campo valido: non deve essere scritto neanche quello.
      const r = await patch({ ...corpo, smtp_utente: 'non_scritto@clubby.test' });
      assert.equal(r.status, 400, `${JSON.stringify(corpo)}: ${JSON.stringify(r.body)}`);
    }
    assert.equal((await leggi()).smtp_utente, '');
  });

  it('l\'email di prova arriva all\'indirizzo indicato', async () => {
    atteso(await patch(casellaDiProva()), 200, 'casella');
    const a = indirizzo('prova');
    const r = await prova(a);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [m] = await attendi(a);
    assert.equal(m.Subject, 'Email di prova da Clubby');
    assert.equal(m.Attachments.length, 0);
  });

  it('email di prova: destinatario non valido 400, casella non configurata 409', async () => {
    assert.equal((await prova('non-valido')).status, 400);
    const r = await prova(indirizzo('prova'));
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(r.body.error, /non configurato/);
  });

  it('con il server irraggiungibile risponde 502 con il messaggio', async () => {
    atteso(await patch(casellaDiProva({ smtp_host: '127.0.0.1', smtp_porta: 1 })), 200, 'casella rotta');
    const r = await prova(indirizzo('prova'));
    assert.equal(r.status, 502, JSON.stringify(r.body));
    assert.match(r.body.error, /Invio non riuscito/);
  });

  it('password cifrata con un\'altra chiave: 409, va reinserita', async () => {
    atteso(await patch(casellaDiProva()), 200, 'casella');
    // Un valore nel formato giusto, ma cifrato con una chiave che non è quella
    // del backend: come dopo un cambio di SECRETS_ENCRYPTION_KEY.
    await db.app.query(
      `UPDATE impostazione SET valore = $1 WHERE chiave = 'smtp_password'`,
      ['v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA==:AAAA']
    );
    const a = indirizzo('prova');
    const r = await prova(a);
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(r.body.error, /reinseriscila/);
    assert.equal((await attendi(a, 1)).length, 0);
  });

  it('socio e istruttore non leggono né scrivono la casella', async () => {
    const socio = await creaAccount(admin, 'socio1');
    const istruttore = await creaIstruttore(admin, 'istruttore1');
    for (const chi of [socio, istruttore]) {
      assert.equal((await api(chi, 'GET', '/api/impostazioni')).status, 403);
      assert.equal((await patch(casellaDiProva(), chi)).status, 403);
    }
  });
});
