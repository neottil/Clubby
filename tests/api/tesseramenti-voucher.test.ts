/**
 * La quota di tesseramento si scala dal voucher, come un incontro (spec 025).
 *
 * Con un voucher il rinnovo crea un addebito collegato e non è una voce da
 * registrare; senza voucher resta una voce, che si emette con gli incontri.
 * L'ultimo rinnovo si modifica e si elimina con l'anno aperto e senza
 * ricevuta, e l'addebito (quindi il saldo) segue.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso, giorniFa, saldo, type Sessione } from './helpers.ts';
import { usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaAttivita, creaIncontro, creaSocio } from './fabbrica.ts';

usaAmbiente();

const corrente = new Date().getFullYear();
const precedente = corrente - 1;

describe('Tesseramento scalato dal voucher (spec 025)', () => {
  /** Un rinnovo con quota esplicita; restituisce la riga creata. */
  async function rinnova(admin: Sessione, socioId: string, opz: {
    numero?: string; importo?: number; data?: string; scadenza?: string;
  } = {}): Promise<any> {
    const r = await api(admin, 'POST', '/api/tesseramenti', {
      socio_id: socioId,
      numero_tessera: opz.numero ?? `TV_test_${socioId.slice(0, 8)}`,
      data_rinnovo: opz.data ?? giorniFa(0),
      scadenza: opz.scadenza ?? giorniFa(-365),
      ...(opz.importo !== undefined ? { importo: opz.importo } : {}),
    });
    return atteso(r, 201, 'rinnovo');
  }

  async function movimenti(admin: Sessione, voucherId: string): Promise<any[]> {
    return atteso(await api(admin, 'GET', `/api/voucher/${voucherId}/movimenti?limit=100&offset=0`), 200, 'movimenti').data;
  }

  async function vociTesseramento(admin: Sessione, socioId: string, includiEmesse = false): Promise<any[]> {
    const r = await api(admin, 'GET', `/api/documenti/voci?socio_id=${socioId}&limit=100&offset=0${includiEmesse ? '&includi_emesse=1' : ''}`);
    return (atteso(r, 200, 'voci').data as any[]).filter(v => v.tipo === 'tesseramento');
  }

  async function storico(chi: Sessione, socioId: string): Promise<any[]> {
    return atteso(await api(chi, 'GET', `/api/tesseramenti/${socioId}`), 200, 'storico');
  }

  const modifica = (admin: Sessione, id: string, corpo: Record<string, unknown>) =>
    api(admin, 'PATCH', `/api/tesseramenti/rinnovi/${id}`, corpo);

  describe('rinnovo (R1–R7)', () => {
    it('rinnovo di un socio con voucher crea l\'addebito con quota e data del rinnovo', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const data = giorniFa(3);
      const t = await rinnova(admin, socio.id, { importo: 25, data, numero: 'A123' });

      assert.equal(t.dal_voucher, true);
      assert.ok(t.movimento_id, 'movimento_id in risposta');
      const mov = (await movimenti(admin, socio.voucherId!)).find(m => m.tesseramento_id === t.id);
      assert.ok(mov, 'addebito collegato al tesseramento');
      assert.equal(mov.id, t.movimento_id);
      assert.equal(mov.tipo, 'addebito');
      assert.equal(Number(mov.importo), -25);
      assert.equal(mov.data_movimento, data);
      assert.equal(mov.incontro_id, null);
      assert.equal(await saldo(admin, socio.id), 75);
    });

    it('rinnovo con saldo insufficiente porta il voucher in negativo', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 10 });
      await rinnova(admin, socio.id, { importo: 30 });
      assert.equal(await saldo(admin, socio.id), -20);
      // Anche con il saldo già negativo.
      await rinnova(admin, socio.id, { importo: 30, scadenza: giorniFa(-800) });
      assert.equal(await saldo(admin, socio.id), -50);
    });

    it('la quota omessa è quella delle Impostazioni, e si scala quella', async () => {
      const admin = await creaAdmin();
      atteso(await api(admin, 'PATCH', '/api/impostazioni', { quota_tesseramento: 35 }), 200, 'quota');
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const t = await rinnova(admin, socio.id);
      assert.equal(Number(t.importo), 35);
      assert.equal(await saldo(admin, socio.id), 65);
    });

    it('rinnovo senza voucher resta voce da registrare e si emette con un incontro', async () => {
      const admin = await creaAdmin();
      const attivita = await creaAttivita(admin, 'educazione', 30);
      const socio = await creaSocio(admin, 'socio1');
      const t = await rinnova(admin, socio.id, { importo: 25 });
      assert.equal(t.dal_voucher, false);
      assert.equal(t.movimento_id, null);

      const inc = await creaIncontro(admin, { socio: socio.id, attivita, istruttore: admin, costo: 30 });
      const voci = await vociTesseramento(admin, socio.id);
      assert.deepEqual(voci.map(v => v.id), [t.id]);

      const doc = atteso(await api(admin, 'POST', '/api/documenti', {
        socio_id: socio.id, causale: 'prova_test',
        voci: [{ tipo: 'tesseramento', id: t.id }, { tipo: 'incontro', id: inc.id }],
      }), 201, 'emissione');
      assert.equal(Number(doc.importo), 55);
      const emesse = await vociTesseramento(admin, socio.id, true);
      assert.equal(emesse.length, 1);
      assert.equal(emesse[0].documento_id, doc.id);
    });

    it('quota 0 con voucher: nessun movimento e nessuna voce', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const t = await rinnova(admin, socio.id, { importo: 0 });
      assert.equal(t.dal_voucher, true);
      assert.equal(t.movimento_id, null);
      assert.equal((await movimenti(admin, socio.voucherId!)).filter(m => m.tesseramento_id).length, 0);
      assert.equal((await vociTesseramento(admin, socio.id, true)).length, 0);
      assert.equal(await saldo(admin, socio.id), 100);
    });

    it('dal_voucher fissato al rinnovo, non cambia creando il voucher dopo', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1');
      const t = await rinnova(admin, socio.id, { importo: 25 });
      atteso(await api(admin, 'POST', '/api/voucher', { socio_id: socio.id, ricarica: 100 }), 201, 'voucher dopo');

      const [riga] = await storico(admin, socio.id);
      assert.equal(riga.dal_voucher, false);
      assert.equal(await saldo(admin, socio.id), 100, 'il rinnovo non si sposta sul voucher');
      assert.equal((await vociTesseramento(admin, socio.id)).length, 1, 'resta una voce');

      // Neanche modificandone la quota.
      atteso(await modifica(admin, t.id, { importo: 30 }), 200, 'modifica');
      assert.equal(await saldo(admin, socio.id), 100);
    });

    it('tesseramento dal voucher assente dalle voci e dalla verifica di chiusura', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      await rinnova(admin, socio.id, { importo: 25, data: `${precedente}-06-15`, scadenza: `${corrente}-06-15` });
      assert.equal((await vociTesseramento(admin, socio.id, true)).length, 0);

      const v = atteso(await api(admin, 'GET', `/api/anni/${precedente}/verifica-chiusura`), 200, 'verifica');
      assert.equal(v.voci_da_registrare.totale, 0);
      assert.equal(v.chiudibile, true);
    });

    it('descrizione del movimento con numero e scadenza, riallineata dopo la modifica', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const t = await rinnova(admin, socio.id, { importo: 25, numero: 'A123', scadenza: '2099-08-31' });
      const descrizione = async () =>
        (await movimenti(admin, socio.voucherId!)).find(m => m.tesseramento_id === t.id).descrizione;
      assert.equal(await descrizione(), 'Tesseramento n. A123 fino al 31/08/2099');

      atteso(await modifica(admin, t.id, { scadenza: '2099-09-30' }), 200, 'modifica scadenza');
      assert.equal(await descrizione(), 'Tesseramento n. A123 fino al 30/09/2099');

      // Anche la sola correzione del numero (regola della 007).
      atteso(await modifica(admin, t.id, { numero_tessera: 'B456' }), 200, 'correzione numero');
      assert.equal(await descrizione(), 'Tesseramento n. B456 fino al 30/09/2099');
    });
  });

  describe('modifica ed eliminazione (R8–R13)', () => {
    it('modifica della quota aggiorna il movimento e il saldo, anche da e verso 0', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const t = await rinnova(admin, socio.id, { importo: 25 });

      const data = giorniFa(2);
      const r = atteso(await modifica(admin, t.id, { importo: 40, data_rinnovo: data }), 200, 'modifica');
      assert.equal(Number(r.importo), 40);
      assert.equal(await saldo(admin, socio.id), 60);
      let mov = (await movimenti(admin, socio.voucherId!)).filter(m => m.tesseramento_id === t.id);
      assert.equal(mov.length, 1);
      assert.equal(mov[0].data_movimento, data);

      atteso(await modifica(admin, t.id, { importo: 0 }), 200, 'quota a 0');
      assert.equal(await saldo(admin, socio.id), 100);
      mov = (await movimenti(admin, socio.voucherId!)).filter(m => m.tesseramento_id === t.id);
      assert.equal(mov.length, 0, 'addebito eliminato');

      atteso(await modifica(admin, t.id, { importo: 15 }), 200, 'da 0 a 15');
      assert.equal(await saldo(admin, socio.id), 85);
      mov = (await movimenti(admin, socio.voucherId!)).filter(m => m.tesseramento_id === t.id);
      assert.equal(mov.length, 1, 'addebito ricreato');
      assert.equal(Number(mov[0].importo), -15);
      assert.equal((await vociTesseramento(admin, socio.id, true)).length, 0, 'mai fra le voci');
    });

    it('modifica rifiutata con ricevuta emessa, in anno chiuso o su un rinnovo non più recente', async () => {
      const admin = await creaAdmin();

      // Ricevuta emessa.
      const senza = await creaSocio(admin, 'senza');
      const emesso = await rinnova(admin, senza.id, { importo: 25 });
      atteso(await api(admin, 'POST', '/api/documenti', {
        socio_id: senza.id, causale: 'prova_test', voci: [{ tipo: 'tesseramento', id: emesso.id }],
      }), 201, 'emissione');
      let r = await modifica(admin, emesso.id, { importo: 30 });
      assert.equal(r.status, 409, JSON.stringify(r.body));
      assert.match(r.body.error, /ricevuta/);
      assert.equal((await api(admin, 'DELETE', `/api/tesseramenti/rinnovi/${emesso.id}`)).status, 409);
      assert.equal((await storico(admin, senza.id))[0].modificabile, false);

      // Non più recente.
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const primo = await rinnova(admin, socio.id, { importo: 10, scadenza: giorniFa(-100) });
      const secondo = await rinnova(admin, socio.id, { importo: 10, scadenza: giorniFa(-500) });
      r = await modifica(admin, primo.id, { importo: 30 });
      assert.equal(r.status, 409, JSON.stringify(r.body));
      assert.match(r.body.error, /più recente/);
      assert.equal((await api(admin, 'DELETE', `/api/tesseramenti/rinnovi/${primo.id}`)).status, 409);
      const righe = await storico(admin, socio.id);
      assert.deepEqual(righe.map(x => [x.id, x.modificabile]), [[secondo.id, true], [primo.id, false]]);

      // Anno chiuso: il rinnovo dal voucher non blocca la chiusura (R6).
      const vecchio = await creaSocio(admin, 'vecchio', { ricarica: 100 });
      const nelChiuso = await rinnova(admin, vecchio.id, { importo: 25, data: `${precedente}-06-15`, scadenza: '2099-06-15' });
      atteso(await api(admin, 'POST', `/api/anni/${precedente}/chiusura`), 201, 'chiusura');
      r = await modifica(admin, nelChiuso.id, { importo: 30 });
      assert.equal(r.status, 409, JSON.stringify(r.body));
      assert.match(r.body.error, new RegExp(`${precedente} è chiuso`));
      assert.equal((await api(admin, 'DELETE', `/api/tesseramenti/rinnovi/${nelChiuso.id}`)).status, 409);
      assert.equal((await storico(admin, vecchio.id))[0].modificabile, false);
      // Neanche spostandolo nell'anno chiuso.
      r = await modifica(admin, secondo.id, { data_rinnovo: `${precedente}-12-01` });
      assert.equal(r.status, 409, JSON.stringify(r.body));
      assert.equal(await saldo(admin, vecchio.id), 75, 'saldo invariato');
    });

    it('modifica con scadenza prima della precedente → 400', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      await rinnova(admin, socio.id, { importo: 10, scadenza: giorniFa(-100) });
      const secondo = await rinnova(admin, socio.id, { importo: 10, scadenza: giorniFa(-500) });

      let r = await modifica(admin, secondo.id, { scadenza: giorniFa(-50) });
      assert.equal(r.status, 400, JSON.stringify(r.body));
      assert.match(r.body.error, /precedente/);
      r = await modifica(admin, secondo.id, { data_rinnovo: giorniFa(-600) });
      assert.equal(r.status, 400, 'scadenza prima del rinnovo');
      r = await modifica(admin, secondo.id, { importo: -1 });
      assert.equal(r.status, 400, 'quota negativa');
      r = await modifica(admin, secondo.id, { scadenza: 'domani' });
      assert.equal(r.status, 400, 'data non valida');
      // La scadenza dello stesso rinnovo non conta come "precedente".
      atteso(await modifica(admin, secondo.id, { scadenza: giorniFa(-400) }), 200, 'scadenza accorciata ma dopo la precedente');
    });

    it('eliminazione dell\'ultimo rinnovo toglie anche il movimento', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const t = await rinnova(admin, socio.id, { importo: 25 });
      assert.equal(await saldo(admin, socio.id), 75);

      const r = await api(admin, 'DELETE', `/api/tesseramenti/rinnovi/${t.id}`);
      assert.equal(r.status, 204, JSON.stringify(r.body));
      assert.equal(await saldo(admin, socio.id), 100);
      assert.equal((await movimenti(admin, socio.voucherId!)).filter(m => m.tesseramento_id).length, 0);
      assert.equal((await storico(admin, socio.id)).length, 0);
      assert.equal((await api(admin, 'DELETE', `/api/tesseramenti/rinnovi/${t.id}`)).status, 404, 'già eliminato');

      // Senza voucher: sparisce dalle voci.
      const senza = await creaSocio(admin, 'senza');
      const v = await rinnova(admin, senza.id, { importo: 25 });
      assert.equal((await api(admin, 'DELETE', `/api/tesseramenti/rinnovi/${v.id}`)).status, 204);
      assert.equal((await vociTesseramento(admin, senza.id)).length, 0);
    });

    it('movimento del tesseramento non modificabile da /api/voucher', async () => {
      const admin = await creaAdmin();
      const socio = await creaSocio(admin, 'socio1', { ricarica: 100 });
      const t = await rinnova(admin, socio.id, { importo: 25 });
      const base = `/api/voucher/${socio.voucherId}/movimenti`;
      for (const metodo of ['PATCH', 'PUT', 'DELETE']) {
        const r = await api(admin, metodo, base, { importo: -1 });
        assert.equal(r.status, 404, `${metodo} sui movimenti`);
      }
      // Un tesseramento_id mandato dal client non collega niente.
      const r = await api(admin, 'POST', base, { tipo: 'ricarica', importo: 10, tesseramento_id: t.id });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.tesseramento_id, null);
      assert.equal(await saldo(admin, socio.id), 85);
    });

    it('socio che modifica → 403', async () => {
      const admin = await creaAdmin();
      const account = await creaAccount(admin, 'socio1');
      const socio = await creaSocio(admin, 'socio1', { account, ricarica: 100 });
      const t = await rinnova(admin, socio.id, { importo: 25 });
      assert.equal((await modifica(account, t.id, { importo: 0 })).status, 403);
      assert.equal((await api(account, 'DELETE', `/api/tesseramenti/rinnovi/${t.id}`)).status, 403);
      // Il socio legge il proprio storico con dal_voucher.
      const [riga] = await storico(account, socio.id);
      assert.equal(riga.dal_voucher, true);
      assert.equal(await saldo(admin, socio.id), 75);
    });
  });
});
