import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { createApiClient, DIMENSIONE_PAGINA, type UltimaRicarica, type TaglioRicarica, type Socio, type Voucher, type Movimento, type Tesseramento } from '../api/client';
import SocioSelect from '../components/SocioSelect';
import { useIsMobile } from '../hooks/useIsMobile';
import { useElencoPaginato } from '../hooks/useElencoPaginato';
import { useOrdinamento } from '../hooks/useOrdinamento';
import { useValoreDifferito } from '../hooks/useValoreDifferito';
import TableScroll from '../components/TableScroll';
import Avviso from '../components/Avviso';
import CaricaAltri from '../components/CaricaAltri';
import ApriRicevuta from '../components/ApriRicevuta';
import IntestazioneOrdinabile from '../components/IntestazioneOrdinabile';
import BottoneIcona from '../components/BottoneIcona';
import { Check, ChevronUp, Eye, HandCoins, List, LoaderCircle, X } from 'lucide-react';
import Etichetta from '../components/Etichetta';
import { euro, dataIso, dataItaliana, oggiIso, leggiImporto } from '../utils/formato';
import Campo from '../components/Campo';
import { useControlloForm, inviatoDaBottoneDiInvio } from '../hooks/useControlloForm';
import Modal from '../components/Modal';
import { MarkdownView } from '../components/MarkdownEditor';
import { theme } from '../theme';
import { config } from '../config';
import { CAMPO_FONT, ui } from '../styles/ui';
import { messaggioErrore } from '../utils/errori';
import { STATI_TESSERAMENTO } from '../utils/tesseramento';
import { useAnni } from '../hooks/useAnni';



interface IncontroDetail {
  id: string;
  socio_id: string;
  data_incontro: string;
  attivita: string;
  costo: number;
  note: string | null;
  note_markdown: boolean;
}



// La colonna Incontro non mostra un testo ma l'azione che apre il dettaglio
// dell'incontro: l'attività è già scritta nella descrizione del movimento
// ("Incontro: {attivita}", vedi incontri.service.ts) e ripeterla accanto
// costava larghezza, critica su schermo stretto. L'icona è l'occhio, come
// Visualizza negli incontri (spec 016).


const ETICHETTA_TIPO: Record<Movimento['tipo'], string> = {
  ricarica: 'Ricarica',
  addebito: 'Addebito',
};

const formVoucherVuoto = { socio_id: '', importaSaldo: false, saldo_iniziale: '' };

/** Valore della voce "Altro importo…" nella select dei tagli: non è un importo. */
const ALTRO_IMPORTO = 'altro';

