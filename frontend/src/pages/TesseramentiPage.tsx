/**
 * Tesseramenti, in due viste sotto lo stesso nome:
 *
 *   admin   la scadenza di ogni socio, il rinnovo e lo storico dei rinnovi
 *   socio   la PROPRIA scadenza e i propri rinnovi, in sola lettura
 *
 * Una pagina sola e non due, come già fa ElencoIncontri con `ambito`: sono la
 * stessa cosa vista da due lati, e due voci di menù direbbero il contrario.
 * Il backend applica comunque il confine — `GET /api/tesseramenti/{socioId}`
 * confronta il parametro con la scheda socio di chi chiama.
 *
 * La quota di un rinnovo si paga come un incontro (spec 025): se il socio ha
 * un voucher si scala da lì, anche sotto zero dopo una conferma; altrimenti
 * compare fra le voci della pagina Ricevute. Quella proposta si configura
 * nella pagina Impostazioni. L'ultimo rinnovo si modifica o si elimina finché
 * il backend lo dice `modificabile`.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import {
  createApiClient, DIMENSIONE_PAGINA,
  type RigaTesseramento, type StatoTesseramento, type Tesseramento,
} from '../api/client';
import { useElencoPaginato, type Pagina } from '../hooks/useElencoPaginato';
import { useOrdinamento } from '../hooks/useOrdinamento';
import { useValoreDifferito } from '../hooks/useValoreDifferito';
import TableScroll from '../components/TableScroll';
import Avviso from '../components/Avviso';
import CaricaAltri from '../components/CaricaAltri';
import Etichetta from '../components/Etichetta';
import IntestazioneOrdinabile from '../components/IntestazioneOrdinabile';
import ApriRicevuta from '../components/ApriRicevuta';
import BottoneIcona from '../components/BottoneIcona';
import { Check, History, IdCard, Pencil, Plus, SquarePen, Trash2, X } from 'lucide-react';
import { euro, dataIso, dataItaliana, oggiIso, importoInCampo, leggiImporto } from '../utils/formato';
import Campo from '../components/Campo';
import { useControlloForm, inviatoDaBottoneDiInvio } from '../hooks/useControlloForm';
import Modal from '../components/Modal';
import Conferma from '../components/Conferma';
import { useConferma } from '../hooks/useConferma';
import { config } from '../config';
import { ui } from '../styles/ui';
import { messaggioErrore } from '../utils/errori';
import { STATI_TESSERAMENTO as STATI, LUNGHEZZA_NUMERO_TESSERA } from '../utils/tesseramento';
import { useAnni } from '../hooks/useAnni';

/** Stessa data dell'anno dopo; il 29 febbraio diventa 28 se l'anno non è bisestile. */
function aggiungiAnno(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const data = new Date(Date.UTC(y + 1, m - 1, d));
  if (data.getUTCMonth() !== m - 1) data.setUTCDate(0);
  return data.toISOString().slice(0, 10);
}

type Stato = StatoTesseramento;

interface Riga {
  socio_id: string;
  socioNome: string;
  ultimo_rinnovo: string;
  scadenza: string;
  numero_tessera: string | null;
  rinnovi: number;
  stato: Stato;
}

function rigaDa(t: RigaTesseramento): Riga {
  return {
    socio_id: t.socio_id,
    socioNome: `${t.cognome} ${t.nome}`,
    ultimo_rinnovo: dataIso(t.ultimo_rinnovo),
    scadenza: dataIso(t.scadenza),
    numero_tessera: t.numero_tessera,
    rinnovi: Number(t.rinnovi),
    stato: t.stato,
  };
}

export default function TesseramentiPage() {
  const { user } = useAuth();
  // Il ruolo decide la vista, non la rotta: un socio che arriva qui da un
  // segnalibro trova la propria, non una pagina vuota o un errore.
  return user?.isAdmin ? <TesseramentiAdmin /> : <MioTesseramento />;
}

/**
 * La vista del socio: la propria scadenza e i propri rinnovi.
 *
 * Nessun filtro, nessuna ricerca, nessun rinnovo: è un estratto conto, non uno
 * strumento di gestione. L'elenco non è paginato perché i rinnovi sono uno
 * all'anno.
 */
