/**
 * Archivio zip delle ricevute (spec 021, parte 2): `POST /api/documenti/archivio`.
 *
 * Lo zip contiene i PDF conservati, identici al download singolo, più
 * `elenco.csv`. Le ricevute si emettono dalle API, sempre con la data di oggi:
 * per i casi su mesi e anni diversi la data si sposta poi nel database, che è
 * l'unico modo di avere ricevute "di marzo" senza aspettare marzo.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { api, atteso, scaricaBinario, servizi, type Sessione } from './helpers.ts';
import { db, usaAmbiente } from './ambiente.ts';
import { creaAccount, creaAdmin, creaIstruttore, creaSocio } from './fabbrica.ts';

usaAmbiente();

interface Emessa { id: string; anno: number; numero: number; nome_file: string }

/** La richiesta dello zip, con stato, intestazioni e byte (o il JSON d'errore). */
async function archivio(s: Sessione, corpo: unknown) {
  const res = await fetch(`${servizi.api}/api/documenti/archivio`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${s.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const byte = Buffer.from(await res.arrayBuffer());
  let errore: string | undefined;
  if (!res.ok) {
    try { errore = JSON.parse(byte.toString('utf8')).error; } catch { errore = byte.toString('utf8'); }
  }
  return {
    status: res.status,
    tipo: res.headers.get('content-type') ?? '',
    disposizione: res.headers.get('content-disposition') ?? '',
    byte,
    errore,
  };
}

/** I file dello zip, nell'ordine in cui ci sono. */
function fileDelloZip(byte: Buffer): { nomi: string[]; file: Record<string, Uint8Array> } {
  const file = unzipSync(new Uint8Array(byte));
  return { nomi: Object.keys(file), file };
}

describe('Documenti: archivio zip', () => {
  let admin: Sessione;
  beforeEach(async () => { admin = await creaAdmin(); });

  /** Una ricevuta libera di oggi. */
  const libera = async (intestatario = 'Ospite Esterno_test', causale = 'iscrizione_test', importo = 15): Promise<Emessa> =>
    atteso(await api(admin, 'POST', '/api/documenti', {
      intestatario,
      causale,
      righe: [{ descrizione: 'Iscrizione gara', importo }],
    }), 201, 'emissione libera');

  /** La ricevuta dell'acquisto del voucher di un socio nuovo. */
  const diSocio = async (nome: string): Promise<{ socioId: string; emessa: Emessa }> => {
    const socio = await creaSocio(admin, nome, { ricarica: 50 });
    const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${socio.id}&limit=50`), 200, 'voci');
    const emessa = atteso(await api(admin, 'POST', '/api/documenti', {
      socio_id: socio.id,
      causale: 'voucher_test',
      voci: voci.data.map((v: any) => ({ tipo: v.tipo, id: v.id })),
    }), 201, `ricevuta di ${nome}`);
    return { socioId: socio.id, emessa };
  };

  /** Sposta una ricevuta a una data (e al suo anno di numerazione). */
  const spostaA = (id: string, data: string) =>
    db.app.query('UPDATE documento SET data_documento = $2, anno = $3 WHERE id = $1', [id, data, Number(data.slice(0, 4))]);

  it('lo zip delle ricevute indicate contiene un PDF per ciascuna, identico al download singolo', async () => {
    const a = await libera();
    const b = await libera();
    await libera(); // non chiesta: non deve esserci
    const r = await archivio(admin, { ids: [a.id, b.id] });
    assert.equal(r.status, 200, r.errore);
    const { nomi, file } = fileDelloZip(r.byte);
    assert.deepEqual(nomi.filter(n => n.endsWith('.pdf')), [a.nome_file, b.nome_file]);
    for (const emessa of [a, b]) {
      const singolo = await scaricaBinario(admin, `/api/documenti/${emessa.id}`);
      assert.ok(Buffer.from(file[emessa.nome_file]).equals(singolo.byte), `${emessa.nome_file} identico al download`);
    }
  });

  it('con anno contiene tutte le ricevute dell\'anno, anche le libere, e nessuna di altri anni', async () => {
    const { emessa: delSocio } = await diSocio('socio1');
    const lib = await libera();
    const vecchia = await libera();
    await spostaA(vecchia.id, '2024-05-10');
    const anno = delSocio.anno;
    const r = await archivio(admin, { anno });
    assert.equal(r.status, 200, r.errore);
    const pdf = fileDelloZip(r.byte).nomi.filter(n => n.endsWith('.pdf'));
    assert.deepEqual(pdf.sort(), [delSocio.nome_file, lib.nome_file].sort());
  });

  it('con anno e mese contiene solo le ricevute di quel mese', async () => {
    const marzo = await libera();
    const aprile = await libera();
    await spostaA(marzo.id, '2025-03-15');
    await spostaA(aprile.id, '2025-04-02');
    const r = await archivio(admin, { anno: 2025, mese: 3 });
    assert.equal(r.status, 200, r.errore);
    assert.deepEqual(fileDelloZip(r.byte).nomi.filter(n => n.endsWith('.pdf')), [marzo.nome_file]);
  });

  it('con socio_id contiene solo le ricevute del periodo di quel socio, senza le libere', async () => {
    const uno = await diSocio('socio1');
    await diSocio('socio2');
    await libera();
    const r = await archivio(admin, { anno: uno.emessa.anno, socio_id: uno.socioId });
    assert.equal(r.status, 200, r.errore);
    assert.deepEqual(fileDelloZip(r.byte).nomi.filter(n => n.endsWith('.pdf')), [uno.emessa.nome_file]);
    const sconosciuto = await archivio(admin, { anno: uno.emessa.anno, socio_id: '00000000-0000-0000-0000-000000000000' });
    assert.equal(sconosciuto.status, 404, sconosciuto.errore);
  });

  it('i nomi dei file sono quelli del download singolo, in ordine di numero', async () => {
    const emesse = [await libera(), await libera(), await libera()];
    const r = await archivio(admin, { ids: [emesse[2].id, emesse[0].id, emesse[1].id] });
    const pdf = fileDelloZip(r.byte).nomi.filter(n => n.endsWith('.pdf'));
    assert.deepEqual(pdf, emesse.map(e => e.nome_file));
    assert.deepEqual(pdf, emesse.map(e => `ricevuta_${e.anno}_${e.numero}.pdf`));
  });

  it('nome dello zip per anno, per mese, per socio e per selezione', async () => {
    const e = await libera();
    const r = await archivio(admin, { anno: e.anno });
    assert.equal(r.tipo, 'application/zip');
    assert.equal(r.disposizione, `attachment; filename="ricevute_${e.anno}.zip"`);

    await spostaA(e.id, '2025-03-15');
    assert.equal((await archivio(admin, { anno: 2025, mese: 3 })).disposizione, 'attachment; filename="ricevute_2025_03.zip"');

    const socio = await creaSocio(admin, 'x', { nome: 'Niccolò', cognome: 'De Santis', ricarica: 20 });
    const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${socio.id}&limit=50`), 200, 'voci');
    const suaRicevuta: Emessa = atteso(await api(admin, 'POST', '/api/documenti', {
      socio_id: socio.id, causale: 'c_test', voci: voci.data.map((v: any) => ({ tipo: v.tipo, id: v.id })),
    }), 201, 'ricevuta');
    const perSocio = await archivio(admin, { anno: suaRicevuta.anno, socio_id: socio.id });
    // La fabbrica aggiunge _test a nome e cognome.
    assert.equal(perSocio.disposizione, `attachment; filename="ricevute_${suaRicevuta.anno}_de-santis-test_niccolo-test.zip"`);

    const sel = await archivio(admin, { ids: [suaRicevuta.id] });
    assert.match(sel.disposizione, /^attachment; filename="ricevute_selezionate_\d{4}-\d{2}-\d{2}\.zip"$/);
  });

  it('lo zip contiene elenco.csv con una riga per ricevuta e i dati del database', async () => {
    const a = await libera('Mario Rossi_test', 'quota gara_test', 15);
    const b = await libera('ASD Altro Club_test', 'trasferta_test', 120.5);
    const r = await archivio(admin, { ids: [a.id, b.id] });
    const { nomi, file } = fileDelloZip(r.byte);
    assert.equal(nomi[0], 'elenco.csv', 'l\'elenco viene per primo');
    const righe = strFromU8(file['elenco.csv']).replace(/^﻿/, '').trimEnd().split('\r\n');
    const oggi = (await db.app.query(`SELECT to_char(data_documento, 'DD/MM/YYYY') AS d FROM documento WHERE id = $1`, [a.id])).rows[0].d;
    assert.deepEqual(righe, [
      'Numero;Data;Intestatario;Causale;Importo;File',
      `${a.numero}/${a.anno};${oggi};Mario Rossi_test;quota gara_test;15,00;${a.nome_file}`,
      `${b.numero}/${b.anno};${oggi};ASD Altro Club_test;trasferta_test;120,50;${b.nome_file}`,
    ]);
  });

  it('elenco.csv: BOM, punto e virgola, virgola decimale, virgolette e formule neutralizzate', async () => {
    const e = await libera('=HYPERLINK("x")', 'riga uno; "due"\nriga tre', 7.5);
    const r = await archivio(admin, { ids: [e.id] });
    const csv = fileDelloZip(r.byte).file['elenco.csv'];
    assert.deepEqual([...csv.slice(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 con BOM');
    const testo = strFromU8(csv.slice(3));
    assert.ok(testo.includes(`;"'=HYPERLINK(""x"")";`), `formula neutralizzata e quotata: ${testo}`);
    assert.ok(testo.includes(';"riga uno; ""due""\nriga tre";7,50;'), `causale quotata: ${testo}`);
  });

  it('socio e istruttore ricevono 403, anche indicando una propria ricevuta', async () => {
    const account = await creaAccount(admin, 'socio1');
    const socio = await creaSocio(admin, 'socio1', { account, ricarica: 30 });
    const voci = atteso(await api(admin, 'GET', `/api/documenti/voci?socio_id=${socio.id}&limit=50`), 200, 'voci');
    const sua: Emessa = atteso(await api(admin, 'POST', '/api/documenti', {
      socio_id: socio.id, causale: 'c_test', voci: voci.data.map((v: any) => ({ tipo: v.tipo, id: v.id })),
    }), 201, 'ricevuta');
    const istruttore = await creaIstruttore(admin, 'istruttore2');
    assert.equal((await archivio(account, { ids: [sua.id] })).status, 403);
    assert.equal((await archivio(account, { anno: sua.anno })).status, 403);
    assert.equal((await archivio(istruttore, { anno: sua.anno })).status, 403);
  });

  it('rifiuta i corpi non validi con 400', async () => {
    const e = await libera();
    const corpi: unknown[] = [
      {},
      { ids: [e.id], anno: e.anno },
      { ids: [] },
      { ids: 'x' },
      { ids: Array.from({ length: 1001 }, () => e.id) },
      { mese: 3 },
      { anno: e.anno, mese: 0 },
      { anno: e.anno, mese: 13 },
      { anno: e.anno, mese: 2.5 },
      { anno: '2026' },
      { anno: 1999 },
      { socio_id: '00000000-0000-0000-0000-000000000000' },
      { ids: [e.id], socio_id: '00000000-0000-0000-0000-000000000000' },
    ];
    for (const corpo of corpi) {
      const r = await archivio(admin, corpo);
      assert.equal(r.status, 400, `${JSON.stringify(corpo).slice(0, 80)}: ${r.status} ${r.errore}`);
    }
    // Con un metodo diverso da POST la rotta non c'è.
    assert.equal((await api(admin, 'GET', '/api/documenti/archivio')).status, 404);
  });

  it('un id inesistente dà 404, un id ripetuto compare una volta', async () => {
    const e = await libera();
    const inesistente = await archivio(admin, { ids: [e.id, '00000000-0000-0000-0000-000000000000'] });
    assert.equal(inesistente.status, 404, inesistente.errore);
    assert.equal((await archivio(admin, { ids: [e.id, 'non-un-uuid'] })).status, 404);
    const ripetuto = await archivio(admin, { ids: [e.id, e.id] });
    assert.equal(ripetuto.status, 200, ripetuto.errore);
    assert.deepEqual(fileDelloZip(ripetuto.byte).nomi, ['elenco.csv', e.nome_file]);
  });

  it('un periodo senza ricevute dà 404 con il messaggio', async () => {
    await libera();
    const r = await archivio(admin, { anno: 2025, mese: 3 });
    assert.equal(r.status, 404);
    assert.equal(r.errore, 'Nessuna ricevuta emessa in marzo 2025');
    assert.equal((await archivio(admin, { anno: 2024 })).errore, 'Nessuna ricevuta emessa in 2024');
  });

  it('molte ricevute in un archivio solo: tutte, nell\'ordine giusto', async () => {
    // Più di un gruppo di lettura (20): il passaggio fra un gruppo e l'altro
    // non deve perdere né ripetere file.
    const emesse: Emessa[] = [];
    for (let i = 0; i < 45; i++) emesse.push(await libera(`Ospite ${i}_test`));
    const r = await archivio(admin, { anno: emesse[0].anno });
    assert.equal(r.status, 200, r.errore);
    const { nomi } = fileDelloZip(r.byte);
    assert.deepEqual(nomi, ['elenco.csv', ...emesse.map(e => e.nome_file)]);
  });
});
