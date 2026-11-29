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
 * La quota di un rinnovo non tocca il voucher: si incassa a parte e compare
 * fra le voci della pagina Ricevute. Quella proposta si configura nella pagina
 * Impostazioni.
 */

import { useEffect, useState } from 'react';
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
import { Check, History, IdCard, Pencil, Plus, X } from 'lucide-react';
import { euro, dataIso, oggiIso } from '../utils/formato';
import Modal from '../components/Modal';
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
      <h2 style={styles.title}>Il mio tesseramento</h2>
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
                          <ApriRicevuta
                            api={api}
                            documentoId={t.documento_id ?? null}
                            anno={t.documento_anno ?? null}
                            numero={t.documento_numero ?? null}
                          />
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

  // Rinnovo in corso: la riga e i valori del form.
  const [rinnovo, setRinnovo] = useState<{ riga: Riga; data_rinnovo: string; scadenza: string; importo: string; numero_tessera: string } | null>(null);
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
    // Il numero parte vuoto e non dal tesseramento precedente: a ogni rinnovo
    // il socio riceve una tessera nuova, con un numero nuovo.
    setRinnovo({
      riga, data_rinnovo: oggi, scadenza: aggiungiAnno(base), importo: quota.toFixed(2),
      numero_tessera: '',
    });
  };

  const confermaRinnovo = async () => {
    if (!rinnovo) return;
    setErroreRinnovo('');
    setSaving(true);
    try {
      await api.rinnovaTesseramento({
        socio_id: rinnovo.riga.socio_id,
        data_rinnovo: rinnovo.data_rinnovo,
        scadenza: rinnovo.scadenza,
        importo: Number(rinnovo.importo),
        numero_tessera: rinnovo.numero_tessera.trim(),
      });
      setSuccessMsg(rinnovo.riga.stato === 'mai'
        ? `${rinnovo.riga.socioNome} tesserato fino al ${rinnovo.scadenza}`
        : `Tesseramento di ${rinnovo.riga.socioNome} rinnovato fino al ${rinnovo.scadenza}`);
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

  const numeroPresente = rinnovo !== null && rinnovo.numero_tessera.trim() !== '';
  const importoValido = rinnovo !== null && rinnovo.importo !== '' && Number(rinnovo.importo) >= 0;
  const rinnovoCompleto = numeroPresente && !!rinnovo?.data_rinnovo && !!rinnovo?.scadenza && importoValido;
  const confermaDisabilitata = saving || !rinnovoCompleto;

  if (!elenco.caricato && !error) return <div style={styles.loading}>Caricamento...</div>;

  return (
    <div style={styles.page}>
      <h2 style={styles.title}>Tesseramenti</h2>
      <p style={styles.hint}>
        Scadenza del tesseramento di ogni socio. Il rinnovo registra la quota, proposta dal valore
        configurato nella pagina Impostazioni ({euro(quota)}): non tocca il voucher{config.moduli.ricevute && ' e compare fra le voci in Ricevute'}.
      </p>
      {error && <Avviso tipo='errore' messaggio={error} onChiudi={() => setError('')} />}
      {successMsg && <Avviso tipo='successo' messaggio={successMsg} onChiudi={() => setSuccessMsg('')} />}

      <div style={styles.filterRow}>
        <input
          style={styles.filterInput}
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
      </div>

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
          title={`${rinnovo.riga.stato === 'mai' ? 'Nuovo tesseramento' : 'Rinnova tesseramento'} - ${rinnovo.riga.socioNome}`}
          onClose={() => setRinnovo(null)}
          footer={
            <>
              <BottoneIcona icona={X} etichetta='Annulla' onClick={() => setRinnovo(null)} />
              <button style={{ ...styles.btn, ...(confermaDisabilitata ? styles.btnDisabilitato : {}) }}
                onClick={confermaRinnovo} disabled={confermaDisabilitata}>
                {saving ? 'Salvataggio...' : rinnovo.riga.stato === 'mai' ? 'Conferma tesseramento' : 'Conferma rinnovo'}
              </button>
            </>
          }
        >
          <p style={styles.modalInfo}>
            {rinnovo.riga.scadenza
              ? <>Scadenza attuale: <strong>{rinnovo.riga.scadenza}</strong></>
              : 'Primo tesseramento del socio.'}
          </p>
          {erroreRinnovo && <Avviso tipo='errore' messaggio={erroreRinnovo} onChiudi={() => setErroreRinnovo('')} />}
          <div style={styles.field}>
            <label style={styles.label} htmlFor='numero-tessera'>Numero di tessera *</label>
            <input id='numero-tessera' type='text' value={rinnovo.numero_tessera}
              style={styles.input}
              maxLength={LUNGHEZZA_NUMERO_TESSERA} required aria-required='true'
              aria-describedby='numero-tessera-nota'
              onChange={e => setRinnovo({ ...rinnovo, numero_tessera: e.target.value })} />
            {/* Il pulsante di conferma resta spento finché il numero manca: la
                nota dice perché, invece di lasciarlo indovinare. */}
            <p id='numero-tessera-nota' style={styles.hintCampo}>
              Il numero stampato sulla tessera consegnata al socio.{!numeroPresente && ' Obbligatorio per confermare.'}
            </p>
          </div>
          <div style={styles.field}>
            <label style={styles.label} htmlFor='data-rinnovo'>Data del rinnovo</label>
            <input id='data-rinnovo' type='date' style={styles.input} value={rinnovo.data_rinnovo} min={primaDataAperta}
              onChange={e => setRinnovo({ ...rinnovo, data_rinnovo: e.target.value })} />
          </div>
          <div style={styles.field}>
            <label style={styles.label} htmlFor='nuova-scadenza'>Nuova scadenza</label>
            <input id='nuova-scadenza' type='date' style={styles.input} value={rinnovo.scadenza}
              min={rinnovo.riga.scadenza && rinnovo.riga.scadenza > rinnovo.data_rinnovo ? rinnovo.riga.scadenza : rinnovo.data_rinnovo}
              onChange={e => setRinnovo({ ...rinnovo, scadenza: e.target.value })} />
          </div>
          <div style={styles.field}>
            <label style={styles.label} htmlFor='quota-rinnovo'>Quota (€)</label>
            <input id='quota-rinnovo' type='number' step='0.01' min='0' style={styles.input} value={rinnovo.importo}
              onChange={e => setRinnovo({ ...rinnovo, importo: e.target.value })} />
            <p style={styles.hintCampo}>
              {config.moduli.ricevute && 'Compare fra le voci in Ricevute. '}Non viene scalata dal voucher.
            </p>
          </div>
        </Modal>
      )}

      {storico && (
        <Modal
          title={`Storico tesseramento - ${storico.riga.socioNome}`}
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
                          <>
                            <input
                              aria-label='Numero di tessera'
                              style={styles.inputTessera}
                              value={correzione.numero}
                              maxLength={LUNGHEZZA_NUMERO_TESSERA}
                              autoFocus
                              onChange={e => setCorrezione({ id: t.id, numero: e.target.value })}
                            />
                            <BottoneIcona
                              icona={Check}
                              etichetta='Salva il numero di tessera'
                              onClick={confermaCorrezione}
                              disabled={saving || correzione.numero.trim() === ''}
                            />
                            <BottoneIcona icona={X} etichetta='Annulla la correzione' onClick={() => { setCorrezione(null); setErroreCorrezione(''); }} />
                          </>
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
                          <ApriRicevuta
                            api={api}
                            documentoId={t.documento_id ?? null}
                            anno={t.documento_anno ?? null}
                            numero={t.documento_numero ?? null}
                          />
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          )}
        </Modal>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  ...ui,
  title: { margin: '0 0 8px', fontSize: 22, fontWeight: 700 },
  hint: { color: '#666', fontSize: 13, margin: '0 0 20px', maxWidth: 760, lineHeight: 1.5 },
  hintCampo: { fontSize: 12, color: '#666', margin: '6px 0 0' },
  filterInput: { flex: 1, minWidth: 220, maxWidth: 360, padding: '8px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: 14, boxSizing: 'border-box', minHeight: 40 },
  inputTessera: { width: 110, padding: '6px 10px', borderRadius: 6, border: '1px solid #ddd', fontSize: 14, boxSizing: 'border-box', marginRight: 4 },
  modalInfo: { fontSize: 14, color: '#444', margin: '0 0 16px' },
  input: { width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: 14, boxSizing: 'border-box', minHeight: 40 },
};
