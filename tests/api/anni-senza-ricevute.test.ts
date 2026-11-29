/**
 * Chiusura di un anno a modulo ricevute spento (spec 015, R10): le voci non si
 * registrano, quindi non compaiono nella verifica e non bloccano la chiusura.
 * File a parte perché il modulo si sceglie all'avvio del backend.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, atteso } from './helpers.ts';
import { usaAmbiente } from './ambiente.ts';
import { creaAdmin, creaAttivita, creaSocio } from './fabbrica.ts';

usaAmbiente({ ENABLE_MODULE_RICEVUTE: 'false' });

const precedente = new Date().getFullYear() - 1;

describe('Chiusura di un anno senza il modulo ricevute', () => {
  it('a modulo ricevute spento la verifica non guarda le voci', async () => {
    const admin = await creaAdmin();
    const educazione = await creaAttivita(admin, 'educazione', 30);
    const scoperto = (await creaSocio(admin, 'scoperto')).id;
    atteso(await api(admin, 'POST', '/api/incontri', {
      socio_id: scoperto, data_incontro: `${precedente}-05-05`, attivita_id: educazione, costo: 30,
    }), 201, 'incontro');

    const v = atteso(await api(admin, 'GET', `/api/anni/${precedente}/verifica-chiusura`), 200, 'verifica');
    assert.equal(v.chiudibile, true);
    assert.equal(v.voci_da_registrare, undefined, 'senza modulo nessun elenco di voci');
    atteso(await api(admin, 'POST', `/api/anni/${precedente}/chiusura`), 201, 'chiusura');
  });
});
