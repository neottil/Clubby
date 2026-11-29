/**
 * Anni e loro chiusura (spec 015): l'elenco degli anni, la verifica e la
 * chiusura, e le scritture datate in un anno chiuso, che rispondono 409.
 *
 * Si chiude sempre l'anno **precedente** a quello in corso, l'unico che si
 * può chiudere senza dipendere dalla data in cui gira la suite. Ogni caso
 * parte da un database vuoto, quindi da nessun anno chiuso.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, saldo, scaricaBinario, type Sessione } from './helpers.ts';
import { db, usaAmbiente } from './ambiente.ts';
import {
  creaAccount, creaAdmin, creaAttivita, creaIstruttore, creaSocio,
} from './fabbrica.ts';

usaAmbiente();

const corrente = new Date().getFullYear();
const precedente = corrente - 1;
/** Una data dell'anno chiuso. */
const nelChiuso = (mmgg = '06-15') => `${precedente}-${mmgg}`;

/** Un incontro registrato dall'admin; senza istruttore se `istruttore` manca. */
async function incontro(admin: Sessione, socio: string, attivita: string, data: string, istruttore?: Sessione, costo = 30): Promise<string> {
  const r = await api(admin, 'POST', '/api/incontri', {
    socio_id: socio, data_incontro: data, attivita_id: attivita, costo,
    ...(istruttore ? { istruttore_id: istruttore.id } : {}),
  });
  return atteso(r, 201, `incontro del ${data}`).id;
}

async function chiudi(admin: Sessione, anno = precedente): Promise<void> {
  atteso(await api(admin, 'POST', `/api/anni/${anno}/chiusura`), 201, `chiusura del ${anno}`);
}

/** 409 con il messaggio dell'anno chiuso. */
function annoChiuso(r: { status: number; body: any }, cosa: string): void {
  assert.equal(r.status, 409, `${cosa}: ${JSON.stringify(r.body)}`);
  assert.match(r.body.error, new RegExp(`${precedente} è chiuso`), cosa);
}

/**
 * Un admin e un'attività; `coperto` è un socio con voucher, quindi i suoi
 * incontri non sono voci da registrare; `scoperto` non ha voucher.
 */
async function club() {
  const admin = await creaAdmin('istruttore1');
  const educazione = await creaAttivita(admin, 'educazione', 30);
  // La ricarica con cui nasce il voucher è datata oggi: non pesa sull'anno da chiudere.
  const coperto = await creaSocio(admin, 'coperto', { ricarica: 100 });
  const scoperto = (await creaSocio(admin, 'scoperto')).id;
  return { admin, educazione, coperto, scoperto };
}