function MioTesseramento() {
  const { token } = useAuth();
  const api = createApiClient(token);

  const [rinnovi, setRinnovi] = useState<Tesseramento[] | null>(null);
  const [senzaScheda, setSenzaScheda] = useState(false);
  const [errore, setErrore] = useState('');

  useEffect(() => {
    api.getStatoSocio()
      .then(socio => {
        // Un account non ancora collegato a una scheda socio non ha
        // tesseramenti: lo dice, invece di mostrare un elenco vuoto che
        // sembrerebbe "non ti sei mai tesserato".
        if (!socio) { setSenzaScheda(true); setRinnovi([]); return; }
        return api.getStoricoTesseramenti(socio.id).then(setRinnovi);
      })
      .catch(e => { setErrore(messaggioErrore(e)); setRinnovi([]); });
  }, []);

  // I rinnovi arrivano dalla scadenza più lontana: la prima riga è quella che
  // vale oggi.
  const corrente = rinnovi?.[0];

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Il mio tesseramento</h1>
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}

      {rinnovi === null ? (
        <div style={styles.loading}>Caricamento...</div>
      ) : senzaScheda ? (
        <p style={styles.empty}>
          Il tuo account non è ancora collegato a una scheda socio: chiedi a un amministratore di
          collegarlo.
        </p>
      ) : (
        <>
          <p style={styles.hint}>
            {corrente
              ? <>Il tuo tesseramento scade il <strong>{dataIso(corrente.scadenza)}</strong>.</>
              : 'Non risulta nessun tesseramento a tuo nome.'}
          </p>

          {rinnovi.length > 0 && (
            <TableScroll>
              <table style={styles.table}>
                <thead>
                  <tr>
                    {['Rinnovo', 'Scadenza', 'Tessera', 'Quota'].map(h => <th key={h} style={styles.th}>{h}</th>)}
                    {config.moduli.ricevute && <th style={styles.th}>Ricevuta</th>}
                  </tr>
                </thead>
                <tbody>
                  {rinnovi.map(t => (
                    <tr key={t.id} style={styles.tr}>
                      <td style={styles.td}>{dataIso(t.data_rinnovo)}</td>
                      <td style={styles.td}>{dataIso(t.scadenza)}</td>
                      <td style={styles.td}>{t.numero_tessera ?? '—'}</td>
                      <td style={styles.td}>{euro(t.importo)}</td>
                      {config.moduli.ricevute && (
                        <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
                          <CellaRicevuta api={api} t={t} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </>
      )}
    </div>
  );
}

function TesseramentiAdmin() {
  const { token } = useAuth();
  const api = createApiClient(token);
  const oggi = oggiIso();
  // Rinnovi di un anno chiuso: numero di tessera fisso, e nessuna data di
  // rinnovo in un anno chiuso (spec 015, R17).
  const { inAnnoChiuso, primaDataAperta } = useAnni();

  const [quota, setQuota]           = useState(0);
  const [error, setError]           = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [filtro, setFiltro]         = useState('');
  const [filtroStato, setFiltroStato] = useState<Stato | ''>('');

  // Rinnovo in corso, nuovo o in modifica (modificaId): la riga e i valori del
  // form. scadenzaPrecedente è quella che la nuova deve superare: per un
  // rinnovo nuovo la scadenza attuale, per una modifica quella del rinnovo
  // prima. voucher è dove andrà la quota (undefined mentre si carica), che la
  // modale dice prima di salvare (spec 025, R14).
  const [rinnovo, setRinnovo] = useState<{
    riga: Riga; data_rinnovo: string; scadenza: string; importo: string; numero_tessera: string;
    scadenzaPrecedente: string;
    modifica?: { id: string; dal_voucher: boolean; importo: number };
  } | null>(null);
  const [voucherRinnovo, setVoucherRinnovo] = useState<{ saldo: number } | null | undefined>(undefined);
  // Conferma del voucher in negativo e dell'eliminazione (spec 025, R15, R12).
  const conferma = useConferma();
  const [erroreRinnovo, setErroreRinnovo] = useState('');
  const [saving, setSaving] = useState(false);

  // Storico aperto: la riga e i rinnovi (null mentre si caricano).
  const [storico, setStorico] = useState<{ riga: Riga; rinnovi: Tesseramento[] | null } | null>(null);
  // Correzione del numero nello Storico: il tesseramento e il valore digitato.
  const [correzione, setCorrezione] = useState<{ id: string; numero: string } | null>(null);
  const [erroreCorrezione, setErroreCorrezione] = useState('');

  useEffect(() => {
    api.getImpostazioni()
      .then(imp => setQuota(Number(imp.quota_tesseramento)))
      .catch(e => setError(messaggioErrore(e)));
  }, []);

  // Elenco a pagine: ricerca, filtro per stato e ordinamento li applica il
  // backend. Insieme alla pagina arrivano i conteggi per stato su tutti i soci.
  const filtroCercato = useValoreDifferito(filtro);
  const { sortKey, sortDir, toggleSort, direzione } = useOrdinamento('socioNome');
  const elenco = useElencoPaginato<RigaTesseramento, Pagina<RigaTesseramento> & { conteggi: Record<Stato, number> }>(
    offset => api.getTesseramentiPagina({
      q: filtroCercato || undefined, stato: filtroStato || undefined,
      sort: sortKey, dir: sortDir, limit: DIMENSIONE_PAGINA, offset,
    }),
    [filtroCercato, filtroStato, sortKey, sortDir],
    setError,
  );
  const righe = elenco.righe.map(rigaDa);
  const conteggi = elenco.risposta?.conteggi ?? { attivo: 0, in_scadenza: 0, scaduto: 0, mai: 0 };
  const sociTotali = Object.values(conteggi).reduce((a, b) => a + b, 0);

  /**
   * Il nuovo tesseramento parte dalla scadenza attuale se è ancora futura
   * (rinnovo anticipato: nessun giorno perso), altrimenti da oggi.
   */
  const apriRinnovo = (riga: Riga) => {
    const base = riga.scadenza && riga.scadenza > oggi ? riga.scadenza : oggi;
    setErroreRinnovo('');
    controlloRinnovo.azzera();
    // Il numero parte vuoto e non dal tesseramento precedente: a ogni rinnovo
    // il socio riceve una tessera nuova, con un numero nuovo.
    setRinnovo({
      riga, data_rinnovo: oggi, scadenza: aggiungiAnno(base), importo: importoInCampo(quota),
      numero_tessera: '', scadenzaPrecedente: riga.scadenza,
    });
    caricaVoucher(riga.socio_id);
  };

  /** Il saldo del voucher del socio, o null se non ne ha uno. */
  const caricaVoucher = (socioId: string) => {
    setVoucherRinnovo(undefined);
    api.getVouchers(socioId)
      .then(v => setVoucherRinnovo(v[0] ? { saldo: Number(v[0].saldo_residuo) } : null))
      .catch(e => setErroreRinnovo(messaggioErrore(e)));
  };

  /**
   * Modifica dell'ultimo rinnovo, dallo Storico (spec 025, R8): la modale del
   * rinnovo con i valori della riga. La scadenza da superare è quella del
   * rinnovo precedente, il secondo dello storico.
   */
  const apriModifica = (riga: Riga, t: Tesseramento, precedente: Tesseramento | undefined) => {
    setErroreRinnovo('');
    controlloRinnovo.azzera();
    setRinnovo({
      riga, data_rinnovo: dataIso(t.data_rinnovo), scadenza: dataIso(t.scadenza),
      importo: importoInCampo(Number(t.importo)), numero_tessera: t.numero_tessera ?? '',
      scadenzaPrecedente: precedente ? dataIso(precedente.scadenza) : '',
      modifica: { id: t.id, dal_voucher: t.dal_voucher, importo: Number(t.importo) },
    });
    if (t.dal_voucher) caricaVoucher(riga.socio_id);
    else setVoucherRinnovo(null);
  };

  /**
   * Il saldo prima e dopo questo rinnovo, se la quota passa dal voucher; null
   * se va in Ricevute. In modifica il saldo attuale comprende già la quota
   * vecchia, che torna indietro.
   */
  const saldoRinnovo = (() => {
    if (!rinnovo || !voucherRinnovo) return null;
    if (rinnovo.modifica && !rinnovo.modifica.dal_voucher) return null;
    const nuova = leggiImporto(rinnovo.importo) ?? 0;
    const vecchia = rinnovo.modifica?.importo ?? 0;
    return { prima: voucherRinnovo.saldo, dopo: voucherRinnovo.saldo + vecchia - nuova, quota: nuova };
  })();

  const confermaRinnovo = async () => {
    if (!rinnovo) return;
    setErroreRinnovo('');
    setSaving(true);
    try {
      const valori = {
        data_rinnovo: rinnovo.data_rinnovo,
        scadenza: rinnovo.scadenza,
        importo: leggiImporto(rinnovo.importo) ?? 0,
        numero_tessera: rinnovo.numero_tessera.trim(),
      };
      if (rinnovo.modifica) {
        await api.modificaTesseramento(rinnovo.modifica.id, valori);
        setSuccessMsg(`Rinnovo di ${rinnovo.riga.socioNome} modificato`);
        // Lo storico aperto sotto la modale si rilegge: date, quota e
        // modificabile vengono dal backend.
        void apriStorico(rinnovo.riga);
      } else {
        await api.rinnovaTesseramento({ socio_id: rinnovo.riga.socio_id, ...valori });
        setSuccessMsg(rinnovo.riga.stato === 'mai'
          ? `${rinnovo.riga.socioNome} tesserato fino al ${rinnovo.scadenza}`
          : `Tesseramento di ${rinnovo.riga.socioNome} rinnovato fino al ${rinnovo.scadenza}`);
      }
      setRinnovo(null);
      elenco.ricarica();
    } catch (e) {
      // Dentro la modale: è lì che si sta guardando, e i valori restano da correggere.
      setErroreRinnovo(messaggioErrore(e));
    } finally {
      setSaving(false);
    }
  };

  const apriStorico = async (riga: Riga) => {
    setCorrezione(null);
    setErroreCorrezione('');
    setStorico({ riga, rinnovi: null });
    try {
      const rinnovi = await api.getStoricoTesseramenti(riga.socio_id);
      setStorico(s => (s?.riga.socio_id === riga.socio_id ? { riga, rinnovi } : s));
    } catch (e) {
      setStorico(null);
      setError(messaggioErrore(e));
    }
  };

  const chiediEliminazione = (riga: Riga, t: Tesseramento) => conferma.chiedi({
    titolo: 'Elimina rinnovo',
    testo: [
      <>Eliminare il rinnovo di <strong>{riga.socioNome}</strong> del {dataIso(t.data_rinnovo)}? Non si può annullare.</>,
      t.dal_voucher && Number(t.importo) > 0
        ? <>La quota di {euro(t.importo)} torna sul voucher del socio.</>
        : config.moduli.ricevute ? 'La quota esce dalle voci da registrare in Ricevute.' : 'La quota non risulterà più incassata.',
    ],
    etichetta: 'Elimina',
    esegui: async () => {
      try {
        await api.eliminaTesseramento(t.id);
        setSuccessMsg(`Rinnovo di ${riga.socioNome} eliminato`);
        elenco.ricarica();
        const rinnovi = await api.getStoricoTesseramenti(riga.socio_id);
        if (rinnovi.length === 0) setStorico(null);
        else setStorico(s => (s?.riga.socio_id === riga.socio_id ? { riga, rinnovi } : s));
      } catch (e) {
        setErroreCorrezione(messaggioErrore(e));
      }
    },
  });

  const confermaCorrezione = async () => {
    if (!correzione || !storico) return;
    setErroreCorrezione('');
    setSaving(true);
    try {
      const aggiornato = await api.correggiNumeroTessera(correzione.id, correzione.numero.trim());
      setStorico({
        ...storico,
        rinnovi: (storico.rinnovi ?? []).map(t => (t.id === aggiornato.id ? { ...t, numero_tessera: aggiornato.numero_tessera } : t)),
      });
      setCorrezione(null);
      elenco.ricarica();
    } catch (e) {
      // Dentro la modale, come per il rinnovo: il valore resta da correggere.
      setErroreCorrezione(messaggioErrore(e));
    } finally {
      setSaving(false);
    }
  };

  // Controllo dei campi all'invio (spec 022, R26–R27): il bottone di
  // conferma non si spegne più per un campo mancante (R29).
  const minScadenza = rinnovo
    ? (rinnovo.scadenzaPrecedente && rinnovo.scadenzaPrecedente > rinnovo.data_rinnovo ? rinnovo.scadenzaPrecedente : rinnovo.data_rinnovo)
    : '';
  const controlloRinnovo = useControlloForm({
    numero: rinnovo && rinnovo.numero_tessera.trim() === '' ? 'Scrivi il numero stampato sulla tessera.' : null,
    data: !rinnovo ? null
      : !rinnovo.data_rinnovo ? 'Scegli la data del rinnovo.'
      : primaDataAperta && rinnovo.data_rinnovo < primaDataAperta ? `L'anno di questa data è chiuso: scegli una data dal ${dataItaliana(primaDataAperta)}.`
      : null,
    scadenza: !rinnovo ? null
      : !rinnovo.scadenza ? 'Scegli la nuova scadenza.'
      : minScadenza && rinnovo.scadenza < minScadenza ? `La nuova scadenza non può essere prima del ${dataItaliana(minScadenza)}.`
      : null,
    quota: !rinnovo || leggiImporto(rinnovo.importo) !== null ? null
      : rinnovo.importo.trim() === '' ? 'Scrivi la quota (0 se il socio non paga).'
      : 'Scrivi un importo come 25,00, con al più due decimali.',
  });
  const inviaRinnovo = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || saving || !controlloRinnovo.valido()) return;
    // Voucher che resterebbe o finirebbe sotto zero: stessa conferma degli
    // incontri (spec 010, spec 025 R15). Non blocca.
    if (saldoRinnovo && saldoRinnovo.quota > 0 && saldoRinnovo.dopo < 0) {
      conferma.chiedi({
        titolo: 'Voucher in negativo',
        testo: [
          <>Il socio ha un voucher con saldo residuo di <strong>{euro(saldoRinnovo.prima)}</strong>.</>,
          <>Questa quota ({euro(saldoRinnovo.quota)}) porterà il saldo a <strong>{euro(saldoRinnovo.dopo)}</strong>.</>,
          rinnovo?.modifica ? 'Vuoi salvare comunque la modifica?' : 'Vuoi registrare comunque il rinnovo?',
        ],
        etichetta: 'Registra comunque',
        variante: 'primario',
        esegui: () => confermaRinnovo(),
      });
      return;
    }
    void confermaRinnovo();
  };

  const controlloCorrezione = useControlloForm({
    numero: correzione && correzione.numero.trim() === '' ? 'Scrivi il numero di tessera.' : null,
  });
  const inviaCorrezione = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || saving || !controlloCorrezione.valido()) return;
    void confermaCorrezione();
  };

  if (!elenco.caricato && !error) return <div style={styles.loading}>Caricamento...</div>;

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Tesseramenti</h1>
      <p style={styles.hint}>
        Scadenza del tesseramento di ogni socio. Il rinnovo registra la quota, proposta dal valore
        configurato nella pagina Impostazioni ({euro(quota)}): come un incontro, si scala dal voucher
        se il socio ne ha uno{config.moduli.ricevute ? ', altrimenti compare fra le voci in Ricevute' : ''}.
      </p>
      {error && <Avviso tipo='errore' messaggio={error} onChiudi={() => setError('')} />}
      {successMsg && <Avviso tipo='successo' messaggio={successMsg} onChiudi={() => setSuccessMsg('')} />}

      <search style={styles.filterRow}>
        <input
          type='search'
          style={styles.filterInput}
          aria-label='Cerca soci per cognome o nome'
          autoCorrect='off' autoCapitalize='off' spellCheck={false}
          placeholder='Cerca per cognome o nome...'
          value={filtro}
          onChange={e => setFiltro(e.target.value)}
        />
        <select
          style={styles.select}
          value={filtroStato}
          onChange={e => setFiltroStato(e.target.value as Stato | '')}
          aria-label='Filtra per stato'
        >
          <option value=''>Tutti gli stati ({sociTotali})</option>
          {(Object.keys(STATI) as Stato[]).map(s => (
            <option key={s} value={s}>{STATI[s].etichetta} ({conteggi[s]})</option>
          ))}
        </select>
      </search>

      <TableScroll>
        <table style={{ ...styles.table, opacity: elenco.loading ? 0.55 : 1 }} aria-busy={elenco.loading}>
          <thead>
            <tr>
              {([['socioNome', 'Socio'], ['ultimo_rinnovo', 'Ultimo rinnovo'], ['scadenza', 'Scadenza'], ['stato', 'Stato'], ['rinnovi', 'Rinnovi']] as const).map(([key, label]) => (
                <IntestazioneOrdinabile key={key} etichetta={label} direzione={direzione(key)} onOrdina={() => toggleSort(key)} style={{ whiteSpace: 'nowrap' }} />
              ))}
              <th style={styles.th}>Azioni</th>
            </tr>
          </thead>
          <tbody>
            {righe.map(r => (
              <tr key={r.socio_id} style={styles.tr}>
                <td style={styles.td}>{r.socioNome}</td>
                <td style={styles.td}>{r.ultimo_rinnovo || '—'}</td>
                <td style={styles.td}>{r.scadenza || '—'}</td>
                <td style={styles.td}>
                  <Etichetta testo={STATI[r.stato].etichetta} colore={STATI[r.stato].colore} sfondo={STATI[r.stato].sfondo} />
                </td>
                <td style={styles.td}>{r.rinnovi}</td>
                <td style={styles.td}>
                  {/* Chi non è mai stato tesserato non ha niente da rinnovare: il
                      flusso è lo stesso, ma deve farsi trovare come primo tesseramento. */}
                  {r.stato === 'mai' ? (
                    <BottoneIcona icona={IdCard} etichetta={`Primo tesseramento di ${r.socioNome}`} onClick={() => apriRinnovo(r)} />
                  ) : (
                    // Stessa icona del primo tesseramento: il flusso è lo stesso,
                    // e l'etichetta dice quale dei due è.
                    <BottoneIcona icona={IdCard} etichetta={`Rinnova la tessera di ${r.socioNome}`} onClick={() => apriRinnovo(r)} />
                  )}
                  <BottoneIcona
                    icona={History}
                    etichetta={`Storico tesseramenti di ${r.socioNome}`}
                    title={r.rinnovi === 0 ? 'Nessun rinnovo da mostrare' : undefined}
                    onClick={() => apriStorico(r)}
                    disabled={r.rinnovi === 0}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      {righe.length === 0 && !elenco.loading && (
        <p style={styles.empty}>{filtro || filtroStato ? 'Nessun socio corrisponde ai filtri.' : 'Nessun socio presente.'}</p>
      )}
      <CaricaAltri caricati={righe.length} totale={elenco.totale} inCaricamento={elenco.loadingMore} onCaricaAltri={elenco.caricaAltri} />

      {rinnovo && (
        <Modal
          title={`${rinnovo.modifica ? 'Modifica rinnovo' : rinnovo.riga.stato === 'mai' ? 'Nuovo tesseramento' : 'Rinnova tesseramento'} - ${rinnovo.riga.socioNome}`}
          onClose={() => setRinnovo(null)}
          onSubmit={inviaRinnovo}
          footer={
            <>
              <BottoneIcona icona={X} etichetta='Annulla' onClick={() => setRinnovo(null)} />
              <button type='submit' style={{ ...styles.btn, ...(saving ? styles.btnDisabilitato : {}) }} disabled={saving}>
                {saving ? 'Salvataggio...' : rinnovo.modifica ? 'Salva modifica' : rinnovo.riga.stato === 'mai' ? 'Conferma tesseramento' : 'Conferma rinnovo'}
              </button>
            </>
          }
        >
          <p style={styles.modalInfo}>
            {rinnovo.modifica
              ? (rinnovo.scadenzaPrecedente
                ? <>Scadenza del rinnovo precedente: <strong>{rinnovo.scadenzaPrecedente}</strong></>
                : 'È il primo tesseramento del socio.')
              : rinnovo.riga.scadenza
                ? <>Scadenza attuale: <strong>{rinnovo.riga.scadenza}</strong></>
                : 'Primo tesseramento del socio.'}
          </p>
          {erroreRinnovo && <Avviso tipo='errore' messaggio={erroreRinnovo} onChiudi={() => setErroreRinnovo('')} />}
          <Campo
            controllo={controlloRinnovo} nome='numero' etichetta='Numero di tessera' obbligatorio
            sotto={<p id='numero-tessera-nota' style={styles.hintCampo}>Il numero stampato sulla tessera consegnata al socio.</p>}
          >
            {attributi => (
              <input
                {...attributi}
                aria-describedby={[attributi['aria-describedby'], 'numero-tessera-nota'].filter(Boolean).join(' ')}
                type='text' autoComplete='off' value={rinnovo.numero_tessera}
                style={styles.input} maxLength={LUNGHEZZA_NUMERO_TESSERA}
                onChange={e => setRinnovo({ ...rinnovo, numero_tessera: e.target.value })}
              />
            )}
          </Campo>
          <Campo controllo={controlloRinnovo} nome='data' etichetta='Data del rinnovo' obbligatorio>
            {attributi => (
              <input {...attributi} type='date' style={styles.input} value={rinnovo.data_rinnovo} min={primaDataAperta}
                onChange={e => setRinnovo({ ...rinnovo, data_rinnovo: e.target.value })} />
            )}
          </Campo>
          <Campo controllo={controlloRinnovo} nome='scadenza' etichetta='Nuova scadenza' obbligatorio>
            {attributi => (
              <input {...attributi} type='date' style={styles.input} value={rinnovo.scadenza} min={minScadenza}
                onChange={e => setRinnovo({ ...rinnovo, scadenza: e.target.value })} />
            )}
          </Campo>
          <Campo
            controllo={controlloRinnovo} nome='quota' etichetta='Quota (€)' obbligatorio
            sotto={<p style={styles.hintCampo}>{dovaVaLaQuota()}</p>}
          >
            {attributi => (
              <input {...attributi} type='text' inputMode='decimal' autoComplete='off' style={styles.input} value={rinnovo.importo}
                onChange={e => setRinnovo({ ...rinnovo, importo: e.target.value })} />
            )}
          </Campo>
        </Modal>
      )}

      {storico && (
        <Modal
          title={`Storico tesseramento - ${storico.riga.socioNome}`}
          // Sei colonne con Ricevuta e Azioni (spec 025): nei 360 px di default
          // la tabella scorrerebbe di lato già su un computer.
          width={640}
          onClose={() => setStorico(null)}
          conChiudi
        >
          {erroreCorrezione && <Avviso tipo='errore' messaggio={erroreCorrezione} onChiudi={() => setErroreCorrezione('')} />}
          {storico.rinnovi === null ? (
            <p>Caricamento...</p>
          ) : (
            <TableScroll>
              <table style={styles.table}>
                <thead>
                  <tr>
                    {['Rinnovo', 'Scadenza', 'Tessera', 'Quota'].map(h => <th key={h} style={styles.th}>{h}</th>)}
                    {config.moduli.ricevute && <th style={styles.th}>Ricevuta</th>}
                    <th style={styles.th}>Azioni</th>
                  </tr>
                </thead>
                <tbody>
                  {storico.rinnovi.map((t, i) => {
                    // Si corregge solo il tesseramento in corso: il primo dello
                    // storico, se non è scaduto. Il backend applica la stessa regola.
                    // Né in un anno chiuso: il numero di quell'anno non cambia più.
                    const inCorso = i === 0 && t.stato !== 'scaduto' && !inAnnoChiuso(t.data_rinnovo);
                    return (
                    <tr key={t.id} style={styles.tr}>
                      <td style={styles.td}>{dataIso(t.data_rinnovo)}</td>
                      <td style={styles.td}>{dataIso(t.scadenza)}</td>
                      <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
                        {correzione?.id === t.id ? (
                          <form noValidate onSubmit={inviaCorrezione} aria-label='Numero di tessera'>
                            <input
                              {...controlloCorrezione.attributi('numero', true)}
                              aria-label='Numero di tessera'
                              type='text' autoComplete='off'
                              style={styles.inputTessera}
                              value={correzione.numero}
                              maxLength={LUNGHEZZA_NUMERO_TESSERA}
                              autoFocus
                              onChange={e => setCorrezione({ id: t.id, numero: e.target.value })}
                            />
                            <BottoneIcona icona={Check} etichetta='Salva il numero di tessera' invia disabled={saving} />
                            <BottoneIcona icona={X} etichetta='Annulla la correzione' onClick={() => { setCorrezione(null); setErroreCorrezione(''); controlloCorrezione.azzera(); }} />
                            {controlloCorrezione.errori.numero && (
                              <p id={`${controlloCorrezione.id('numero')}-errore`} style={{ ...styles.erroreCampo, whiteSpace: 'normal' }}>
                                {controlloCorrezione.errori.numero}
                              </p>
                            )}
                          </form>
                        ) : (
                          <>
                            {t.numero_tessera ?? '—'}
                            {inCorso && (
                              <BottoneIcona
                                icona={t.numero_tessera ? Pencil : Plus}
                                etichetta={t.numero_tessera ? 'Correggi il numero di tessera' : 'Aggiungi il numero di tessera'}
                                onClick={() => setCorrezione({ id: t.id, numero: t.numero_tessera ?? '' })}
                                style={{ marginLeft: 8 }}
                              />
                            )}
                          </>
                        )}
                      </td>
                      <td style={styles.td}>{euro(t.importo)}</td>
                      {config.moduli.ricevute && (
                        <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
                          <CellaRicevuta api={api} t={t} />
                        </td>
                      )}
                      <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
                        {/* Solo sull'ultimo rinnovo, in un anno aperto e senza
                            ricevuta: lo decide il backend (spec 025, R18). */}
                        {t.modificabile && (
                          <>
                            <BottoneIcona icona={SquarePen} etichetta='Modifica il rinnovo'
                              onClick={() => apriModifica(storico.riga, t, storico.rinnovi?.[i + 1])} />
                            <BottoneIcona icona={Trash2} etichetta='Elimina il rinnovo' variante='pericolo'
                              onClick={() => chiediEliminazione(storico.riga, t)} />
                          </>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          )}
        </Modal>
      )}
      <Conferma stato={conferma} />
    </div>
  );

  /** Dove andrà la quota, sotto il campo (spec 025, R14). */
  function dovaVaLaQuota(): string {
    if (!rinnovo) return '';
    if (rinnovo.modifica && !rinnovo.modifica.dal_voucher) {
      return config.moduli.ricevute ? 'Pagata a parte: è fra le voci in Ricevute.' : 'Pagata a parte, non dal voucher.';
    }
    if (voucherRinnovo === undefined) return 'Controllo del voucher...';
    if (saldoRinnovo) {
      return saldoRinnovo.quota > 0
        ? `Scalata dal voucher: saldo da ${euro(saldoRinnovo.prima)} a ${euro(saldoRinnovo.dopo)}.`
        : 'Il socio ha un voucher: con quota 0 non si scala niente.';
    }
    return config.moduli.ricevute
      ? 'Il socio non ha un voucher: la quota va fra le voci in Ricevute.'
      : 'Il socio non ha un voucher: la quota si incassa a parte.';
  }
}

/**
 * La ricevuta di un rinnovo, o "Dal voucher" se la quota è stata scalata da lì
 * e una ricevuta non c'è perché l'ha già avuta la ricarica (spec 025, R16).
 */
function CellaRicevuta({ api, t }: { api: ReturnType<typeof createApiClient>; t: Tesseramento }) {
  if (t.dal_voucher) return <span style={styles.dalVoucher}>Dal voucher</span>;
  return (
    <ApriRicevuta
      api={api}
      documentoId={t.documento_id ?? null}
      anno={t.documento_anno ?? null}
      numero={t.documento_numero ?? null}
    />
  );
}

const styles: Record<string, React.CSSProperties> = {
  ...ui,
  title: { margin: '0 0 8px', fontSize: 22, fontWeight: 700 },
  hint: { color: '#666', fontSize: 13, margin: '0 0 20px', maxWidth: 760, lineHeight: 1.5 },
  hintCampo: { fontSize: 12, color: '#666', margin: '6px 0 0' },
  // Campi dagli stili condivisi (spec 022, R2): qui solo ciò che è proprio
  // della pagina, la larghezza massima della ricerca e quella del numero.
  filterInput: { ...ui.filterInput, minWidth: 220, maxWidth: 360, minHeight: 40 },
  inputTessera: { ...ui.input, width: 110, padding: '6px 10px', marginRight: 4 },
  modalInfo: { fontSize: 14, color: '#444', margin: '0 0 16px' },
  input: { ...ui.input, minHeight: 40 },
  dalVoucher: { fontSize: 13, color: '#555' },
};