export default function VouchersPage() {
  const { token, user } = useAuth();
  const api = createApiClient(token);
  const isMobile = useIsMobile();
  // Una ricarica non si data in un anno chiuso (spec 015, R17).
  const { primaDataAperta } = useAnni();
  // Le spiegazioni sulle ricariche rimandano alla pagina Ricevute: senza
  // quel modulo la pagina non esiste, e citarla confonderebbe.
  const inRicevute = config.moduli.ricevute;

  // Su schermo stretto i 16px di padding orizzontale per cella costano 128px
  // sui 375px disponibili — più di un terzo della larghezza spesa in spazio
  // vuoto, che manda la tabella in scroll orizzontale. Non è esprimibile con
  // una media query: questi sono oggetti di stile inline React.
  const cellPad = isMobile
    ? { th: { padding: '10px 8px' }, td: { padding: '10px 8px' } }
    : { th: {}, td: {} };

  // Tutti i soci: solo per l'admin, che ne sceglie uno creando un voucher.
  const [soci, setSoci]                 = useState<Socio[]>([]);
  // Soci che hanno già un voucher: esclusi dalla scelta del nuovo. Letti
  // all'apertura del form, non con la pagina: servono solo lì.
  const [sociConVoucher, setSociConVoucher] = useState<Set<string>>(new Set());
  const [movimenti, setMovimenti]       = useState<Movimento[]>([]);
  // Totale dei movimenti del voucher aperto, non quanti ne sono caricati: un
  // socio ne accumula uno per incontro, quindi il pannello ne mostra un blocco
  // per volta e questo dice se ce ne sono altri.
  const [movimentiTotal, setMovimentiTotal] = useState(0);
  const [loadingMovimenti, setLoadingMovimenti] = useState(false);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState('');

  // Pannello aperto sotto la tabella: movimenti OPPURE ricarica, mai entrambi.
  // Un unico stato invece di due flag indipendenti: l'esclusività è così una
  // proprietà del tipo, non un invariante da mantenere a mano ad ogni handler.
  const [panel, setPanel] = useState<{ voucher: Voucher; mode: 'movimenti' | 'ricarica' } | null>(null);

  // Form nuovo voucher
  const [showVoucherForm, setShowVoucherForm]     = useState(false);
  const [voucherForm, setVoucherForm]             = useState(formVoucherVuoto);

  // Ricarica: solo l'importo. Gli addebiti nascono dagli incontri e dai
  // rinnovi (spec 025) e non si inseriscono a mano (il backend li rifiuta).
  const [importoRicarica, setImportoRicarica] = useState('');
  // Proposta a oggi, modificabile per registrare una ricarica pagata in un
  // altro giorno: è la data con cui compare in movimenti e in Ricevute.
  const [dataRicarica, setDataRicarica] = useState(oggiIso());
  // Configurazione delle ricariche, letta solo dove serve alla modalità attiva
  // (entrambe le API sono riservate all'admin, l'unico che registra ricariche).
  const [tagli, setTagli] = useState<TaglioRicarica[]>([]);
  const [percentuale, setPercentuale] = useState(0);
  // Modalità a tagli, voce "Altro importo…" (spec 013): l'admin scrive il
  // pagato e il valore da accreditare. Il valore copia il pagato finché non lo
  // si modifica a mano, così il caso senza extra resta di un campo solo.
  const [altroImporto, setAltroImporto]     = useState(false);
  const [valoreRicarica, setValoreRicarica] = useState('');
  const [valoreToccato, setValoreToccato]   = useState(false);
  const [saving, setSaving]                   = useState(false);

  // Dettaglio incontro (aperto cliccando il chip "Incontro" su un movimento)
  const [incontroDetail, setIncontroDetail]   = useState<IncontroDetail | null>(null);
  const [loadingIncontro, setLoadingIncontro] = useState(false);

  const [filter, setFilter] = useState('');

  // Scheda socio di chi guarda: individua il proprio voucher, mostrato nella
  // card in cima. Per l'istruttore conta anche per i permessi: riceve i saldi
  // di tutti, ma i movimenti solo del proprio voucher.
  const [mioSocioId, setMioSocioId] = useState<string | null>(null);
  // Il proprio voucher, mostrato nella card (null se non ce l'ha).
  const [mioVoucher, setMioVoucher] = useState<Voucher | null>(null);

  // Ultima ricarica del proprio voucher: chiesta a parte, con una query che
  // legge solo quella riga. Non arriva con l'elenco dei voucher perché
  // servirebbe a questa sola scheda, e lì andrebbe calcolata per ogni riga.
  const [ultimaRicarica, setUltimaRicarica] = useState<UltimaRicarica | null>(null);

  // Il tesseramento più recente di chi guarda, per la card La tua tessera:
  // undefined finché non è noto o se la card non si mostra, null se mai
  // tesserato. Viene dallo storico che il socio può già leggere; lo stato lo
  // calcola il backend, come per l'admin in Tesseramenti.
  const [tessera, setTessera] = useState<Tesseramento | null | undefined>(undefined);

  const caricaMioVoucher = async (socioId: string | null) => {
    const voucher = socioId ? (await api.getVouchers(socioId))[0] ?? null : null;
    setMioVoucher(voucher);
    setUltimaRicarica(voucher ? (await api.getUltimaRicarica(voucher.id)) ?? null : null);
  };

  const load = async () => {
    setLoading(true);
    try {
      const [mio, s] = await Promise.all([
        // 204 = nessuna scheda collegata: arriva come undefined.
        api.getStatoSocio(),
        user?.isAdmin ? api.getSoci() : Promise.resolve([]),
      ]);
      const socioId = mio?.id ?? null;
      setMioSocioId(socioId);
      setSoci(s);
      await Promise.all([
        caricaMioVoucher(socioId),
        socioId && config.moduli.tesseramento
          ? api.getStoricoTesseramenti(socioId).then(rinnovi => setTessera(rinnovi[0] ?? null))
          : Promise.resolve(),
      ]);
    } catch (e) { setError(messaggioErrore(e)); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  // La tabella serve a chi vede i voucher degli altri: admin e istruttore. Un
  // socio riceve solo il proprio, già nella card.
  const mostraTabella = !!user?.isAdmin || !!user?.isIstruttore;

  // Voucher degli altri soci, a pagine: ricerca e ordinamento li applica il
  // backend, che esclude anche il proprio (è nella card). Parte solo dopo aver
  // saputo quale sia il proprio, per non mostrarlo per un attimo in tabella.
  const filtroCercato = useValoreDifferito(filter);
  const { sortKey, sortDir, toggleSort, direzione } = useOrdinamento('socioNome');
  const elenco = useElencoPaginato<Voucher>(
    offset => api.getVouchersPagina({
      q: filtroCercato || undefined, sort: sortKey, dir: sortDir,
      escludi_socio_id: mioSocioId ?? undefined,
      limit: DIMENSIONE_PAGINA, offset,
    }),
    [filtroCercato, sortKey, sortDir, mioSocioId],
    setError,
    mostraTabella && !loading,
  );

  /** Ricarica card e tabella, dopo una modifica ai saldi. */
  const aggiornaSaldi = async () => {
    await caricaMioVoucher(mioSocioId);
    if (mostraTabella) elenco.ricarica();
  };

  const openMovimenti = async (voucher: Voucher) => {
    setPanel({ voucher, mode: 'movimenti' });
    // Riparte sempre dal primo blocco: il pannello può essere già stato aperto
    // su un altro voucher, e i suoi movimenti non c'entrano con questo.
    setMovimenti([]);
    setMovimentiTotal(0);
    try {
      const m = await api.getMovimenti(voucher.id, { limit: DIMENSIONE_PAGINA, offset: 0 });
      setMovimenti(m.data);
      setMovimentiTotal(m.total);
    } catch (e) { setError(messaggioErrore(e)); }
  };

  // Il bottone "Movimenti" apre e chiude: ripremuto sullo stesso voucher
  // chiude il pannello invece di ricaricarlo.
  const movimentiAperti = (voucher: Voucher) =>
    panel?.mode === 'movimenti' && panel.voucher.id === voucher.id;
  const toggleMovimenti = (voucher: Voucher) => {
    if (movimentiAperti(voucher)) setPanel(null);
    else openMovimenti(voucher);
  };

  const caricaAltriMovimenti = async () => {
    if (panel?.mode !== 'movimenti') return;
    setLoadingMovimenti(true);
    try {
      const m = await api.getMovimenti(panel.voucher.id, {
        limit: DIMENSIONE_PAGINA,
        offset: movimenti.length,
      });
      setMovimenti(prev => [...prev, ...m.data]);
      setMovimentiTotal(m.total);
    } catch (e) { setError(messaggioErrore(e)); }
    finally { setLoadingMovimenti(false); }
  };

  const openIncontroDetail = async (incontroId: string) => {
    setLoadingIncontro(true);
    try {
      setIncontroDetail(await api.getIncontro(incontroId));
    } catch (e) { setError(messaggioErrore(e)); }
    finally { setLoadingIncontro(false); }
  };

  // Non carica i movimenti: il pannello di ricarica non li mostra, quindi la
  // chiamata sarebbe sprecata (vengono caricati quando si apre "Movimenti").
  const openRicarica = (voucher: Voucher) => {
    setImportoRicarica('');
    setAltroImporto(false);
    setValoreRicarica('');
    setValoreToccato(false);
    setDataRicarica(oggiIso());
    controlloRicarica.azzera();
    setPanel({ voucher, mode: 'ricarica' });
  };

  // Tagli e percentuale: caricati una volta sola all'apertura della pagina, e
  // solo nella modalità che li usa. Un errore qui non blocca la pagina — la
  // ricarica resta possibile, è il backend a validarla comunque.
  useEffect(() => {
    if (!user?.isAdmin) return;
    if (config.modalitaRicarica === 'map') {
      api.getTagliRicarica().then(setTagli).catch(() => setTagli([]));
    }
    if (config.modalitaRicarica === 'percentage') {
      api.getImpostazioni()
        .then(imp => setPercentuale(Number(imp.percentuale_ricarica)))
        .catch(() => setPercentuale(0));
    }
  }, [user?.isAdmin]);

  /** Nominativo del socio di un voucher: dalla riga se c'è, altrimenti dall'elenco soci. */
  const socioLabel = (voucher: Voucher) => {
    if (voucher.cognome || voucher.nome) return `${voucher.cognome ?? ''} ${voucher.nome ?? ''}`.trim();
    const s = soci.find(x => x.id === voucher.socio_id);
    return s ? `${s.cognome} ${s.nome}` : '';
  };

  // Il proprio voucher sta in una card a sé, sopra la tabella, per chiunque
  // abbia una scheda socio collegata — admin compresi, che sono anche soci.
  // Per istruttori e soci è inoltre l'unico di cui si possono aprire i
  // movimenti. La card compare a tutti tranne all'admin senza scheda socio:
  // per lui "Non hai un voucher" non direbbe nulla, non essendo un socio.
  const mostraCard = !user?.isAdmin || !!mioSocioId;
  // Accanto, la propria tessera: serve una scheda socio e il modulo attivo.
  const mostraTessera = mostraCard && tessera !== undefined;

  const apriNuovoVoucher = async () => {
    setVoucherForm(formVoucherVuoto);
    controlloVoucher.azzera();
    setShowVoucherForm(true);
    try {
      const tutti = await api.getVouchers();
      setSociConVoucher(new Set(tutti.map(v => v.socio_id)));
    } catch (e) { setError(messaggioErrore(e)); }
  };

  // Controllo dei campi all'invio (spec 022, R26–R27).
  const saldoImportato = leggiImporto(voucherForm.saldo_iniziale);
  const controlloVoucher = useControlloForm({
    socio: !voucherForm.socio_id ? 'Scegli il socio.' : null,
    saldo: !voucherForm.importaSaldo || saldoImportato !== null ? null
      : voucherForm.saldo_iniziale.trim() === '' ? 'Scrivi il saldo da importare.'
      : 'Scrivi un importo come 12,50, con al più due decimali.',
  });

  const inviaVoucher = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || saving || !controlloVoucher.valido()) return;
    void saveVoucher();
  };

  const saveVoucher = async () => {
    setSaving(true);
    try {
      const importato = voucherForm.importaSaldo && (saldoImportato ?? 0) > 0;
      // Il voucher nasce senza credito acquistato: quello si registra con una
      // ricarica, l'unica voce che finisce in Ricevute. Il saldo importato
      // parte solo se l'admin ha scelto esplicitamente di importarlo.
      const nuovo = await api.createVoucher({
        socio_id: voucherForm.socio_id,
        saldo_iniziale: importato ? saldoImportato ?? 0 : 0,
      });
      setShowVoucherForm(false);
      await aggiornaSaldi();
      // Voucher nuovo: il passo successivo è registrare il credito acquistato,
      // quindi si apre subito la ricarica. Con un saldo importato il voucher
      // è già pronto all'uso e non serve.
      if (!importato) openRicarica(nuovo);
    } catch (e) { setError(messaggioErrore(e)); }
    finally { setSaving(false); }
  };

  // In modalità a tagli si scrive il valore quando si sceglie "Altro
  // importo…", oppure sempre se non ci sono tagli: senza, la select sarebbe
  // vuota e la ricarica impossibile.
  const conValore = config.modalitaRicarica === 'map' && (altroImporto || tagli.length === 0);
  const pagatoRicarica = leggiImporto(importoRicarica) ?? 0;
  const valoreScritto = leggiImporto(valoreRicarica) ?? 0;
  const valoreTroppoBasso = conValore && valoreScritto > 0 && pagatoRicarica > 0 && valoreScritto < pagatoRicarica;

  // Messaggio per un importo da scrivere maggiore di zero; null se va bene.
  const erroreImporto = (testo: string, vuoto: string): string | null => {
    const letto = leggiImporto(testo);
    if (letto === null) return testo.trim() === '' ? vuoto : 'Scrivi un importo come 12,50, con al più due decimali.';
    return letto > 0 ? null : "L'importo deve essere maggiore di zero.";
  };
  const conTagli = config.modalitaRicarica === 'map' && tagli.length > 0 && !altroImporto;
  const controlloRicarica = useControlloForm({
    data: !dataRicarica ? 'Scegli la data della ricarica.'
      : primaDataAperta && dataRicarica < primaDataAperta ? `L'anno di questa data è chiuso: scegli una data dal ${dataItaliana(primaDataAperta)}.`
      : null,
    taglio: conTagli && !importoRicarica ? 'Scegli un taglio.' : null,
    importo: conTagli ? null : erroreImporto(importoRicarica, "Scrivi l'importo pagato."),
    valore: !conValore ? null
      : erroreImporto(valoreRicarica, 'Scrivi il valore da accreditare.')
        ?? (valoreTroppoBasso ? "Il valore accreditato non può essere inferiore all'importo pagato." : null),
  });

  const inviaRicarica = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || saving || !controlloRicarica.valido()) return;
    void saveRicarica();
  };
  // Il taglio con lo stesso importo, se c'è: con "Altro importo…" non si
  // applica, ma va detto, perché chi l'ha scelto per sbaglio se ne accorga.
  const taglioCoincidente = conValore ? tagli.find(t => Number(t.importo) === pagatoRicarica) : undefined;

  const cambiaPagato = (valore: string) => {
    setImportoRicarica(valore);
    if (conValore && !valoreToccato) setValoreRicarica(valore);
  };

  const scegliTaglio = (valore: string) => {
    if (valore === ALTRO_IMPORTO) {
      setAltroImporto(true);
      setImportoRicarica('');
      setValoreRicarica('');
      setValoreToccato(false);
      return;
    }
    setAltroImporto(false);
    setImportoRicarica(valore);
  };

  /**
   * Quanto finirà sul voucher, mostrato sotto il campo prima di salvare.
   * È solo un'anteprima: il valore vero lo ricalcola il backend dalla stessa
   * configurazione, e non viene mai inviato da qui.
   * null quando non c'è niente da anticipare (modalità free, importo vuoto, o
   * percentuale non configurata).
   */
  const valoreAccreditato = (() => {
    const pagato = leggiImporto(importoRicarica) ?? 0;
    if (config.modalitaRicarica !== 'percentage' || !(pagato > 0) || !(percentuale > 0)) return null;
    return Math.round(pagato * (1 + percentuale / 100) * 100) / 100;
  })();

  const saveRicarica = async () => {
    if (panel?.mode !== 'ricarica') return;
    const voucher = panel.voucher;
    setSaving(true);
    try {
      // Descrizione fissa: identifica la voce nell'elenco movimenti e in
      // Ricevute.
      await api.createMovimento(voucher.id, {
        tipo: 'ricarica',
        importo: pagatoRicarica,
        data_movimento: dataRicarica,
        descrizione: 'Ricarica voucher',
        // Solo con "Altro importo…": nelle altre strade il valore lo calcola
        // il backend dalla configurazione, e un valore inviato sarebbe un 400.
        ...(conValore ? { valore: valoreScritto } : {}),
      });
      // Aggiorna i saldi e passa ai movimenti: il pannello resta uno solo, e
      // la ricarica appena inserita è subito visibile.
      const [aggiornato] = await api.getVouchers(voucher.socio_id);
      await aggiornaSaldi();
      await openMovimenti({ ...voucher, ...aggiornato });
    } catch (e) { setError(messaggioErrore(e)); }
    finally { setSaving(false); }
  };

  if (loading) return <div style={styles.loading}>Caricamento...</div>;

  // I pannelli (movimenti, ricarica) compaiono vicino a ciò da cui si aprono:
  // sotto la card se riguardano il proprio voucher, sotto la tabella se
  // riguardano quello di un altro socio.
  const pannelloSulMio = !!mioVoucher && panel?.voucher.id === mioVoucher.id;
  // Sul proprio voucher il pannello non è una card a sé ma una sezione della
  // card "Il tuo voucher", che si allunga per contenerlo. Il nome del socio
  // nel titolo lì sarebbe superfluo: è la propria card.
  // Con la tessera accanto (sopra MOBILE_BREAKPOINT) il pannello del proprio
  // voucher esce dalla card e si apre sotto le due card, a tutta larghezza,
  // unito alla card del voucher in un contorno a "L rovesciata" (spec 020):
  // dentro la sola colonna di sinistra la tabella dei movimenti era stretta e
  // a destra restava un vuoto.
  const cardAffiancate = mostraTessera && !isMobile;
  const pannelloSottoLeCard = cardAffiancate && pannelloSulMio && !!panel;
  const stilePannello = pannelloSottoLeCard
    ? styles.pannelloUnito
    : pannelloSulMio ? styles.sezioneInCard : styles.movPanel;
  const titoloPannello = (azione: string, voucher: Voucher) =>
    pannelloSulMio ? azione : `${azione} - ${socioLabel(voucher)}`;

  // Ricarica — pannello a sé: nessuna tabella movimenti sotto.
  const pannelloRicarica = panel?.mode === 'ricarica' && (
    <form noValidate onSubmit={inviaRicarica} aria-labelledby='titolo-ricarica' style={stilePannello}>
      <div style={styles.movHeader}>
        <h2 id='titolo-ricarica' style={styles.movTitle}>{titoloPannello('Ricarica', panel.voucher)}</h2>
      </div>
      <p style={styles.hint}>
        Credito acquistato dal socio: aumenta il saldo{inRicevute && ' e compare in Ricevute'}. Gli addebiti
        nascono dagli incontri registrati{config.moduli.tesseramento && ' e dai rinnovi del tesseramento'} e non si inseriscono qui.
        {config.modalitaRicarica !== 'free' && inRicevute &&
          ' In Ricevute compare l\'importo pagato, non il valore accreditato.'}
      </p>
      <Campo controllo={controlloRicarica} nome='data' etichetta='Data' obbligatorio>
        {attributi => <input {...attributi} type='date' style={styles.input} value={dataRicarica} min={primaDataAperta} onChange={e => setDataRicarica(e.target.value)} />}
      </Campo>
      {/* In modalità "map" l'importo si sceglie fra i tagli configurati
          dall'admin; l'ultima voce, "Altro importo…", apre il pagato e il
          valore da accreditare (spec 013). */}
      {config.modalitaRicarica === 'map' ? (
        <>
          {tagli.length > 0 ? (
            <Campo controllo={controlloRicarica} nome='taglio' etichetta='Ricarica' obbligatorio={!altroImporto}>
              {attributi => (
              <select
                {...attributi}
                style={styles.selectPieno}
                value={altroImporto ? ALTRO_IMPORTO : importoRicarica}
                onChange={e => scegliTaglio(e.target.value)}
              >
                <option value=''>Scegli un taglio...</option>
                {tagli.map(t => (
                  <option key={t.id} value={String(t.importo)}>
                    {euro(t.importo)} → {euro(t.valore)} sul voucher
                  </option>
                ))}
                <option value={ALTRO_IMPORTO}>Altro importo…</option>
              </select>
              )}
            </Campo>
          ) : (
            // Non più un errore: la ricarica si registra lo stesso, con il
            // valore indicato. Resta scritto perché chi ha attivato i tagli se
            // li aspetta.
            <p style={styles.notaSenzaTagli}>
              Nessun taglio configurato: indica tu quanto accreditare. I tagli si impostano nelle
              Impostazioni, card Ricariche.
            </p>
          )}
          {conValore && (
            <div style={styles.field}>
              <div style={styles.campiAffiancati}>
                <Campo controllo={controlloRicarica} nome='importo' etichetta='Importo pagato (€)' obbligatorio style={styles.campoAffiancato}>
                  {attributi => (
                    <input
                      {...attributi} type='text' inputMode='decimal' autoComplete='off' placeholder='es. 50,00'
                      style={styles.input} value={importoRicarica} onChange={e => cambiaPagato(e.target.value)}
                    />
                  )}
                </Campo>
                <Campo controllo={controlloRicarica} nome='valore' etichetta='Valore accreditato (€)' obbligatorio style={styles.campoAffiancato}>
                  {attributi => (
                    <input
                      {...attributi} type='text' inputMode='decimal' autoComplete='off' placeholder='es. 55,00'
                      style={styles.input} value={valoreRicarica}
                      onChange={e => { setValoreRicarica(e.target.value); setValoreToccato(true); }}
                    />
                  )}
                </Campo>
              </div>
              {!valoreTroppoBasso && pagatoRicarica > 0 && valoreScritto > 0 && (
                <p style={styles.hintCampo}>
                  Il socio paga <strong>{euro(pagatoRicarica)}</strong>, sul voucher vanno{' '}
                  <strong>{euro(valoreScritto)}</strong>.
                  {taglioCoincidente && (
                    <> Il taglio da {euro(taglioCoincidente.importo)} accrediterebbe {euro(taglioCoincidente.valore)}.</>
                  )}
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <Campo
          controllo={controlloRicarica} nome='importo' etichetta='Importo pagato (€)' obbligatorio
          sotto={valoreAccreditato !== null && (
            <p style={styles.hintCampo}>
              Sul voucher verranno accreditati <strong>{euro(valoreAccreditato)}</strong>.
            </p>
          )}
        >
          {attributi => (
            <input
              {...attributi} type='text' inputMode='decimal' autoComplete='off' placeholder='es. 50,00'
              style={styles.input} value={importoRicarica} onChange={e => setImportoRicarica(e.target.value)}
            />
          )}
        </Campo>
      )}
      <div style={styles.formActions}>
        <BottoneIcona icona={X} etichetta='Annulla' onClick={() => setPanel(null)} />
        <BottoneIcona
          icona={saving ? LoaderCircle : Check}
          variante='primario'
          etichetta={saving ? 'Salvataggio in corso' : 'Salva la ricarica'}
          invia
          disabled={saving}
          inCorso={saving}
        />
      </div>
    </form>
  );

  // Dettaglio movimenti — pannello a sé: nessun bottone "Ricarica".
  const pannelloMovimenti = panel?.mode === 'movimenti' && (
    <div style={stilePannello}>
      <div style={styles.movHeader}>
        <h2 style={styles.movTitle}>{titoloPannello('Movimenti', panel.voucher)}</h2>
      </div>

      <TableScroll>
        <table style={styles.table}>
          <thead>
            <tr>
              {['Data', 'Tipo', 'Importo', 'Descrizione', 'Dettagli'].map(h => <th key={h} style={{ ...styles.th, ...cellPad.th }}>{h}</th>)}
              {/* Colonna delle ricevute: c'è solo col modulo attivo, e resta
                  vuota su addebiti, rettifiche e ricariche marcate emesse prima
                  che l'applicazione producesse documenti. */}
              {inRicevute && <th style={{ ...styles.th, ...cellPad.th }}>Ricevuta</th>}
            </tr>
          </thead>
          <tbody>
            {movimenti.map(m => (
              <tr key={m.id} style={styles.tr}>
                <td style={{ ...styles.td, ...cellPad.td }}>{dataIso(m.data_movimento)}</td>
                <td style={{ ...styles.td, ...cellPad.td }}>{ETICHETTA_TIPO[m.tipo] ?? '—'}</td>
                {/* Ricarica con valore extra: la cifra principale è la quota
                    realmente pagata dal socio — quella che compare in
                    Ricevute — e il credito accreditato, più alto, sta
                    sotto. Senza `importo_pagato` i due valori coincidono e la
                    riga aggiuntiva non serve. */}
                <td style={{ ...styles.td, ...cellPad.td, fontWeight: 600, color: m.importo >= 0 ? theme.success : theme.danger }}>
                  {m.importo >= 0 ? '+' : ''}{euro(m.importo_pagato ?? m.importo)}
                  {m.importo_pagato != null && (
                    <div style={styles.pagato}>Ricarica effettiva: {euro(m.importo)}</div>
                  )}
                </td>
                <td style={{ ...styles.td, ...cellPad.td }}>{m.descrizione ?? '—'}</td>
                {/* Ricarica o addebito di un rinnovo (spec 025, R17): nessun
                    incontro da aprire, cella vuota. La descrizione dice già
                    numero di tessera e scadenza. */}
                <td style={{ ...styles.td, ...cellPad.td }}>
                  {m.incontro_id && (
                    <BottoneIcona icona={Eye} etichetta='Dettaglio incontro' onClick={() => openIncontroDetail(m.incontro_id!)} />
                  )}
                </td>
                {inRicevute && (
                  <td style={{ ...styles.td, ...cellPad.td, whiteSpace: 'nowrap' }}>
                    <ApriRicevuta
                      api={api}
                      documentoId={m.documento_id}
                      anno={m.documento_anno}
                      numero={m.documento_numero}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      {movimenti.length === 0 && <p style={styles.empty}>Nessun movimento.</p>}
      <CaricaAltri caricati={movimenti.length} totale={movimentiTotal} inCaricamento={loadingMovimenti} onCaricaAltri={caricaAltriMovimenti} />
    </div>
  );

  return (
    <div style={{ ...styles.page, ...(isMobile ? { padding: 16 } : {}) }}>
      <div style={styles.header}>
        <h1 style={styles.title}>Voucher prepagati</h1>
        {user?.isAdmin && <button style={styles.btn} onClick={apriNuovoVoucher}>+ Nuovo voucher</button>}
      </div>
      {error && <Avviso tipo='errore' messaggio={error} onChiudi={() => setError('')} />}

      {showVoucherForm && (
        <form noValidate onSubmit={inviaVoucher} aria-labelledby='titolo-nuovo-voucher' style={styles.formCard}>
          <h2 id='titolo-nuovo-voucher' style={styles.formTitle}>Nuovo voucher</h2>
          <Campo controllo={controlloVoucher} nome='socio' etichetta='Socio' obbligatorio>
            {attributi => (
              <SocioSelect
                {...attributi}
                soci={soci.filter(s => !sociConVoucher.has(s.id))}
                value={voucherForm.socio_id}
                onChange={id => setVoucherForm({ ...voucherForm, socio_id: id })}
                placeholder='Cerca socio senza voucher...'
              />
            )}
          </Campo>
          <p style={styles.hintCampo}>
            Il voucher nasce senza credito. L'importo acquistato dal socio si registra subito dopo con una
            ricarica{inRicevute && ', che compare in Ricevute'}.
          </p>
          {/* Il saldo importato è dietro una spunta di proposito: serve solo a
              portare in Clubby voucher venduti prima, e un campo sempre
              visibile verrebbe scambiato per l'importo acquistato. */}
          <div style={styles.field}>
            <label style={styles.checkboxLabel}>
              <input
                type='checkbox'
                checked={voucherForm.importaSaldo}
                onChange={e => setVoucherForm({ ...voucherForm, importaSaldo: e.target.checked, saldo_iniziale: '' })}
              />
              Importa il saldo di un voucher già esistente
            </label>
            {voucherForm.importaSaldo && (
              <div style={styles.importaSaldo}>
                <p style={styles.avvisoImport}>
                  Solo per la configurazione iniziale del sistema: porta in Clubby il credito residuo di un
                  voucher venduto prima di usarlo. <strong>Non corrisponde a una ricarica</strong>
                  {inRicevute && ' e non compare in Ricevute'}. Per un voucher nuovo lascia la spunta
                  disattivata e registra il credito acquistato con una ricarica.
                </p>
                <Campo controllo={controlloVoucher} nome='saldo' etichetta='Saldo importato (€)' obbligatorio style={{}}>
                  {attributi => (
                    <input
                      {...attributi} type='text' inputMode='decimal' autoComplete='off' placeholder='es. 35,00'
                      style={styles.input} value={voucherForm.saldo_iniziale}
                      onChange={e => setVoucherForm({ ...voucherForm, saldo_iniziale: e.target.value })}
                    />
                  )}
                </Campo>
              </div>
            )}
          </div>
          <div style={styles.formActions}>
            <BottoneIcona icona={X} etichetta='Annulla' onClick={() => setShowVoucherForm(false)} />
            <BottoneIcona
              icona={saving ? LoaderCircle : Check}
              variante='primario'
              etichetta={saving ? 'Salvataggio in corso' : 'Salva il voucher'}
              invia
              disabled={saving}
              inCorso={saving}
            />
          </div>
        </form>
      )}

      {/* Il proprio voucher e, a destra, la propria tessera, in due colonne di
          uguale larghezza e uguale altezza: le celle di una riga di grid si
          allungano da sole all'altezza della più alta (spec 020). Su schermo
          stretto vanno su due righe, con la tessera sopra. */}
      {mostraCard && (
        <div style={isMobile ? styles.cardSocioColonna : { ...styles.cardSocioGriglia, gridTemplateColumns: mostraTessera ? '1fr 1fr' : '1fr' }}>
        {mostraTessera && (
          <div style={{ ...styles.mioVoucher, ...styles.cardTessera, ...(isMobile ? {} : { gridColumn: 2, gridRow: 1, minWidth: 0 }) }}>
            <div style={styles.cardTesseraTitolo}>
              <h2 style={styles.movTitle}>La tua tessera</h2>
              <Etichetta
                testo={STATI_TESSERAMENTO[tessera?.stato ?? 'mai'].etichetta}
                colore={STATI_TESSERAMENTO[tessera?.stato ?? 'mai'].colore}
                sfondo={STATI_TESSERAMENTO[tessera?.stato ?? 'mai'].sfondo}
              />
            </div>
            {tessera ? (
              // Il numero su una riga, le due date sotto: in una card stretta tre
              // valori affiancati andrebbero a capo in modo irregolare.
              <div style={styles.tesseraDati}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={styles.mioVoucherEtichetta}>Numero</div>
                  <div style={styles.numeroTessera}>{tessera.numero_tessera ?? '—'}</div>
                </div>
                <div>
                  <div style={styles.mioVoucherEtichetta}>Scadenza</div>
                  <div>{dataIso(tessera.scadenza)}</div>
                </div>
                <div>
                  <div style={styles.mioVoucherEtichetta}>Ultimo rinnovo</div>
                  <div>{dataIso(tessera.data_rinnovo)}</div>
                </div>
              </div>
            ) : (
              <p style={styles.hint}>Non risulta nessun tesseramento a tuo nome.</p>
            )}
          </div>
        )}
        <div style={{
          ...styles.mioVoucher, marginBottom: 0, minWidth: 0,
          ...(isMobile ? {} : { gridColumn: 1, gridRow: 1 }),
          ...(pannelloSottoLeCard ? styles.mioVoucherUnito : {}),
        }}>
          <h2 style={styles.movTitle}>Il tuo voucher</h2>
          {mioVoucher ? (
            <div style={styles.mioVoucherCorpo}>
              <div style={styles.mioVoucherDati}>
                <div>
                  <div style={styles.mioVoucherEtichetta}>Saldo residuo</div>
                  <div style={{ ...styles.mioVoucherSaldo, color: Number(mioVoucher.saldo_residuo) > 0 ? theme.success : theme.danger }}>
                    {euro(mioVoucher.saldo_residuo)}
                  </div>
                </div>
                <div>
                  <div style={styles.mioVoucherEtichetta}>Attivo dal</div>
                  <div>{dataIso(mioVoucher.data_creazione)}</div>
                </div>
                <div>
                  <div style={styles.mioVoucherEtichetta}>Ultima ricarica</div>
                  <div>
                    {ultimaRicarica
                      ? `${dataIso(ultimaRicarica.data_movimento)} · ${euro(ultimaRicarica.importo)}`
                      : '---'}
                  </div>
                </div>
              </div>
              <div>
                <BottoneIcona
                  icona={movimentiAperti(mioVoucher) ? ChevronUp : List}
                  etichetta={movimentiAperti(mioVoucher) ? 'Nascondi i movimenti' : 'Mostra i tuoi movimenti'}
                  onClick={() => toggleMovimenti(mioVoucher)}
                  ariaExpanded={movimentiAperti(mioVoucher)}
                />
                {user?.isAdmin && (
                  <BottoneIcona icona={HandCoins} etichetta='Ricarica il tuo voucher' onClick={() => openRicarica(mioVoucher)} />
                )}
              </div>
            </div>
          ) : (
            <p style={styles.hint}>Non hai un voucher attivo.</p>
          )}
          {pannelloSulMio && !pannelloSottoLeCard && pannelloRicarica}
          {pannelloSulMio && !pannelloSottoLeCard && pannelloMovimenti}
        </div>
        {pannelloSottoLeCard && pannelloRicarica}
        {pannelloSottoLeCard && pannelloMovimenti}
        </div>
      )}

      {/* Admin e istruttore vedono i voucher di tutti i soci; un socio solo
          il proprio, già nella card qui sopra. */}
      {mostraTabella && (
        <search style={styles.filterRow}>
          <input
            type='search'
            style={styles.filterInput}
            aria-label='Cerca voucher per socio'
            autoCorrect='off' autoCapitalize='off' spellCheck={false}
            placeholder='Cerca per socio...'
            value={filter}
            onChange={e => setFilter(e.target.value)}
          />
        </search>
      )}

      <div style={styles.grid}>
        {/* Voucher degli altri soci: il proprio è nella card qui sopra */}
        {mostraTabella && <div>
          <TableScroll>
            <table style={{ ...styles.table, opacity: elenco.loading ? 0.55 : 1 }} aria-busy={elenco.loading}>
              <thead>
                <tr>
                  {([
                    ['socioNome', 'Socio'], ['data_creazione', 'Data'], ['saldo_iniziale', 'Iniziale'],
                    ['saldo_residuo', 'Residuo'],
                  ] as const).map(([key, label]) => (
                    <IntestazioneOrdinabile key={key} etichetta={label} direzione={direzione(key)} onOrdina={() => toggleSort(key)} style={cellPad.th} />
                  ))}
                  <th style={{ ...styles.th, ...cellPad.th }}>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {elenco.righe.map(b => (
                  <tr key={b.id} style={{ ...styles.tr, ...(panel?.voucher.id === b.id ? styles.trSelected : {}) }}>
                    <td style={{ ...styles.td, ...cellPad.td }}>{socioLabel(b)}</td>
                    <td style={{ ...styles.td, ...cellPad.td }}>{dataIso(b.data_creazione)}</td>
                    <td style={{ ...styles.td, ...cellPad.td }}>{euro(b.saldo_iniziale)}</td>
                    <td style={{ ...styles.td, ...cellPad.td, fontWeight: 600, color: Number(b.saldo_residuo) > 0 ? theme.success : theme.danger }}>
                      {euro(b.saldo_residuo)}
                    </td>
                    <td style={{ ...styles.td, ...cellPad.td }}>
                      {/* In tabella, per chi non è admin, ci sono solo voucher
                          altrui: saldi visibili, movimenti no. */}
                      {user?.isAdmin && (
                        <>
                          <BottoneIcona
                            icona={movimentiAperti(b) ? ChevronUp : List}
                            etichetta={movimentiAperti(b) ? 'Nascondi i movimenti' : `Mostra i movimenti di ${socioLabel(b)}`}
                            onClick={() => toggleMovimenti(b)}
                            ariaExpanded={movimentiAperti(b)}
                          />
                          <BottoneIcona icona={HandCoins} etichetta={`Ricarica il voucher di ${socioLabel(b)}`} onClick={() => openRicarica(b)} />
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {elenco.righe.length === 0 && !elenco.loading && (
            <p style={styles.empty}>{filter ? 'Nessun voucher corrisponde alla ricerca.' : 'Nessun voucher presente.'}</p>
          )}
          <CaricaAltri caricati={elenco.righe.length} totale={elenco.totale} inCaricamento={elenco.loadingMore} onCaricaAltri={elenco.caricaAltri} />
        </div>}

        {!pannelloSulMio && pannelloRicarica}
        {!pannelloSulMio && pannelloMovimenti}
      </div>

      {(loadingIncontro || incontroDetail) && (
        <Modal
          title={loadingIncontro ? undefined : 'Dettaglio incontro'}
          onClose={() => setIncontroDetail(null)}
          conChiudi
        >
          {loadingIncontro ? (
            <p>Caricamento...</p>
          ) : incontroDetail && (
            <>
              <div style={styles.detailRow}><span style={styles.detailLabel}>Socio</span><span>{panel ? socioLabel(panel.voucher) : ''}</span></div>
              <div style={styles.detailRow}><span style={styles.detailLabel}>Data</span><span>{dataItaliana(incontroDetail.data_incontro)}</span></div>
              <div style={styles.detailRow}><span style={styles.detailLabel}>Attività</span><span>{incontroDetail.attivita}</span></div>
              <div style={styles.detailRow}><span style={styles.detailLabel}>Costo</span><span>{euro(incontroDetail.costo)}</span></div>
              {/* Una nota non sta sulla stessa riga dell'etichetta: va
                  impaginata sotto, altrimenti si vedrebbe la sintassi Markdown
                  grezza schiacciata a destra, e un testo semplice andrebbe a
                  capo dove capita. Il testo semplice conserva gli a capo
                  (pre-wrap) come nella pagina Incontri: senza, l'HTML li
                  collassa e una nota scritta a elenco diventa un blocco unico. */}
              {incontroDetail.note?.trim() ? (
                <div style={styles.detailBlock}>
                  <span style={styles.detailLabel}>Note</span>
                  {incontroDetail.note_markdown
                    ? <MarkdownView markdown={incontroDetail.note} />
                    : <div style={styles.notaTesto}>{incontroDetail.note}</div>}
                </div>
              ) : (
                <div style={styles.detailRow}><span style={styles.detailLabel}>Note</span><span>—</span></div>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

// Spessore del bordo della card del voucher e spazio fra le card: il contorno a
// "L rovesciata" della spec 020 si regge su questi due numeri (la card scende
// di SPAZIO_CARD + BORDO_CARD sopra il pannello), quindi stanno in un posto solo.
const BORDO_CARD = 2;
const SPAZIO_CARD = 16;

const styles: Record<string, React.CSSProperties> = {
  ...ui,
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  title: { margin: 0, fontSize: 22, fontWeight: 700 },
  formTitle: { margin: '0 0 16px', fontSize: 16, fontWeight: 700 },
  hint: { fontSize: 13, color: '#666', marginTop: 0, marginBottom: 16 },
  hintCampo: { fontSize: 12, color: '#666', margin: '6px 0 0' },
  // Al posto della select dei tagli: sta sopra i campi, e senza spazio sotto
  // si attaccherebbe all'etichetta "Importo pagato".
  notaSenzaTagli: { fontSize: 12, color: '#666', margin: '0 0 14px' },
  // Pagato e valore accreditato affiancati; su schermo stretto vanno a capo.
  campiAffiancati: { display: 'flex', gap: 12, flexWrap: 'wrap' },
  campoAffiancato: { flex: '1 1 160px', minWidth: 0 },
  // Sotto l'importo di una ricarica con extra: peso e colore normali, perché
  // la colonna mostra come cifra principale quanto è stato pagato, e questo è
  // il valore effettivamente accreditato sul voucher.
  pagato: { fontSize: 11, color: '#666', fontWeight: 400, marginTop: 2 },
  checkboxLabel: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#333', cursor: 'pointer' },
  importaSaldo: { marginTop: 10, paddingLeft: 12, borderLeft: '3px solid #fcd34d' },
  avvisoImport: { fontSize: 13, color: '#78350f', background: '#fffbeb', padding: '8px 12px', borderRadius: 6, margin: '0 0 10px', lineHeight: 1.5 },
  detailRow: { display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f1f5f9', fontSize: 14 },
  detailBlock: { display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 0', fontSize: 14 },
  // Come in ElencoIncontri: gli a capo scritti nella nota vanno conservati.
  notaTesto: { whiteSpace: 'pre-wrap', fontSize: 14, color: '#333', lineHeight: 1.5 },
  detailLabel: { color: '#666', fontWeight: 500 },
  filterRow: { display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' },
  filterSelect: { padding: '8px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: CAMPO_FONT, background: '#fff' },
  grid: { display: 'flex', flexDirection: 'column', gap: 32 },
  tr: { borderBottom: '1px solid #f1f5f9', cursor: 'pointer' },
  trSelected: { background: '#eff6ff' },
  movPanel: { background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 12px rgba(0,0,0,0.06)' },
  movHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  movTitle: { margin: 0, fontSize: 16, fontWeight: 700 },
  mioVoucher: {
    background: '#fff', borderRadius: 12, padding: 20, marginBottom: 24,
    boxShadow: '0 2px 12px rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column', gap: 12,
    // Bordo sempre visibile: distingue la card del proprio voucher dal resto
    // della pagina, a pannello aperto o chiuso.
    border: `${BORDO_CARD}px solid #bfdbfe`,
  },
  // Movimenti e ricarica del proprio voucher, dentro la sua card.
  sezioneInCard: { borderTop: '1px solid #e5e7eb', paddingTop: 16 },
  // Card del voucher con il pannello aperto sotto le due card (spec 020): senza
  // bordo inferiore, scende nello spazio fra le righe della grid e copre il
  // bordo superiore del pannello nel tratto della colonna di sinistra. Il
  // padding in più compensa il margine negativo, così la riga resta alta come
  // a pannello chiuso e la tessera non si accorcia. L'ombra è tagliata in
  // basso: cadrebbe sul pannello come una riga grigia.
  mioVoucherUnito: {
    borderBottom: 'none',
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    marginBottom: -(SPAZIO_CARD + BORDO_CARD),
    paddingBottom: 20 + SPAZIO_CARD + BORDO_CARD,
    position: 'relative',
    zIndex: 1,
    clipPath: 'inset(-20px -20px 0 -20px)',
  },
  // Il pannello unito alla card del voucher: stesso bordo, a tutta larghezza;
  // l'angolo in alto a sinistra è dove continua la card, quindi è vivo.
  pannelloUnito: {
    gridColumn: '1 / -1',
    gridRow: 2,
    background: '#fff',
    border: `${BORDO_CARD}px solid #bfdbfe`,
    borderRadius: 12,
    borderTopLeftRadius: 0,
    padding: '0 20px 20px',
    boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
    minWidth: 0,
  },
  mioVoucherCorpo: { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' },
  mioVoucherDati: { display: 'flex', gap: 32, flexWrap: 'wrap', fontSize: 14 },
  mioVoucherEtichetta: { fontSize: 12, color: '#666', marginBottom: 4 },
  mioVoucherSaldo: { fontSize: 24, fontWeight: 700 },
  // Voucher e tessera del socio: affiancati, o uno sopra l'altro su schermo stretto.
  cardSocioGriglia: { display: 'grid', gap: SPAZIO_CARD, marginBottom: 24 },
  cardSocioColonna: { display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 24 },
  cardTessera: { marginBottom: 0, boxSizing: 'border-box' },
  cardTesseraTitolo: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  numeroTessera: { fontSize: 20, fontWeight: 700 },
  tesseraDati: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 14 },
};
