/**
 * Ricevute (solo admin), in due schede.
 *
 *   Crea ricevuta     le voci ancora da documentare, con la selezione e
 *                     l'emissione
 *   Ricevute emesse   lo storico dei documenti prodotti, riapribili in PDF
 *
 * I filtri per socio e periodo stanno SOPRA le schede e valgono per entrambe:
 * "cosa resta da regitrare a Rossi" e "cosa gli ho già consegnato" sono la
 * stessa domanda vista da due lati, e farli ridigitare a ogni cambio di scheda
 * sarebbe attrito senza guadagno. La selezione e "mostra emesse" restano
 * invece nella prima, perché appartengono solo a quella.
 *
 * Tre voci e solo tre: ricariche dei voucher, quote di tesseramento e incontri
 * non coperti da voucher. Gli incontri e le quote pagati col voucher (spec
 * 025), le rettifiche e il saldo importato non compaiono (il perché è in
 * service/documenti/voci.service.ts nel backend).
 *
 * Accanto, la ricevuta libera (spec 013): per chi non è socio, con intestatario
 * e righe scritti a mano. Non passa dalle voci, ma finisce nella stessa
 * numerazione e nella stessa scheda delle ricevute emesse.
 *
 * Invio per email (spec 017): alla conferma "Crea e invia" o "Crea", poi una
 * domanda se scaricare il PDF (che prima si scaricava da solo); da Ricevute
 * emesse il reinvio di una ricevuta e l'invio di più ricevute insieme.
 *
 * Archivio zip (spec 021): da Ricevute emesse si scaricano in un file solo le
 * ricevute selezionate, o quelle di un anno o di un mese.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import {
  createApiClient, DIMENSIONE_PAGINA,
  type VoceDocumento, type Socio, type Documento, type AnteprimaDocumento, type DocumentoEmesso, type UltimoInvio,
  type CriterioArchivio,
} from '../api/client';
import SocioSelect from '../components/SocioSelect';
import DateRangeFilter, { dataCompleta } from '../components/DateRangeFilter';
import TableScroll from '../components/TableScroll';
import Avviso from '../components/Avviso';
import CaricaAltri from '../components/CaricaAltri';
import TotaliFiltri from '../components/TotaliFiltri';
import Etichetta from '../components/Etichetta';
import Modal from '../components/Modal';
import Tabs from '../components/Tabs';
import ApriRicevuta from '../components/ApriRicevuta';
import BottoneIcona from '../components/BottoneIcona';
import { Plus, Send, X } from 'lucide-react';
import { apriPdfBase64, scaricaBlob } from '../utils/ricevuta';
import RicevutaEmessa from '../components/RicevutaEmessa';
import { BottoneEmetti, CampoInvia } from '../components/SceltaInvio';
import { useSceltaInvio } from '../hooks/useSceltaInvio';
import { useEmailRicevute } from '../hooks/useEmailRicevute';
import { ModaleInvio, ModaleInvioMultiplo, StatoInvio } from '../components/InvioRicevute';
import { MOTIVO_EMAIL_NON_CONFIGURATA } from '../hooks/useEmailRicevute';
import { euro, dataIso, dataItaliana, oggiIso, leggiImporto } from '../utils/formato';
import Campo from '../components/Campo';
import { useControlloForm, inviatoDaBottoneDiInvio } from '../hooks/useControlloForm';
import { ui } from '../styles/ui';
import { useSelezione } from '../hooks/useSelezione';
import { messaggioErrore } from '../utils/errori';
import { useAnni, annoCorrente, notaAnnoCorrente } from '../hooks/useAnni';

const VOCI: Record<VoceDocumento['tipo'], { etichetta: string; colore: string; sfondo: string }> = {
  ricarica:     { etichetta: 'Ricarica voucher', colore: '#1d4ed8', sfondo: '#eff6ff' },
  tesseramento: { etichetta: 'Tesseramento',     colore: '#92400e', sfondo: '#fffbeb' },
  incontro:     { etichetta: 'Incontro',         colore: '#374151', sfondo: '#f3f4f6' },
};

export default function RicevutePage() {
  const { token } = useAuth();
  const api = createApiClient(token);

  const [scheda, setScheda] = useState('voci');

  // --- Filtri condivisi fra le due schede -------------------------------
  const [soci, setSoci]       = useState<Socio[]>([]);
  const [socioId, setSocioId] = useState('');
  const [dataDa, setDataDa]   = useState('');
  const [dataA, setDataA]     = useState('');

  const [error, setError] = useState('');
  // Se la casella delle ricevute è pronta: serve a Crea e invia e agli invii
  // da Ricevute emesse, che senza restano visibili ma spenti (spec 017, S7).
  const { configurata: emailConfigurata } = useEmailRicevute(api);

  useEffect(() => {
    api.getSoci().then(setSoci).catch(e => setError(messaggioErrore(e)));
  }, []);

  const da = dataCompleta(dataDa);
  const a  = dataCompleta(dataA);
  const socioScelto = soci.find(s => s.id === socioId);
  const nomeSocio = socioScelto ? `${socioScelto.cognome} ${socioScelto.nome}` : '';

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Ricevute</h1>
      <p style={styles.hint}>
        Ricariche dei voucher, quote di tesseramento e incontri non coperti da voucher. Gli incontri
        e le quote pagati con il voucher non compaiono: il loro valore è già nella ricarica che li copre.
      </p>
      {error && <Avviso tipo='errore' messaggio={error} onChiudi={() => setError('')} />}

      <search style={styles.filterRow}>
        <div style={styles.filterSocio}>
          <SocioSelect
            aria-label='Filtra le ricevute per socio'
            soci={soci}
            value={socioId}
            onChange={setSocioId}
            placeholder='Filtra per socio...'
            resetLabel='Tutti i soci'
          />
        </div>
        {/* La nota solo sulle emesse: Crea ricevuta è una vista "da fare" e
            senza date mostra tutto ciò che resta da registrare (spec 015). */}
        <DateRangeFilter
          from={dataDa} to={dataA} onFromChange={setDataDa} onToChange={setDataA}
          nota={scheda === 'emesse' ? notaAnnoCorrente() : undefined}
        />
      </search>

      <Tabs
        attiva={scheda}
        onCambia={setScheda}
        schede={[
          {
            id: 'voci',
            etichetta: 'Crea ricevuta',
            contenuto: (
              <SchedaVoci
                api={api}
                socioId={socioId}
                da={da}
                a={a}
                emailConfigurata={emailConfigurata}
              />
            ),
          },
          {
            id: 'emesse',
            etichetta: 'Ricevute emesse',
            contenuto: (
              <SchedaDocumenti
                api={api}
                socioId={socioId}
                nomeSocio={nomeSocio}
                da={da}
                a={a}
                emailConfigurata={emailConfigurata}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

type Api = ReturnType<typeof createApiClient>;

// =====================================================================
// Scheda "Crea ricevuta"
// =====================================================================

interface SchedaVociProps {
  api: Api;
  socioId: string;
  da?: string;
  a?: string;
  emailConfigurata: boolean | null;
}

/** Il messaggio sopra l'elenco dopo un'emissione, con l'esito dell'invio. */
function messaggioEmissione(tipo: string, emesso: DocumentoEmesso): string {
  const base = `${tipo} n. ${emesso.numero}/${emesso.anno} emessa per ${euro(emesso.importo)}`;
  if (!emesso.invio) return `${base}.`;
  if (emesso.invio.canale === 'push') {
    return emesso.invio.esito === 'inviato'
      ? `${base} e inviata come notifica nell'app.`
      : `${base}. Notifica non consegnata: puoi riprovarla o mandarla per email.`;
  }
  return emesso.invio.esito === 'inviato'
    ? `${base} e inviata a ${emesso.invio.destinatario}.`
    : `${base}. Invio per email non riuscito: puoi riprovare da Ricevute emesse.`;
}

function SchedaVoci({ api, socioId, da, a, emailConfigurata }: SchedaVociProps) {
  // Niente anno nelle richieste (spec 015, R7): qui serve tutto ciò che resta
  // da registrare, di qualsiasi anno. Le voci di un anno chiuso non si
  // scelgono, perché l'emissione risponderebbe 409.
  const { inAnnoChiuso } = useAnni();
  const [voci, setVoci]                   = useState<VoceDocumento[]>([]);
  const [total, setTotal]                 = useState(0);
  const [totaleImporto, setTotaleImporto] = useState(0);
  const [loading, setLoading]             = useState(true);
  const [caricato, setCaricato]           = useState(false);
  const [loadingMore, setLoadingMore]     = useState(false);
  const [errore, setErrore]               = useState('');
  // Le voci già registrate sono nascoste di default: la scheda serve a sapere
  // che cosa resta da registrare, non a rivedere ogni volta tutto lo storico.
  const [mostraEmesse, setMostraEmesse]   = useState(false);

  // --- Emissione ---------------------------------------------------------
  const [modaleAperta, setModaleAperta] = useState(false);
  // La ricevuta libera ha una modale sua: non usa né il socio filtrato né la
  // selezione, e chiudendola la pagina resta com'era (spec 013).
  const [liberaAperta, setLiberaAperta] = useState(false);
  const [causale, setCausale]           = useState('');
  const [anteprima, setAnteprima]       = useState<AnteprimaDocumento | null>(null);
  const [inCorso, setInCorso]           = useState(false);
  const [esito, setEsito]               = useState('');
  // L'ultima ricevuta emessa, per il passo finale (esito e download).
  const [emessa, setEmessa]             = useState<{ documento: DocumentoEmesso; tipo: string; email?: string } | null>(null);

  const richiestaCorrente = useRef(0);

  const filtri = () => ({
    socio_id: socioId || undefined,
    da,
    a,
    includi_emesse: (mostraEmesse ? '1' : undefined) as '1' | undefined,
    // Le voci da registrare degli anni precedenti in cima (spec 015, R7-bis);
    // con un intervallo si guarda solo quello.
    sospesi_in_testa: (da || a ? undefined : '1') as '1' | undefined,
    limit: DIMENSIONE_PAGINA,
  });

  const load = async () => {
    const richiesta = ++richiestaCorrente.current;
    setLoading(true);
    setErrore('');
    try {
      const r = await api.getVociDocumento({ ...filtri(), offset: 0 });
      if (richiesta !== richiestaCorrente.current) return;
      setVoci(r.data);
      setTotal(r.total);
      setTotaleImporto(Number(r.totale_importo ?? 0));
      setCaricato(true);
    } catch (e) {
      if (richiesta === richiestaCorrente.current) setErrore(messaggioErrore(e));
    } finally {
      if (richiesta === richiestaCorrente.current) setLoading(false);
    }
  };

  const caricaAltri = async () => {
    const richiesta = richiestaCorrente.current;
    setLoadingMore(true);
    try {
      const r = await api.getVociDocumento({ ...filtri(), offset: voci.length });
      if (richiesta !== richiestaCorrente.current) return;
      setVoci(prev => [...prev, ...r.data]);
      setTotal(r.total);
      setTotaleImporto(Number(r.totale_importo ?? 0));
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => { load(); }, [socioId, da, a, mostraEmesse]);

  const filtriAttivi = !!(socioId || da || a);

  // Una voce è identificata dalla coppia (tipo, id): le tre fonti sono tabelle
  // diverse, e due voci di tipo diverso possono in teoria avere lo stesso id.
  const chiaveVoce = (v: VoceDocumento) => `${v.tipo}:${v.id}`;
  const selezionabili = useMemo(
    () => voci.filter(v => !v.emessa_il && !inAnnoChiuso(v.data)).map(chiaveVoce),
    [voci, inAnnoChiuso],
  );
  const selezione = useSelezione(selezionabili, JSON.stringify([socioId, da, a, mostraEmesse]));

  // Una ricevuta è intestata a UNA persona: il socio del filtro o, senza
  // filtro, quello a cui appartengono tutte le voci spuntate. Con voci di soci
  // diversi non si saprebbe a chi intestarla: il pulsante resta visibile ma
  // spento, col perché nel title.
  const vociSelezionate = voci.filter(v => selezione.contiene(chiaveVoce(v)));
  const sociSelezionati = new Set(vociSelezionate.map(v => v.socio_id));
  const socioEffettivo = socioId || (sociSelezionati.size === 1 ? vociSelezionate[0].socio_id : '');
  const motivoBlocco = sociSelezionati.size === 0
    ? 'Seleziona almeno una voce'
    : sociSelezionati.size > 1
      ? 'Le voci selezionate sono di soci diversi: una ricevuta è intestata a una persona sola'
      : '';

  const sceltaInvio = useSceltaInvio(anteprima?.invio ?? null);
  // Controllo all'invio (spec 022, R26): la causale nel primo passo,
  // l'indirizzo (sceltaInvio.controllo) nel passo di conferma.
  const controlloCausale = useControlloForm({
    causale: causale.trim() ? null : 'Scrivi la causale della ricevuta.',
  });
  const inviaModale = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || inCorso) return;
    if (anteprima) { if (sceltaInvio.controllo.valido()) void conferma(); }
    else if (controlloCausale.valido()) void generaAnteprima();
  };

  const vociScelte = () => selezione.ids.map(chiave => {
    const [tipo, id] = chiave.split(':');
    return { tipo: tipo as VoceDocumento['tipo'], id };
  });

  const generaAnteprima = async () => {
    setInCorso(true);
    setErrore('');
    try {
      setAnteprima(await api.anteprimaDocumento({
        socio_id: socioEffettivo,
        causale: causale.trim(),
        voci: vociScelte(),
      }));
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  const conferma = async () => {
    setInCorso(true);
    setErrore('');
    try {
      const emesso = await api.emettiDocumento({
        socio_id: socioEffettivo,
        causale: causale.trim(),
        voci: vociScelte(),
        ...sceltaInvio.opzioni,
      });
      // Niente download automatico (spec 017, R22): lo chiede il passo finale.
      setEsito(messaggioEmissione('Ricevuta', emesso));
      chiudiModale();
      setEmessa({ documento: emesso, tipo: 'Ricevuta', email: anteprima?.invio.email ?? '' });
      selezione.azzera();
      await load();
    } catch (e) {
      // Il 409 arriva qui: le voci sono cambiate fra l'anteprima e la
      // conferma, e il messaggio del backend dice già cosa fare.
      setErrore(messaggioErrore(e));
      setAnteprima(null);
    } finally {
      setInCorso(false);
    }
  };

  const chiudiModale = () => {
    setModaleAperta(false);
    setAnteprima(null);
    setCausale('');
    controlloCausale.azzera();
    // L'indirizzo scritto a mano vale per quella ricevuta sola: la prossima
    // anteprima riparte da quello della scheda (useSceltaInvio).
  };

  return (
    <>
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      {esito && <Avviso tipo='successo' messaggio={esito} onChiudi={() => setEsito('')} />}

      <div style={styles.barraEmissione}>
        <label style={styles.checkboxLabel}>
          <input
            type='checkbox'
            checked={mostraEmesse}
            onChange={e => setMostraEmesse(e.target.checked)}
          />
          Mostra anche le voci con ricevuta già emessa
        </label>

        <div style={styles.azioni}>
          <TotaliFiltri numero={total} singolare='voce' plurale='voci' importo={totaleImporto} />
          <button
            style={{ ...styles.btn, ...(motivoBlocco ? styles.btnSpento : {}) }}
            onClick={() => setModaleAperta(true)}
            disabled={!!motivoBlocco}
            title={motivoBlocco || undefined}
          >
            Emetti ricevuta ({selezione.quanti})
          </button>
          <button
            style={styles.btnSecondario}
            onClick={() => setLiberaAperta(true)}
            title='Per chi non è socio: intestatario e righe si scrivono a mano'
          >
            Ricevuta libera
          </button>
        </div>
      </div>

      {!caricato ? (
        <div style={styles.loading}>Caricamento...</div>
      ) : (
        <>
          <TableScroll>
            <table style={{ ...styles.table, opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
              <thead>
                <tr>
                  <th style={{ ...styles.th, ...styles.thScelta }}>
                    {/* `indeterminate` non è un attributo JSX: si imposta solo
                        sull'elemento. È lo stato "alcune sì, altre no". */}
                    <input
                      type='checkbox'
                      checked={selezione.tutte}
                      ref={el => { if (el) el.indeterminate = selezione.parziale; }}
                      onChange={selezione.invertiTutti}
                      disabled={selezionabili.length === 0}
                      aria-label='Seleziona tutte le voci caricate'
                    />
                  </th>
                  {['Data', 'Socio', 'Voce', 'Descrizione', 'Importo'].map(h => (
                    <th key={h} style={h === 'Importo' ? { ...styles.th, textAlign: 'right' } : styles.th}>{h}</th>
                  ))}
                  <th style={{ ...styles.th, ...styles.thDoc }}>Ricevuta</th>
                </tr>
              </thead>
              <tbody>
                {voci.map(v => (
                  <tr key={chiaveVoce(v)} style={styles.tr}>
                    <td style={{ ...styles.td, ...styles.tdScelta }}>
                      {/* Una voce già registrata resta spuntata e bloccata:
                          l'emissione non si annulla. */}
                      <input
                        type='checkbox'
                        checked={!!v.emessa_il || selezione.contiene(chiaveVoce(v))}
                        disabled={!!v.emessa_il || inAnnoChiuso(v.data)}
                        onChange={() => selezione.inverti(chiaveVoce(v))}
                        title={v.emessa_il
                          ? 'Documento già emesso: non si può annullare'
                          : inAnnoChiuso(v.data) ? 'Anno chiuso: non si registra più' : undefined}
                        aria-label={`Seleziona ${VOCI[v.tipo].etichetta} di ${v.cognome} ${v.nome} del ${dataIso(v.data)}`}
                      />
                    </td>
                    <td style={styles.td}>{dataIso(v.data)}</td>
                    <td style={styles.td}>{v.cognome} {v.nome}</td>
                    <td style={styles.td}>
                      <Etichetta testo={VOCI[v.tipo].etichetta} colore={VOCI[v.tipo].colore} sfondo={VOCI[v.tipo].sfondo} />
                    </td>
                    <td style={styles.td}>{v.descrizione}</td>
                    <td style={{ ...styles.td, ...styles.importo }}>{euro(v.importo)}</td>
                    <td style={{ ...styles.td, ...styles.tdDoc }}>
                      <ApriRicevuta
                        api={api}
                        documentoId={v.documento_id}
                        anno={v.documento_anno}
                        numero={v.documento_numero}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>

          {voci.length === 0 && !loading && !errore && (
            <p style={styles.empty}>
              {filtriAttivi ? 'Nessuna voce corrisponde ai filtri.' : 'Nessuna voce in attesa di ricevuta.'}
            </p>
          )}

          <CaricaAltri caricati={voci.length} totale={total} inCaricamento={loadingMore} onCaricaAltri={caricaAltri} />
        </>
      )}

      {modaleAperta && (
        <Modal
          title={anteprima ? 'Conferma la ricevuta' : 'Emetti ricevuta'}
          width={anteprima ? 460 : 400}
          onClose={chiudiModale}
          onSubmit={inviaModale}
          footer={
            anteprima ? (
              <>
                <button type='button' style={styles.btnSecondario} onClick={() => setAnteprima(null)} disabled={inCorso}>
                  Indietro
                </button>
                <BottoneEmetti scelta={sceltaInvio} inCorso={inCorso} />
              </>
            ) : (
              <>
                <BottoneIcona icona={X} etichetta='Annulla' onClick={chiudiModale} disabled={inCorso} />
                <button
                  type='submit'
                  style={{ ...styles.btn, ...(inCorso ? styles.btnDisabilitato : {}) }}
                  disabled={inCorso}
                >
                  {inCorso ? 'Generazione...' : 'Genera anteprima'}
                </button>
              </>
            )
          }
        >
          <p style={styles.riepilogo}>
            <strong>{vociSelezionate[0] ? `${vociSelezionate[0].cognome} ${vociSelezionate[0].nome}` : ''}</strong>
            {' — '}
            {selezione.quanti} {selezione.quanti === 1 ? 'voce' : 'voci'}
          </p>

          {anteprima ? (
            <>
              <p style={styles.riepilogo}>
                Ricevuta n. <strong>{anteprima.numero_provvisorio}/{anteprima.anno}</strong> —{' '}
                <strong>{euro(anteprima.importo)}</strong>
                <br />
                <span style={styles.lettere}>{anteprima.importo_lettere}</span>
              </p>
              <button type='button' style={styles.btnSecondario} onClick={() => apriPdfBase64(anteprima.pdf_base64)}>
                Apri l'anteprima in PDF
              </button>
              <p style={styles.avvertenza}>
                Il numero è provvisorio: quello definitivo viene assegnato alla conferma.
                Una ricevuta emessa non si annulla.
              </p>
              <CampoInvia scelta={sceltaInvio} />
            </>
          ) : (
            <Campo controllo={controlloCausale} nome='causale' etichetta='Causale' obbligatorio style={{}}>
              {attributi => (
                <input
                  {...attributi}
                  style={styles.input}
                  value={causale}
                  onChange={e => setCausale(e.target.value)}
                  placeholder='es. educazione cinofila'
                  autoFocus
                  data-autofocus
                  autoComplete='off'
                  maxLength={500}
                />
              )}
            </Campo>
          )}
        </Modal>
      )}

      {liberaAperta && (
        <ModaleRicevutaLibera
          api={api}
          onChiudi={() => setLiberaAperta(false)}
          onEmessa={documento => {
            setLiberaAperta(false);
            setEsito(`${messaggioEmissione('Ricevuta libera', documento)} La trovi in Ricevute emesse.`);
            setEmessa({ documento, tipo: 'Ricevuta libera' });
          }}
        />
      )}

      {emessa && (
        <RicevutaEmessa
          emessa={emessa.documento}
          tipo={emessa.tipo}
          onChiudi={() => setEmessa(null)}
          api={api}
          emailConfigurata={emailConfigurata}
          emailProposta={emessa.email}
        />
      )}
    </>
  );
}

// =====================================================================
// Ricevuta libera (spec 013)
// =====================================================================

interface RigaForm {
  /** Solo per React: le righe si tolgono da qualunque posizione. */
  chiave: number;
  data: string;
  descrizione: string;
  importo: string;
}

const MAX_RIGHE_LIBERE = 50;

/**
 * Ricevuta per chi non è socio — un iscritto di un altro club a una gara, un
 * partecipante a un evento. Intestatario, causale e righe li scrive l'admin;
 * numerazione, intestazione e piè di pagina sono quelli di ogni ricevuta.
 *
 * Il percorso dopo il form è lo stesso della ricevuta di un socio: anteprima
 * con numero provvisorio, poi conferma, che non si annulla.
 */
function ModaleRicevutaLibera({ api, onChiudi, onEmessa }: {
  api: Api;
  onChiudi: () => void;
  onEmessa: (emessa: DocumentoEmesso) => void;
}) {
  const oggi = oggiIso();
  // Le righe non propongono date di un anno chiuso (spec 015, R17).
  const { primaDataAperta } = useAnni();
  const prossimaChiave = useRef(1);
  const rigaVuota = (): RigaForm => ({ chiave: prossimaChiave.current++, data: oggi, descrizione: '', importo: '' });

  const [intestatario, setIntestatario] = useState('');
  const [causale, setCausale]           = useState('');
  // Finché l'admin non la tocca, la causale segue la descrizione della prima
  // riga: con una riga sola sono quasi sempre la stessa frase.
  const [causaleToccata, setCausaleToccata] = useState(false);
  const [righe, setRighe]               = useState<RigaForm[]>(() => [rigaVuota()]);
  const [anteprima, setAnteprima]       = useState<AnteprimaDocumento | null>(null);
  const [inCorso, setInCorso]           = useState(false);
  const [errore, setErrore]             = useState('');
  // Una libera non ha una scheda da cui prendere l'indirizzo: se si sceglie
  // Crea e invia, lo si chiede (spec 017, S6). Va sempre per email.
  const sceltaInvio = useSceltaInvio(anteprima?.invio ?? null);

  const aggiorna = (chiave: number, campo: keyof Omit<RigaForm, 'chiave'>, valore: string) => {
    setRighe(prev => prev.map(r => r.chiave === chiave ? { ...r, [campo]: valore } : r));
    if (!causaleToccata && campo === 'descrizione' && righe[0]?.chiave === chiave) setCausale(valore);
  };

  const importoRiga = (r: RigaForm) => leggiImporto(r.importo) ?? 0;
  const totale = Math.round(righe.reduce((t, r) => t + importoRiga(r), 0) * 100) / 100;

  // Controllo all'invio (spec 022, R26–R27), campo per campo e riga per riga,
  // nell'ordine in cui stanno: il focus va al primo sbagliato.
  const regole: Record<string, string | null> = {
    intestatario: intestatario.trim() ? null : "Scrivi l'intestatario.",
    causale: causale.trim() ? null : 'Scrivi la causale.',
  };
  righe.forEach((r, i) => {
    const n = i + 1;
    regole[`data-${r.chiave}`] = r.data > oggi ? `Riga ${n}: la data non può essere nel futuro.`
      : r.data && primaDataAperta && r.data < primaDataAperta ? `Riga ${n}: l'anno di questa data è chiuso, scegli una data dal ${dataItaliana(primaDataAperta)}.`
      : null;
    regole[`descrizione-${r.chiave}`] = r.descrizione.trim() ? null : `Riga ${n}: scrivi la descrizione.`;
    const importo = leggiImporto(r.importo);
    regole[`importo-${r.chiave}`] = importo !== null && importo > 0 ? null
      : r.importo.trim() === '' ? `Riga ${n}: scrivi l'importo.`
      : importo === 0 ? `Riga ${n}: l'importo deve essere maggiore di zero.`
      : `Riga ${n}: scrivi un importo come 12,50, con al più due decimali.`;
  });
  const controllo = useControlloForm(regole);
  const errori = controllo.errori as Record<string, string | undefined>;
  const inviaModale = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || inCorso) return;
    if (anteprima) { if (sceltaInvio.controllo.valido()) void conferma(); }
    else if (controllo.valido()) void generaAnteprima();
  };

  const corpo = () => ({
    intestatario: intestatario.trim(),
    causale: causale.trim(),
    righe: righe.map(r => ({
      data: r.data || undefined,
      descrizione: r.descrizione.trim(),
      importo: importoRiga(r),
    })),
  });

  const generaAnteprima = async () => {
    setInCorso(true);
    setErrore('');
    try {
      setAnteprima(await api.anteprimaDocumento(corpo()));
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  const conferma = async () => {
    setInCorso(true);
    setErrore('');
    try {
      onEmessa(await api.emettiDocumento({ ...corpo(), ...sceltaInvio.opzioni }));
    } catch (e) {
      setErrore(messaggioErrore(e));
      setAnteprima(null);
    } finally {
      setInCorso(false);
    }
  };

  return (
    <Modal
      title={anteprima ? 'Conferma la ricevuta libera' : 'Ricevuta libera'}
      width={anteprima ? 460 : 640}
      onClose={onChiudi}
      onSubmit={inviaModale}
      footer={
        anteprima ? (
          <>
            <button type='button' style={styles.btnSecondario} onClick={() => setAnteprima(null)} disabled={inCorso}>
              Indietro
            </button>
            <BottoneEmetti scelta={sceltaInvio} inCorso={inCorso} />
          </>
        ) : (
          <>
            <BottoneIcona icona={X} etichetta='Annulla' onClick={onChiudi} disabled={inCorso} />
            <button
              type='submit'
              style={{ ...styles.btn, ...(inCorso ? styles.btnDisabilitato : {}) }}
              disabled={inCorso}
            >
              {inCorso ? 'Generazione...' : 'Genera anteprima'}
            </button>
          </>
        )
      }
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}

      {anteprima ? (
        <>
          <p style={styles.riepilogo}>
            <strong>{intestatario.trim()}</strong>
            {' — '}
            {righe.length} {righe.length === 1 ? 'riga' : 'righe'}
          </p>
          <p style={styles.riepilogo}>
            Ricevuta n. <strong>{anteprima.numero_provvisorio}/{anteprima.anno}</strong> —{' '}
            <strong>{euro(anteprima.importo)}</strong>
            <br />
            <span style={styles.lettere}>{anteprima.importo_lettere}</span>
          </p>
          <button type='button' style={styles.btnSecondario} onClick={() => apriPdfBase64(anteprima.pdf_base64)}>
            Apri l'anteprima in PDF
          </button>
          <p style={styles.avvertenza}>
            Il numero è provvisorio: quello definitivo viene assegnato alla conferma.
            Una ricevuta emessa non si annulla.
          </p>
          <CampoInvia scelta={sceltaInvio} />
        </>
      ) : (
        <div style={styles.formLibera}>
          <p style={styles.notaLibera}>
            Per chi non è socio, ad esempio l'iscritto di un altro club a una gara. Per gli incassi
            di un socio registrati in Clubby usa le voci: la ricevuta libera non compare nella sua area.
          </p>
          <Campo controllo={controllo} nome='intestatario' etichetta='Intestatario' obbligatorio style={{}}>
            {attributi => (
              <input
                {...attributi}
                style={styles.input}
                value={intestatario}
                onChange={e => setIntestatario(e.target.value)}
                placeholder='es. Mario Rossi — ASD Cinofila Lago'
                autoFocus
                data-autofocus
                autoComplete='off'
                maxLength={200}
              />
            )}
          </Campo>
          <Campo controllo={controllo} nome='causale' etichetta='Causale' obbligatorio style={{}}>
            {attributi => (
              <input
                {...attributi}
                style={styles.input}
                value={causale}
                onChange={e => { setCausale(e.target.value); setCausaleToccata(true); }}
                placeholder='es. iscrizione alla gara del 12 ottobre'
                autoComplete='off'
                maxLength={500}
              />
            )}
          </Campo>

          <fieldset style={styles.righeLibere}>
            <legend style={styles.legenda}>Righe</legend>
            {righe.map((r, i) => (
              <div key={r.chiave}>
              <div style={styles.rigaLibera}>
                <input
                  {...controllo.attributi(`data-${r.chiave}`)}
                  type='date'
                  style={{ ...styles.input, ...styles.rigaData }}
                  value={r.data}
                  min={primaDataAperta}
                  max={oggi}
                  onChange={e => aggiorna(r.chiave, 'data', e.target.value)}
                  aria-label={`Data della riga ${i + 1}`}
                />
                <input
                  {...controllo.attributi(`descrizione-${r.chiave}`, true)}
                  autoComplete='off'
                  style={{ ...styles.input, ...styles.rigaDescrizione }}
                  value={r.descrizione}
                  onChange={e => aggiorna(r.chiave, 'descrizione', e.target.value)}
                  placeholder='Descrizione'
                  maxLength={300}
                  aria-label={`Descrizione della riga ${i + 1}`}
                />
                <input
                  {...controllo.attributi(`importo-${r.chiave}`, true)}
                  type='text'
                  inputMode='decimal'
                  autoComplete='off'
                  style={{ ...styles.input, ...styles.rigaImporto }}
                  value={r.importo}
                  onChange={e => aggiorna(r.chiave, 'importo', e.target.value)}
                  placeholder='€'
                  aria-label={`Importo della riga ${i + 1}`}
                />
                <BottoneIcona
                  icona={X}
                  etichetta={`Togli la riga ${i + 1}`}
                  title={righe.length === 1 ? 'Serve almeno una riga' : `Togli la riga ${i + 1}`}
                  onClick={() => setRighe(prev => prev.filter(x => x.chiave !== r.chiave))}
                  disabled={righe.length === 1}
                />
              </div>
              {(['data', 'descrizione', 'importo'] as const).map(campo => {
                const nome = `${campo}-${r.chiave}`;
                return errori[nome] && <p key={nome} id={`${controllo.id(nome)}-errore`} style={styles.erroreCampo}>{errori[nome]}</p>;
              })}
              </div>
            ))}
            <div style={styles.piedeRighe}>
              <BottoneIcona
                icona={Plus}
                etichetta='Aggiungi una riga'
                title={righe.length >= MAX_RIGHE_LIBERE ? `Al massimo ${MAX_RIGHE_LIBERE} righe` : 'Aggiungi una riga'}
                onClick={() => setRighe(prev => [...prev, rigaVuota()])}
                disabled={righe.length >= MAX_RIGHE_LIBERE}
              />
              <span>Totale <strong>{euro(totale)}</strong></span>
            </div>
          </fieldset>
        </div>
      )}
    </Modal>
  );
}

// =====================================================================
// Scheda "Ricevute emesse"
// =====================================================================

function SchedaDocumenti({ api, socioId, nomeSocio, da, a, emailConfigurata }: {
  api: Api; socioId: string; nomeSocio: string; da?: string; a?: string; emailConfigurata: boolean | null;
}) {
  const [documenti, setDocumenti]     = useState<Documento[]>([]);
  const [total, setTotal]             = useState(0);
  const [loading, setLoading]         = useState(true);
  const [caricato, setCaricato]       = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errore, setErrore]           = useState('');

  // Invio per email (spec 017): una ricevuta, o le selezionate.
  const [daInviare, setDaInviare]     = useState<Documento | null>(null);
  const [invioMultiplo, setInvioMultiplo] = useState(false);

  // Archivio zip (spec 021): le selezionate, o un periodo dalla finestra.
  const [scaricando, setScaricando]   = useState(false);
  const [perPeriodo, setPerPeriodo]   = useState(false);

  const richiestaCorrente = useRef(0);

  const filtri = () => ({
    socio_id: socioId || undefined,
    da,
    a,
    // Senza intervallo, le ricevute dell'anno in corso (spec 015, R6).
    anno: da || a ? undefined : annoCorrente(),
    limit: DIMENSIONE_PAGINA,
  });

  const load = async () => {
    const richiesta = ++richiestaCorrente.current;
    setLoading(true);
    setErrore('');
    try {
      const r = await api.getDocumenti({ ...filtri(), offset: 0 });
      if (richiesta !== richiestaCorrente.current) return;
      setDocumenti(r.data);
      setTotal(r.total);
      setCaricato(true);
    } catch (e) {
      if (richiesta === richiestaCorrente.current) setErrore(messaggioErrore(e));
    } finally {
      if (richiesta === richiestaCorrente.current) setLoading(false);
    }
  };

  const caricaAltri = async () => {
    const richiesta = richiestaCorrente.current;
    setLoadingMore(true);
    try {
      const r = await api.getDocumenti({ ...filtri(), offset: documenti.length });
      if (richiesta !== richiestaCorrente.current) return;
      setDocumenti(prev => [...prev, ...r.data]);
      setTotal(r.total);
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => { load(); }, [socioId, da, a]);

  const filtriAttivi = !!(socioId || da || a);

  // Tutte le righe si selezionano: una già inviata si può reinviare, e
  // l'invio multiplo dice prima quali sono e le esclude di default.
  const ids = useMemo(() => documenti.map(d => d.id), [documenti]);
  const selezione = useSelezione(ids, JSON.stringify([socioId, da, a]));
  const selezionati = documenti.filter(d => selezione.contiene(d.id));

  /** L'esito di un invio sulla riga, senza ricaricare l'elenco. */
  const aggiornaInvio = (id: string, invio: UltimoInvio) => {
    setDocumenti(prev => prev.map(d => d.id !== id ? d : {
      ...d,
      ultimo_invio: invio,
      // Per una libera l'indirizzo proposto è l'ultimo usato.
      email_proposta: d.socio_id || invio.canale !== 'email' ? d.email_proposta : invio.destinatario,
    }));
  };

  const motivoInvio = emailConfigurata === false ? MOTIVO_EMAIL_NON_CONFIGURATA : '';
  // Una ricevuta che andrà come notifica (spec 019) si invia anche senza casella.
  const inviabile = (d: Documento) => d.canale_invio === 'push' || !!emailConfigurata;
  const multiploSpento = selezione.quanti === 0 || !selezionati.some(inviabile);

  const scaricaSelezionate = async () => {
    setScaricando(true);
    setErrore('');
    try {
      const { blob, nomeFile } = await api.scaricaArchivio({ ids: selezione.ids });
      scaricaBlob(blob, nomeFile);
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setScaricando(false);
    }
  };
  const scaricaSpento = selezione.quanti === 0 || scaricando;

  return (
    <>
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}

      <div style={styles.barraEmissione}>
        <button style={styles.btnSecondario} onClick={() => setPerPeriodo(true)}>
          Scarica per periodo…
        </button>
        <div style={styles.azioni}>
          <button
            style={{ ...styles.btnSecondario, ...(scaricaSpento ? styles.btnSpento : {}) }}
            onClick={scaricaSelezionate}
            disabled={scaricaSpento}
            aria-busy={scaricando}
            title={selezione.quanti === 0 ? 'Seleziona le ricevute da scaricare' : undefined}
          >
            {scaricando ? 'Scaricamento…' : `Scarica selezionate (${selezione.quanti})`}
          </button>
          <button
            style={{ ...styles.btn, ...(multiploSpento ? styles.btnSpento : {}) }}
            onClick={() => setInvioMultiplo(true)}
            disabled={multiploSpento}
            title={selezione.quanti === 0 ? 'Seleziona le ricevute da inviare' : multiploSpento ? motivoInvio : undefined}
          >
            Invia selezionate ({selezione.quanti})
          </button>
        </div>
      </div>

      {!caricato ? (
        <div style={styles.loading}>Caricamento...</div>
      ) : (
        <>
          <TableScroll>
            <table style={{ ...styles.table, opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
              <thead>
                <tr>
                  <th style={{ ...styles.th, ...styles.thScelta }}>
                    <input
                      type='checkbox'
                      checked={selezione.tutte}
                      ref={el => { if (el) el.indeterminate = selezione.parziale; }}
                      onChange={selezione.invertiTutti}
                      disabled={ids.length === 0}
                      aria-label='Seleziona tutte le ricevute caricate'
                    />
                  </th>
                  {/* "Intestatario" e non "Socio": con le ricevute libere
                      (spec 013) non tutti gli intestatari sono soci. */}
                  {['Ricevuta', 'Data', 'Intestatario', 'Causale', 'Importo'].map(h => (
                    <th key={h} style={h === 'Importo' ? { ...styles.th, textAlign: 'right' } : styles.th}>{h}</th>
                  ))}
                  <th style={{ ...styles.th, ...styles.thDoc }}>Invio</th>
                </tr>
              </thead>
              <tbody>
                {documenti.map(d => (
                  <tr key={d.id} style={styles.tr}>
                    <td style={{ ...styles.td, ...styles.tdScelta }}>
                      <input
                        type='checkbox'
                        checked={selezione.contiene(d.id)}
                        onChange={() => selezione.inverti(d.id)}
                        aria-label={`Seleziona la ricevuta ${d.anno}_${d.numero} di ${d.intestatario}`}
                      />
                    </td>
                    {/* Il codice È il collegamento al PDF: una colonna in più
                        col solo scarica ripeterebbe lo stesso numero due volte
                        sulla stessa riga. */}
                    <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
                      <ApriRicevuta api={api} documentoId={d.id} anno={d.anno} numero={d.numero} />
                    </td>
                    <td style={styles.td}>{dataIso(d.data_documento)}</td>
                    {/* intestatario e non cognome+nome: è come si chiamava il
                        socio quando la ricevuta è stata consegnata, e il
                        documento deve restare leggibile com'era. */}
                    <td style={styles.td}>
                      {d.intestatario}
                      {/* Chi scorre l'elenco deve sapere che questa persona
                          non la troverà fra i soci. */}
                      {d.socio_id === null && (
                        <>
                          {' '}
                          <Etichetta testo='non socio' colore='#6b21a8' sfondo='#faf5ff' />
                        </>
                      )}
                    </td>
                    <td style={styles.td}>{d.causale}</td>
                    <td style={{ ...styles.td, ...styles.importo }}>{euro(d.importo)}</td>
                    {/* Lo stato dell'ultimo invio e il bottone per (re)inviare. */}
                    <td style={{ ...styles.td, ...styles.tdDoc }}>
                      <StatoInvio invio={d.ultimo_invio} />
                      <BottoneIcona
                        icona={Send}
                        etichetta={`Invia la ricevuta ${d.anno}_${d.numero}`}
                        title={inviabile(d) ? undefined : motivoInvio}
                        onClick={() => setDaInviare(d)}
                        disabled={!inviabile(d)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>

          {documenti.length === 0 && !loading && !errore && (
            <p style={styles.empty}>
              {/* I due casi non vogliono dire la stessa cosa: confonderli fa
                  sospettare un guasto quando è solo un filtro. */}
              {filtriAttivi
                ? 'Nessuna ricevuta corrisponde ai filtri.'
                : 'Nessuna ricevuta emessa.'}
            </p>
          )}

          <CaricaAltri caricati={documenti.length} totale={total} inCaricamento={loadingMore} onCaricaAltri={caricaAltri} />
        </>
      )}

      {daInviare && (
        <ModaleInvio
          api={api}
          documento={daInviare}
          emailConfigurata={emailConfigurata}
          onInviata={invio => aggiornaInvio(daInviare.id, invio)}
          onChiudi={() => setDaInviare(null)}
        />
      )}

      {invioMultiplo && (
        <ModaleInvioMultiplo
          api={api}
          documenti={selezionati}
          emailConfigurata={emailConfigurata}
          onInviata={aggiornaInvio}
          onFine={rimaste => { setInvioMultiplo(false); selezione.imposta(rimaste); }}
        />
      )}

      {perPeriodo && (
        <ModaleScaricaPeriodo
          api={api}
          socioId={socioId}
          nomeSocio={nomeSocio}
          onChiudi={() => setPerPeriodo(false)}
        />
      )}
    </>
  );
}

// =====================================================================
// Scarica per periodo (spec 021)
// =====================================================================

const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

/** Primo e ultimo giorno di un mese, "YYYY-MM-DD". */
function estremiMese(anno: number, mese: number): { da: string; a: string } {
  const mm = String(mese).padStart(2, '0');
  const ultimo = new Date(anno, mese, 0).getDate();
  return { da: `${anno}-${mm}-01`, a: `${anno}-${mm}-${String(ultimo).padStart(2, '0')}` };
}

/**
 * La finestra dell'estrazione rapida: anno e mese (o tutto l'anno), quante
 * ricevute ci sono, Scarica. Segue il filtro per socio dell'elenco: senza
 * socio tutte le ricevute del periodo, con un socio solo le sue (R23). Le date
 * da/a dell'elenco non contano: il periodo è quello scelto qui.
 *
 * Il selettore Anno sta qui e non sopra l'elenco: la spec 015 lo ha scartato
 * negli elenchi, ma qui l'anno è proprio la cosa che si sceglie.
 */
function ModaleScaricaPeriodo({ api, socioId, nomeSocio, onChiudi }: {
  api: Api; socioId: string; nomeSocio: string; onChiudi: () => void;
}) {
  const { anni } = useAnni();
  const corrente = annoCorrente();
  // Dal più recente: è quello che si scarica più spesso.
  const anniScelta = useMemo(() => {
    const elenco = anni.map(x => x.anno);
    if (!elenco.includes(corrente)) elenco.push(corrente);
    return elenco.sort((x, y) => y - x);
  }, [anni, corrente]);

  const [anno, setAnno] = useState(corrente);
  const [mese, setMese] = useState(0); // 0 = tutto l'anno
  const [quante, setQuante] = useState<number | null>(null);
  const [scaricando, setScaricando] = useState(false);
  const [errore, setErrore] = useState('');

  // Quante ricevute ha il periodo: lo stesso elenco di Ricevute emesse, con
  // una riga sola, per il totale. Sul mese per data, come lo zip.
  useEffect(() => {
    let attuale = true;
    setQuante(null);
    const periodo = mese ? estremiMese(anno, mese) : { anno };
    api.getDocumenti({ ...periodo, socio_id: socioId || undefined, limit: 1 })
      .then(r => { if (attuale) setQuante(r.total); })
      .catch(e => { if (attuale) setErrore(messaggioErrore(e)); });
    return () => { attuale = false; };
  }, [anno, mese, socioId]);

  const descrizione = mese ? `${MESI[mese - 1]} ${anno}` : String(anno);

  const scarica = async () => {
    setScaricando(true);
    setErrore('');
    try {
      const criterio: CriterioArchivio = {
        anno,
        ...(mese ? { mese } : {}),
        ...(socioId ? { socio_id: socioId } : {}),
      };
      const { blob, nomeFile } = await api.scaricaArchivio(criterio);
      scaricaBlob(blob, nomeFile);
      onChiudi();
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setScaricando(false);
    }
  };

  // Il bottone si spegne se il periodo non ha ricevute: non è un campo
  // sbagliato, è che non c'è niente da scaricare (lo dice la riga sotto).
  const spento = !quante || scaricando;
  const campi = useControlloForm({ anno: null, mese: null });

  return (
    <Modal
      title='Scarica per periodo'
      width={420}
      onClose={onChiudi}
      onSubmit={e => { e.preventDefault(); if (inviatoDaBottoneDiInvio(e) && !spento) void scarica(); }}
      footer={
        <>
          <BottoneIcona icona={X} etichetta='Annulla' onClick={onChiudi} disabled={scaricando} />
          <button
            type='submit'
            style={{ ...styles.btn, ...(spento ? styles.btnSpento : {}) }}
            disabled={spento}
            aria-busy={scaricando}
          >
            {scaricando ? 'Scaricamento…' : 'Scarica'}
          </button>
        </>
      }
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      <div style={styles.formLibera}>
        <Campo controllo={campi} nome='anno' etichetta='Anno' style={{}}>
          {attributi => (
            <select {...attributi} style={styles.selectPieno} value={anno} onChange={e => setAnno(Number(e.target.value))}>
              {anniScelta.map(x => <option key={x} value={x}>{x}</option>)}
            </select>
          )}
        </Campo>
        <Campo controllo={campi} nome='mese' etichetta='Mese' style={{}}>
          {attributi => (
            <select {...attributi} style={styles.selectPieno} value={mese} onChange={e => setMese(Number(e.target.value))}>
              <option value={0}>Tutto l'anno</option>
              {MESI.map((nome, i) => <option key={nome} value={i + 1}>{nome.charAt(0).toUpperCase() + nome.slice(1)}</option>)}
            </select>
          )}
        </Campo>
        <p style={styles.riepilogo} aria-live='polite'>
          {quante === null
            ? 'Conto le ricevute…'
            : quante === 0
              ? `Nessuna ricevuta in ${descrizione}.`
              : `${quante} ${quante === 1 ? 'ricevuta' : 'ricevute'} in ${descrizione}.`}
        </p>
        <p style={styles.notaLibera}>
          {socioId
            ? `Solo le ricevute di ${nomeSocio}, come nel filtro sopra l'elenco.`
            : 'Tutte le ricevute del periodo, di ogni socio, anche le libere.'}{' '}
          Le date impostate sopra l'elenco non contano. Nello zip, oltre ai PDF, c'è elenco.csv
          con numero, data, intestatario, causale e importo, da aprire con Excel.
        </p>
      </div>
    </Modal>
  );
}

const styles: Record<string, React.CSSProperties> = {
  ...ui,
  title: { margin: '0 0 8px', fontSize: 22, fontWeight: 700 },
  hint: { color: '#666', fontSize: 13, margin: '0 0 20px', maxWidth: 760, lineHeight: 1.5 },
  filterSocio: { width: 260, maxWidth: '100%' },
  importo: { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 600 },
  // Riga fra i filtri e la tabella: a sinistra lo switch, a destra l'azione.
  barraEmissione: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, flexWrap: 'wrap', marginBottom: 12,
  },
  azioni: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  checkboxLabel: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#555', cursor: 'pointer' },
  btnSpento: { background: '#e5e7eb', color: '#9ca3af', cursor: 'not-allowed' },
  btnSecondario: {
    background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: 8,
    padding: '8px 16px', minHeight: 40, cursor: 'pointer', font: 'inherit',
  },
  // Colonna delle caselle: larghezza fissa, così resta allineata fra
  // intestazione e righe e non si allarga col contenuto delle altre.
  thScelta: { width: 44, textAlign: 'center' },
  tdScelta: { width: 44, textAlign: 'center' },
  // Colonna del codice ricevuta: niente larghezza fissa (44px bastavano a
  // un'icona, non a "2026_60") e niente a capo dentro al codice.
  thDoc: { whiteSpace: 'nowrap' },
  tdDoc: { whiteSpace: 'nowrap' },
  campo: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: '#555' },
  riepilogo: { margin: '0 0 12px', fontSize: 14, color: '#374151', lineHeight: 1.5 },
  lettere: { fontSize: 13, color: '#6b7280', fontStyle: 'italic' },
  avvertenza: { margin: '12px 0 0', fontSize: 12, color: '#92400e', lineHeight: 1.5 },
  // Ricevuta libera: su schermo stretto la riga va a capo, con la descrizione
  // a tutta larghezza sotto data e importo.
  formLibera: { display: 'flex', flexDirection: 'column', gap: 14 },
  notaLibera: { margin: 0, fontSize: 12, color: '#6b7280', lineHeight: 1.5 },
  rigaLibera: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  righeLibere: { border: 'none', margin: 0, padding: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 },
  legenda: { padding: 0, marginBottom: 4, fontSize: 13, color: '#555', fontWeight: 500 },
  rigaData: { width: 150, flex: '0 0 150px' },
  rigaDescrizione: { width: 'auto', flex: '1 1 200px', minWidth: 0 },
  rigaImporto: { width: 110, flex: '0 0 110px' },
  piedeRighe: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    gap: 12, flexWrap: 'wrap', color: '#374151', fontSize: 14,
  },
};