describe('Anni e chiusura', () => {
  describe('elenco degli anni', () => {
    it('elenca gli anni dal primo con dati all\'anno corrente', async () => {
      const { admin, educazione, coperto } = await club();
      const socio = await creaAccount(admin, 'socio1');

      // Solo dati di quest'anno: un anno solo.
      assert.deepEqual(atteso(await api(socio, 'GET', '/api/anni'), 200, 'anni'), [{ anno: corrente, chiuso: false }]);

      await incontro(admin, coperto.id, educazione, `${corrente - 2}-04-01`);
      await chiudi(admin);
      const anni = atteso(await api(socio, 'GET', '/api/anni'), 200, 'anni');
      assert.deepEqual(anni.map((a: any) => [a.anno, a.chiuso]), [
        [corrente, false], [precedente, true], [corrente - 2, false],
      ]);
      assert.ok(anni[1].chiuso_il, 'un anno chiuso dice quando');
    });
  });

  describe('verifica e chiusura', () => {
    it('la verifica elenca incontri da rendicontare e voci da registrare dell\'anno', async () => {
      const { admin, educazione, coperto, scoperto } = await club();
      // Da rendicontare: ha un istruttore, ed è coperto da voucher (non è una voce).
      const daRendicontare = await incontro(admin, coperto.id, educazione, nelChiuso(), admin);
      // Da registrare: senza voucher; senza istruttore, quindi non da rendicontare.
      const daRegistrare = await incontro(admin, scoperto, educazione, nelChiuso('07-01'));
      // Nell'anno in corso: non conta.
      await incontro(admin, scoperto, educazione, `${corrente}-01-01`, admin);

      const v = atteso(await api(admin, 'GET', `/api/anni/${precedente}/verifica-chiusura`), 200, 'verifica');
      assert.equal(v.chiudibile, false);
      assert.equal(v.incontri_da_rendicontare.totale, 1);
      assert.deepEqual(v.incontri_da_rendicontare.righe.map((r: any) => r.id), [daRendicontare]);
      assert.equal(v.voci_da_registrare.totale, 1);
      assert.deepEqual(v.voci_da_registrare.righe.map((r: any) => [r.tipo, r.id]), [['incontro', daRegistrare]]);
    });

    it('chiusura: 409 se resta qualcosa da fare, per l\'anno corrente e se già chiuso; altrimenti chiude', async () => {
      const { admin, educazione, coperto, scoperto } = await club();
      const daRendicontare = await incontro(admin, coperto.id, educazione, nelChiuso(), admin);
      const daRegistrare = await incontro(admin, scoperto, educazione, nelChiuso('07-01'));

      const bloccata = await api(admin, 'POST', `/api/anni/${precedente}/chiusura`);
      assert.equal(bloccata.status, 409, JSON.stringify(bloccata.body));
      assert.equal(bloccata.body.dettagli.chiudibile, false, 'il 409 porta la verifica');
      assert.equal(bloccata.body.dettagli.incontri_da_rendicontare.totale, 1);

      // Si fa ciò che manca: si rendiconta e si registra.
      atteso(await api(admin, 'POST', '/api/incontri/rendiconta', { ids: [daRendicontare] }), 200, 'rendicontazione');
      atteso(await api(admin, 'POST', '/api/documenti', {
        socio_id: scoperto, causale: 'anni_test', voci: [{ tipo: 'incontro', id: daRegistrare }],
      }), 201, 'ricevuta');

      const v = atteso(await api(admin, 'GET', `/api/anni/${precedente}/verifica-chiusura`), 200, 'verifica');
      assert.equal(v.chiudibile, true);
      const chiusa = await api(admin, 'POST', `/api/anni/${precedente}/chiusura`);
      assert.equal(chiusa.status, 201, JSON.stringify(chiusa.body));
      assert.equal(chiusa.body.anno, precedente);
      assert.equal(chiusa.body.chiuso_da, admin.id);

      assert.equal((await api(admin, 'POST', `/api/anni/${precedente}/chiusura`)).status, 409, 'già chiuso');
      assert.equal((await api(admin, 'POST', `/api/anni/${corrente}/chiusura`)).status, 409, 'anno in corso');
      assert.equal((await api(admin, 'POST', `/api/anni/${corrente + 1}/chiusura`)).status, 409, 'anno futuro');
      assert.equal((await api(admin, 'POST', '/api/anni/abc/chiusura')).status, 400, 'anno non valido');
    });

    it('gli incontri senza istruttore non bloccano la chiusura', async () => {
      const { admin, educazione, coperto } = await club();
      await incontro(admin, coperto.id, educazione, nelChiuso());
      const v = atteso(await api(admin, 'GET', `/api/anni/${precedente}/verifica-chiusura`), 200, 'verifica');
      assert.equal(v.incontri_da_rendicontare.totale, 0);
      assert.equal(v.chiudibile, true);
    });

    it('socio e istruttore non verificano né chiudono un anno: 403', async () => {
      const { admin, educazione } = await club();
      const socio = await creaAccount(admin, 'socio1');
      const istruttore = await creaIstruttore(admin, 'istruttore2', [educazione]);
      for (const chi of [socio, istruttore]) {
        assert.equal((await api(chi, 'GET', `/api/anni/${precedente}/verifica-chiusura`)).status, 403);
        assert.equal((await api(chi, 'POST', `/api/anni/${precedente}/chiusura`)).status, 403);
      }
      assert.equal((await api(admin, 'GET', '/api/anni')).body[0].chiuso, false, 'niente è stato chiuso');
    });

    it('un anno chiuso non si riapre: nessuna rotta di riapertura', async () => {
      const { admin } = await club();
      await chiudi(admin);
      for (const metodo of ['DELETE', 'PUT', 'PATCH']) {
        assert.equal((await api(admin, metodo, `/api/anni/${precedente}/chiusura`)).status, 404, metodo);
      }
      assert.equal((await api(admin, 'GET', '/api/anni')).body[1].chiuso, true);
    });
  });

  describe('scritture in un anno chiuso', () => {
    it('incontri in un anno chiuso: creazione, modifica, spostamento, eliminazione e rendicontazione a 409', async () => {
      const { admin, educazione, coperto } = await club();
      const istruttore = await creaIstruttore(admin, 'istruttore2', [educazione]);
      // Coperto da voucher e senza istruttore: niente blocca la chiusura, e
      // niente altro ne impedirebbe la modifica.
      const vecchio = await incontro(admin, coperto.id, educazione, nelChiuso());
      const nuovo = await incontro(admin, coperto.id, educazione, `${corrente}-01-01`, istruttore);
      await chiudi(admin);

      annoChiuso(await api(admin, 'POST', '/api/incontri', {
        socio_id: coperto.id, data_incontro: nelChiuso('09-09'), attivita_id: educazione, istruttore_id: admin.id, costo: 30,
      }), 'creazione dell\'admin');
      annoChiuso(await api(istruttore, 'POST', '/api/incontri', {
        socio_id: coperto.id, data_incontro: nelChiuso('09-09'), attivita_id: educazione, costo: 30,
      }), 'creazione dell\'istruttore');
      annoChiuso(await api(admin, 'PATCH', `/api/incontri/${vecchio}`, { costo: 99 }), 'modifica');
      annoChiuso(await api(admin, 'PATCH', `/api/incontri/${nuovo}`, { data_incontro: nelChiuso('12-31') }), 'spostamento nel chiuso');
      annoChiuso(await api(istruttore, 'PATCH', `/api/incontri/${nuovo}`, { data_incontro: nelChiuso('12-31') }), 'spostamento dell\'istruttore');
      annoChiuso(await api(admin, 'DELETE', `/api/incontri/${vecchio}`), 'eliminazione');
      annoChiuso(await api(admin, 'POST', '/api/incontri/rendiconta', { ids: [vecchio, nuovo] }), 'rendicontazione');

      // Niente è cambiato, e l'incontro di quest'anno resta da rendicontare.
      const letto = atteso(await api(admin, 'GET', `/api/incontri/${vecchio}`), 200, 'lettura');
      assert.equal(Number(letto.costo), 30);
      const attuale = atteso(await api(admin, 'GET', `/api/incontri/${nuovo}`), 200, 'lettura');
      assert.equal(attuale.data_incontro, `${corrente}-01-01`);
      assert.equal(attuale.rendicontato_il, null);
      // Nell'anno aperto si lavora come prima.
      atteso(await api(admin, 'PATCH', `/api/incontri/${nuovo}`, { costo: 40 }), 200, 'modifica nell\'anno aperto');
    });

    it('ricarica datata in un anno chiuso: 409', async () => {
      const { admin, coperto } = await club();
      await chiudi(admin);
      const prima = await saldo(admin, coperto.id);
      annoChiuso(await api(admin, 'POST', `/api/voucher/${coperto.voucherId}/movimenti`, {
        tipo: 'ricarica', importo: 50, data_movimento: nelChiuso(),
      }), 'ricarica');
      assert.equal(await saldo(admin, coperto.id), prima);
      atteso(await api(admin, 'POST', `/api/voucher/${coperto.voucherId}/movimenti`, {
        tipo: 'ricarica', importo: 50, data_movimento: `${corrente}-01-01`,
      }), 201, 'ricarica nell\'anno aperto');
    });

    it('rinnovo e correzione del numero in un anno chiuso: 409', async () => {
      const { admin, scoperto } = await club();
      // Rinnovo dell'anno da chiudere, con la tessera ancora in corso.
      const rinnovo = atteso(await api(admin, 'POST', '/api/tesseramenti', {
        socio_id: scoperto, data_rinnovo: nelChiuso('09-01'), scadenza: `${corrente + 1}-08-31`, numero_tessera: 'T-1', importo: 45,
      }), 201, 'rinnovo');
      // La sua quota è una voce: va registrata prima di chiudere.
      atteso(await api(admin, 'POST', '/api/documenti', {
        socio_id: scoperto, causale: 'anni_test', voci: [{ tipo: 'tesseramento', id: rinnovo.id }],
      }), 201, 'ricevuta della quota');
      await chiudi(admin);

      annoChiuso(await api(admin, 'PATCH', `/api/tesseramenti/rinnovi/${rinnovo.id}`, { numero_tessera: 'T-2' }), 'correzione del numero');
      annoChiuso(await api(admin, 'POST', '/api/tesseramenti', {
        socio_id: scoperto, data_rinnovo: nelChiuso('10-01'), scadenza: `${corrente + 2}-08-31`, numero_tessera: 'T-1',
      }), 'rinnovo nel chiuso');
      const storico = atteso(await api(admin, 'GET', `/api/tesseramenti/${scoperto}`), 200, 'storico');
      assert.deepEqual(storico.map((t: any) => t.numero_tessera), ['T-1']);
    });

    it('ricevuta con una voce o una riga di un anno chiuso: 409', async () => {
      const { admin, educazione, scoperto } = await club();
      const voce = await incontro(admin, scoperto, educazione, nelChiuso());
      // Una voce rimasta da registrare in un anno chiuso si ha solo se l'anno
      // è stato chiuso a modulo ricevute spento: la chiusura con il modulo
      // attivo la rifiuterebbe. Lo stato si prepara quindi sul database.
      await db.app.query('INSERT INTO anno_chiuso (anno) VALUES ($1)', [precedente]);

      const diSocio = { socio_id: scoperto, causale: 'anni_test', voci: [{ tipo: 'incontro', id: voce }] };
      annoChiuso(await api(admin, 'POST', '/api/documenti/anteprima', diSocio), 'anteprima con una voce');
      annoChiuso(await api(admin, 'POST', '/api/documenti', diSocio), 'emissione con una voce');

      const libera = {
        intestatario: 'Mario Rossi', causale: 'anni_test',
        righe: [
          { data: `${corrente}-01-01`, descrizione: 'Quota gara', importo: 10 },
          { data: nelChiuso(), descrizione: 'Quota gara dell\'anno prima', importo: 15 },
        ],
      };
      annoChiuso(await api(admin, 'POST', '/api/documenti/anteprima', libera), 'anteprima libera');
      annoChiuso(await api(admin, 'POST', '/api/documenti', libera), 'emissione libera');
      assert.equal(atteso(await api(admin, 'GET', '/api/documenti'), 200, 'elenco').total, 0, 'nessuna ricevuta emessa');
    });

    it('dopo la chiusura letture, PDF e saldo invariati', async () => {
      const { admin, educazione, coperto } = await club();
      const socio = await creaAccount(admin, 'socio1');
      const scheda = await creaSocio(admin, 'socio1', { account: socio, ricarica: 80 });
      const vecchio = await incontro(admin, scheda.id, educazione, nelChiuso(), undefined, 30);
      await incontro(admin, coperto.id, educazione, nelChiuso('08-08'));
      // Ricevuta della ricarica di oggi, per riaprirne il PDF dopo la chiusura.
      const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${scheda.id}`), 200, 'voci');
      const ricevuta = atteso(await api(admin, 'POST', '/api/documenti', {
        socio_id: scheda.id, causale: 'anni_test', voci: voci.data.map((v: any) => ({ tipo: v.tipo, id: v.id })),
      }), 201, 'ricevuta');

      const fotografia = async () => ({
        elenco: atteso(await api(admin, 'GET', `/api/incontri?anno=${precedente}`), 200, 'elenco'),
        delSocio: atteso(await api(socio, 'GET', `/api/incontri?anno=${precedente}`), 200, 'elenco del socio'),
        dettaglio: atteso(await api(admin, 'GET', `/api/incontri/${vecchio}`), 200, 'dettaglio'),
        saldo: await saldo(admin, scheda.id),
        movimenti: atteso(await api(admin, 'GET', `/api/voucher/${scheda.voucherId}/movimenti`), 200, 'movimenti'),
      });
      const prima = await fotografia();
      await chiudi(admin);
      const dopo = await fotografia();

      assert.deepEqual(dopo, prima);
      assert.equal(prima.elenco.total, 2);
      assert.equal(prima.saldo, 50, '80 di ricarica meno 30 dell\'incontro nell\'anno chiuso');
      const pdf = await scaricaBinario(socio, `/api/documenti/${ricevuta.id}`);
      assert.equal(pdf.status, 200);
      assert.equal(pdf.byte.subarray(0, 4).toString(), '%PDF');
    });
  });
});
