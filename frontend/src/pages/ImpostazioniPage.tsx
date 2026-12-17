import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { createApiClient, nomeIstruttore, DIMENSIONE_PAGINA, type Attivita, type Istruttore, type TaglioRicarica, type Socio, type Ruolo } from '../api/client';
import { useElencoPaginato, type Pagina } from '../hooks/useElencoPaginato';
import CaricaAltri from '../components/CaricaAltri';
import TableScroll from '../components/TableScroll';
import Avviso from '../components/Avviso';
import { euro, importoInCampo, leggiImporto, leggiDecimale, decimaleInCampo } from '../utils/formato';
import Campo from '../components/Campo';
import { useControlloForm, inviatoDaBottoneDiInvio } from '../hooks/useControlloForm';
import SocioSelect from '../components/SocioSelect';
import CardCollassabile from '../components/CardCollassabile';
import CardAnni from '../components/CardAnni';
import CardEmailRicevute from '../components/CardEmailRicevute';
import CardLeTueRicevute from '../components/CardLeTueRicevute';
import CardNotificheCalendario from '../components/CardNotificheCalendario';
import SceltaColore from '../components/calendario/SceltaColore';
import { COLORE_SENZA } from '../utils/calendario';
import BottoneIcona from '../components/BottoneIcona';
import Conferma from '../components/Conferma';
import { useConferma } from '../hooks/useConferma';
import { Check, KeyRound, Link, Lock, LockOpen, Pencil, Plus, Trash2, Unlink, X } from 'lucide-react';
import Modal from '../components/Modal';
import { theme } from '../theme';
import { config } from '../config';
import { ui } from '../styles/ui';
import { messaggioErrore } from '../utils/errori';
import { formattaTelefono } from '../utils/telefono';

/** Utente come lo espone l'authorizer attraverso il backend. */
interface UtenteRegistrato {
  id: string;
  email: string;
  /**
   * Nominativo e telefono della scheda socio collegata: null finché l'account
   * non ne ha una. L'authorizer conosce solo email e ruolo.
   */
  nome: string | null;
  cognome: string | null;
  telefono: string | null;
  socio_id: string | null;
  ruolo: Ruolo;
  /** Privilegio di amministrare l'app, indipendente dal ruolo nel club. */
  admin: boolean;
  attivo: boolean;
  cambio_password_richiesto: boolean;
}

const RUOLI: Ruolo[] = ['socio', 'istruttore'];

/**
 * Impostazioni: quelle del club per l'admin, "Le tue ricevute" per chiunque
 * abbia una scheda socio collegata, col modulo Ricevute (spec 019, R21), e
 * "Notifiche" per ogni account col modulo Calendario (spec 023, R39). Un
 * socio o un istruttore vede solo le sue card; un admin le vede sopra quelle
 * del club.
 */
export default function ImpostazioniPage() {
  const { token, user, socioCollegato } = useAuth();
  const conCardSocio = config.moduli.ricevute && socioCollegato === true;
  const conNotifiche = config.moduli.calendario;
  if (user?.isAdmin) {
    const api = createApiClient(token);
    return (
      <ImpostazioniClub
        cardSocio={
          <>
            {conCardSocio && <CardLeTueRicevute api={api} />}
            {conNotifiche && <CardNotificheCalendario api={api} />}
          </>
        }
      />
    );
  }
  if (socioCollegato === null && config.moduli.ricevute) return <div style={styles.loading}>Caricamento...</div>;
  if (!conCardSocio && !conNotifiche) return <Navigate to='/soci' replace />;
  const api = createApiClient(token);
  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Impostazioni</h1>
      {conCardSocio && <CardLeTueRicevute api={api} apertaDiDefault />}
      {/* Aperta da sola solo se è l'unica card: due aperte allungano troppo la pagina sul telefono. */}
      {conNotifiche && <CardNotificheCalendario api={api} apertaDiDefault={!conCardSocio} />}
    </div>
  );
}

function ImpostazioniClub({ cardSocio }: { cardSocio: React.ReactNode }) {
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const api = createApiClient(token);

  // Tutti i soci: servono al menu della modale "Collega socio".
  const [soci, setSoci]                   = useState<Socio[]>([]);
  const [attivita, setAttivita]           = useState<Attivita[]>([]);
  // Quota di tesseramento, come stringa del campo di input.
  const [quotaTesseramento, setQuotaTesseramento] = useState('');
  // Ricariche: percentuale (modalità percentage) e tagli (modalità map).
  const [percentualeRicarica, setPercentualeRicarica] = useState('');
  const [intestazione, setIntestazione] = useState('');
  const [piePagina, setPiePagina] = useState('');
  // Il corpo delle email delle ricevute (spec 017): sta qui e non nella card
  // Invio email, che è la configurazione generale della casella.
  const [testoEmail, setTestoEmail] = useState('');
  const [tagli, setTagli] = useState<TaglioRicarica[]>([]);
  const [nuovoTaglio, setNuovoTaglio] = useState({ importo: '', valore: '' });
  const [istruttori, setIstruttori]       = useState<Istruttore[]>([]);
  // L'istruttore di cui si sta scegliendo il colore del calendario (spec 023).
  const [coloreDi, setColoreDi]           = useState<Istruttore | null>(null);
  // Nuova voce di listino, e riga in modifica (solo una per volta).
  const [nuovaAttivita, setNuovaAttivita] = useState({ nome: '', costo_default: '' });
  const [attivitaInModifica, setAttivitaInModifica] = useState<{ id: string; nome: string; costo_default: string } | null>(null);
  // "Caricamento..." solo al primo caricamento: ricaricare dopo ogni azione
  // smonterebbe le card, richiudendole e perdendo quanto aperto dall'admin.
  const [caricato, setCaricato]           = useState(false);
  const [error, setError]                 = useState('');
  // Una sola modale di conferma per account e attività (spec 016).
  const conferma = useConferma();
  const [successMsg, setSuccessMsg]       = useState('');
  // Password temporanea appena generata: mostrata una sola volta, non è più
  // recuperabile dopo (a database c'è solo il suo hash).
  const [passwordTemporanea, setPasswordTemporanea] = useState<{ email: string; password: string } | null>(null);

  // Collegamento in corso: l'account e il socio scelto nella modale.
  const [collegamento, setCollegamento]   = useState<{ utente: UtenteRegistrato; socio_id: string } | null>(null);
  const [saving, setSaving]               = useState(false);

  useEffect(() => {
    if (!user?.isAdmin) { navigate('/soci'); return; }
    load();
  }, [user]);

  // Le tabelle degli account e delle schede libere sono a pagine, come le
  // altre. Non si caricano da sole (abilitato = false): le ricarica load(),
  // che è l'unico punto da cui la pagina si aggiorna dopo ogni azione.
  const elencoUtenti = useElencoPaginato<UtenteRegistrato, Pagina<UtenteRegistrato> & { da_collegare: number }>(
    offset => api.getAdminUsersPagina({ limit: DIMENSIONE_PAGINA, offset }),
    [], setError, false,
  );
  const elencoSociLiberi = useElencoPaginato<Socio>(
    offset => api.getSociPagina({ senza_account: '1', sort: 'cognome', limit: DIMENSIONE_PAGINA, offset }),
    [], setError, false,
  );

  const load = async () => {
    elencoUtenti.ricarica();
    elencoSociLiberi.ricarica();
    try {
      // Il listino completo, disattivate comprese: è la pagina in cui si
      // riattivano.
      const [s, at, ist, imp, tg] = await Promise.all([
        api.getSoci(), api.getAttivita(true), api.getIstruttori(), api.getImpostazioni(),
        api.getTagliRicarica(),
      ]);
      setQuotaTesseramento(importoInCampo(imp.quota_tesseramento));
      setPercentualeRicarica(decimaleInCampo(imp.percentuale_ricarica));
      setIntestazione(imp.ricevuta_intestazione ?? '');
      setPiePagina(imp.ricevuta_pie_pagina ?? '');
      setTestoEmail(imp.ricevuta_email_testo ?? '');
      setTagli(tg);
      setSoci(s);
      setAttivita(at);
      setIstruttori(ist);
      setCaricato(true);
    } catch (e) { setError(messaggioErrore(e)); }
  };

  /**
   * Nominativo di un account: è quello della sua scheda socio, quindi manca
   * finché l'account non ne ha una.
   */
  const nominativo = (u: UtenteRegistrato) =>
    u.cognome || u.nome ? `${u.cognome ?? ''} ${u.nome ?? ''}`.trim() : null;

  // Schede socio ancora libere, per il menu di "Collega socio": le uniche
  // collegabili a un account. La card con la loro tabella usa invece
  // elencoSociLiberi, a pagine.
  const sociSenzaAccount = useMemo(
    () => soci.filter(s => !s.id_viewer).sort((a, b) => `${a.cognome} ${a.nome}`.localeCompare(`${b.cognome} ${b.nome}`)),
    [soci]
  );

  // Ordine (da collegare in cima) e conteggio dei da collegare li fa il
  // backend, sull'insieme degli account e non sulla pagina.
  const daCollegare = elencoUtenti.risposta?.da_collegare ?? 0;

  // -------------------------------------------------------------
  // Collegamento account ↔ socio
  // -------------------------------------------------------------
  const apriCollegamento = (u: UtenteRegistrato) => {
    setError('');
    controlloCollegamento.azzera();
    setCollegamento({ utente: u, socio_id: '' });
  };

  const confermaCollegamento = async () => {
    if (!collegamento?.socio_id) return;
    const socio = soci.find(s => s.id === collegamento.socio_id);
    setSaving(true);
    setError('');
    try {
      await api.associaViewer({ socio_id: collegamento.socio_id, utente_id: collegamento.utente.id });
      setSuccessMsg(`${collegamento.utente.email} collegato a ${socio ? `${socio.cognome} ${socio.nome}` : 'socio'}`);
      setCollegamento(null);
      load();
    } catch (e) { setError(messaggioErrore(e)); }
    finally { setSaving(false); }
  };

  /** Scollega l'account dal socio. Lo stato dell'account non viene toccato. */
  const scollega = (u: UtenteRegistrato) => conferma.chiedi({
    titolo: 'Scollega account',
    testo: [
      <>Scollegare <strong>{u.email}</strong> dalla scheda di <strong>{nominativo(u) ?? 'questo socio'}</strong>?</>,
      "La scheda resta con tutti i suoi dati, pronta per un altro account. L'account resta attivo ma " +
        'non vedrà più alcun dato finché non lo colleghi a una scheda.',
    ],
    etichetta: 'Scollega',
    esegui: async () => {
      if (!u.socio_id) return;
      setError('');
      try {
        await api.disassociaViewer(u.socio_id);
        setSuccessMsg(`${u.email}: account scollegato`);
        load();
      } catch (e) { setError(messaggioErrore(e)); }
    },
  });

  /**
   * Disattiva o riattiva un account.
   *
   * Un account disattivato non può più accedere e le sue sessioni vengono
   * chiuse; nulla viene cancellato, e la riattivazione lo rimette com'era.
   * Il collegamento alla scheda socio non viene toccato: se va sciolto, lo
   * decide l'admin con "Scollega".
   */
  const cambiaAttivo = (u: UtenteRegistrato) => conferma.chiedi({
    titolo: u.attivo ? 'Disattiva account' : 'Riattiva account',
    testo: u.attivo
      ? [
          <>Disattivare l'account <strong>{u.email}</strong>?</>,
          'Non potrà più accedere e le sue sessioni verranno chiuse. ' +
            (u.socio_id ? `Resterà collegato alla scheda di ${nominativo(u)}. ` : '') +
            'Nessun dato viene cancellato.',
        ]
      : [<>Riattivare l'account <strong>{u.email}</strong>?</>, 'Potrà di nuovo accedere.'],
    etichetta: u.attivo ? 'Disattiva' : 'Riattiva',
    variante: u.attivo ? 'pericolo' : 'primario',
    esegui: async () => {
      setError('');
      try {
        await api.cambiaAttivo(u.id, !u.attivo);
        setSuccessMsg(`${u.email}: account ${u.attivo ? 'disattivato' : 'riattivato'}`);
        load();
      } catch (e) { setError(messaggioErrore(e)); }
    },
  });

  const cambiaRuolo = (u: UtenteRegistrato, ruolo: Ruolo) => {
    if (ruolo === u.ruolo) return;
    // Cambiare ruolo chiude le sessioni aperte dell'interessato: il ruolo sta
    // dentro il token, e finché quello vecchio non scade porterebbe ancora i
    // permessi di prima. Annullando, la tendina resta sul ruolo di prima
    // perché il valore mostrato è quello dell'utente, non la scelta.
    conferma.chiedi({
      titolo: 'Cambia ruolo',
      testo: [<>Assegnare a <strong>{u.email}</strong> il ruolo <strong>{ruolo}</strong>?</>, "Dovrà rifare l'accesso."],
      etichetta: 'Cambia ruolo',
      variante: 'primario',
      esegui: async () => {
        setError('');
        try {
          await api.impostaRuolo(u.id, ruolo);
          setSuccessMsg(`${u.email}: ruolo ${ruolo}`);
          load();
        } catch (e) { setError(messaggioErrore(e)); }
      },
    });
  };

  /**
   * Concede o toglie il privilegio di amministrare l'app. Il proprio non si
   * può togliere: la casella è bloccata sulla propria riga, e l'authorizer lo
   * rifiuta comunque.
   */
  const cambiaAdmin = (u: UtenteRegistrato, admin: boolean) => conferma.chiedi({
    titolo: admin ? 'Concedi amministratore' : 'Togli amministratore',
    testo: [
      <>{admin ? 'Concedere a' : 'Togliere a'} <strong>{u.email}</strong> il privilegio di amministratore?</>,
      "Dovrà rifare l'accesso.",
    ],
    etichetta: admin ? 'Concedi' : 'Togli',
    variante: admin ? 'primario' : 'pericolo',
    esegui: async () => {
      setError('');
      try {
        await api.impostaAdmin(u.id, admin);
        setSuccessMsg(`${u.email}: ${admin ? 'ora è amministratore' : 'non è più amministratore'}`);
        load();
      } catch (e) { setError(messaggioErrore(e)); }
    },
  });

  const resetPassword = (u: UtenteRegistrato) => conferma.chiedi({
    titolo: 'Azzera password',
    testo: [
      <>Azzerare la password di <strong>{u.email}</strong>?</>,
      "Verrà generata una password temporanea da consegnare all'interessato, " +
        'che dovrà sostituirla al primo accesso. Le sessioni aperte verranno chiuse.',
    ],
    etichetta: 'Azzera',
    esegui: async () => {
      setError('');
      try {
        const esito = await api.resetPassword({ utente_id: u.id });
        setPasswordTemporanea({ email: u.email, password: esito.password_temporanea });
        setSuccessMsg('');
        load();
      } catch (e) { setError(messaggioErrore(e)); }
    },
  });

  // -------------------------------------------------------------
  // Tesseramento
  // -------------------------------------------------------------
  const salvaQuota = async () => {
    setError('');
    try {
      const imp = await api.aggiornaImpostazioni({ quota_tesseramento: leggiImporto(quotaTesseramento) ?? 0 });
      setQuotaTesseramento(importoInCampo(imp.quota_tesseramento));
      setSuccessMsg('Quota di tesseramento aggiornata');
    } catch (e) { setError(messaggioErrore(e)); }
  };

  // -------------------------------------------------------------
  // Ricariche
  // -------------------------------------------------------------
  const salvaPercentuale = async () => {
    setError('');
    try {
      const imp = await api.aggiornaImpostazioni({ percentuale_ricarica: leggiDecimale(percentualeRicarica, 2) ?? 0 });
      setPercentualeRicarica(decimaleInCampo(imp.percentuale_ricarica));
      setSuccessMsg('Percentuale di ricarica aggiornata');
    } catch (e) { setError(messaggioErrore(e)); }
  };

  // -------------------------------------------------------------
  // Ricevute
  // -------------------------------------------------------------
  const salvaTestiRicevuta = async () => {
    setError('');
    try {
      const imp = await api.aggiornaImpostazioni({
        ricevuta_intestazione: intestazione,
        ricevuta_pie_pagina: piePagina,
        // La card esiste solo col modulo Ricevute, l'unico in cui il backend
        // legge e scrive il testo dell'email.
        ricevuta_email_testo: testoEmail,
      });
      setIntestazione(imp.ricevuta_intestazione ?? '');
      setPiePagina(imp.ricevuta_pie_pagina ?? '');
      setTestoEmail(imp.ricevuta_email_testo ?? '');
      setSuccessMsg('Testi delle ricevute aggiornati');
    } catch (e) { setError(messaggioErrore(e)); }
  };

  const aggiungiTaglio = async () => {
    setError('');
    try {
      await api.creaTaglioRicarica({
        importo: leggiImporto(nuovoTaglio.importo) ?? 0,
        valore: leggiImporto(nuovoTaglio.valore) ?? 0,
      });
      setNuovoTaglio({ importo: '', valore: '' });
      setTagli(await api.getTagliRicarica());
      setSuccessMsg('Taglio aggiunto');
    } catch (e) { setError(messaggioErrore(e)); }
  };

  const rimuoviTaglio = async (id: string) => {
    setError('');
    try {
      await api.eliminaTaglioRicarica(id);
      setTagli(await api.getTagliRicarica());
      // Nessun avviso di conferma: i movimenti già registrati non cambiano,
      // perché hanno il proprio valore scritto sulla riga.
      setSuccessMsg('Taglio rimosso');
    } catch (e) { setError(messaggioErrore(e)); }
  };

  // -------------------------------------------------------------
  // Controllo dei campi all'invio (spec 022, R26–R29): i bottoni Salva non
  // si spengono più per un valore mancante, lo dice il messaggio sotto il campo.
  // -------------------------------------------------------------
  const erroreImporto = (testo: string, vuoto: string | null, maggioreDiZero: boolean): string | null => {
    const letto = leggiImporto(testo);
    if (letto === null) {
      if (testo.trim() === '') return vuoto;
      return 'Scrivi un importo come 12,50, con al più due decimali.';
    }
    return maggioreDiZero && letto <= 0 ? "L'importo deve essere maggiore di zero." : null;
  };
  const percentualeLetta = leggiDecimale(percentualeRicarica, 2);
  const controlloPercentuale = useControlloForm({
    percentuale: percentualeLetta !== null && percentualeLetta <= 100 ? null
      : percentualeRicarica.trim() === '' ? 'Scrivi la percentuale (0 per nessuna maggiorazione).'
      : 'Scrivi un numero da 0 a 100, come 10 o 7,5.',
  });
  const controlloTaglio = useControlloForm({
    importo: erroreImporto(nuovoTaglio.importo, "Scrivi l'importo pagato.", true),
    valore: erroreImporto(nuovoTaglio.valore, 'Scrivi il valore accreditato.', true),
  });
  const controlloQuota = useControlloForm({
    quota: erroreImporto(quotaTesseramento, 'Scrivi la quota (0 se il tesseramento è gratuito).', false),
  });
  const controlloNuovaAttivita = useControlloForm({
    nome: nuovaAttivita.nome.trim() ? null : "Scrivi il nome dell'attività.",
    costo: erroreImporto(nuovaAttivita.costo_default, null, false),
  });
  const controlloModificaAttivita = useControlloForm({
    nome: !attivitaInModifica || attivitaInModifica.nome.trim() ? null : "Scrivi il nome dell'attività.",
    costo: attivitaInModifica ? erroreImporto(attivitaInModifica.costo_default, null, false) : null,
  });
  const controlloCollegamento = useControlloForm({
    socio: !collegamento || collegamento.socio_id ? null : 'Scegli la scheda socio da collegare.',
  });

  /** onSubmit di un form: controlla i campi e, se vanno, esegue l'azione. */
  const inviaCon = (controllo: { valido: () => boolean }, azione: () => Promise<void> | void) =>
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (!inviatoDaBottoneDiInvio(e) || !controllo.valido()) return;
      void azione();
    };

  // Riassunto della card chiusa: dice a colpo d'occhio se la funzionalità è
  // attiva e come, senza doverla aprire.
  const riepilogoRicariche =
    config.modalitaRicarica === 'percentage' ? `+${percentualeRicarica || 0}% sul credito`
    : config.modalitaRicarica === 'map'      ? `${tagli.length} tagli`
    : 'non attive';

  // -------------------------------------------------------------
  // Listino attività
  // -------------------------------------------------------------
  const creaAttivita = async () => {
    setError('');
    try {
      await api.createAttivita({
        nome: nuovaAttivita.nome,
        costo_default: leggiImporto(nuovaAttivita.costo_default) ?? 0,
      });
      setNuovaAttivita({ nome: '', costo_default: '' });
      setSuccessMsg('Attività creata');
      load();
    } catch (e) { setError(messaggioErrore(e)); }
  };

  const salvaAttivita = async () => {
    if (!attivitaInModifica) return;
    setError('');
    try {
      await api.updateAttivita(attivitaInModifica.id, {
        nome: attivitaInModifica.nome,
        costo_default: leggiImporto(attivitaInModifica.costo_default) ?? 0,
      });
      setAttivitaInModifica(null);
      setSuccessMsg('Attività aggiornata');
      load();
    } catch (e) { setError(messaggioErrore(e)); }
  };

  // Disattivare è la via normale per togliere un'attività: sparisce dalle
  // scelte dei nuovi incontri ma resta sullo storico, e si può riattivare.
  const cambiaStatoAttivita = async (a: Attivita) => {
    setError('');
    try {
      await api.updateAttivita(a.id, { attiva: !a.attiva });
      setSuccessMsg(a.attiva ? `"${a.nome}" disattivata` : `"${a.nome}" riattivata`);
      load();
    } catch (e) { setError(messaggioErrore(e)); }
  };

  // L'eliminazione è definitiva, ed è permessa solo per un'attività mai usata
  // (tipicamente creata per errore): con incontri collegati il backend la
  // rifiuta, così lo storico non perde mai il riferimento.
  const eliminaAttivita = (a: Attivita) => conferma.chiedi({
    titolo: 'Elimina attività',
    testo: [
      <>Eliminare definitivamente l'attività <strong>{a.nome}</strong>?</>,
      'È possibile solo se non è mai stata usata in un incontro. Se è già stata usata, disattivala: ' +
        'sparirà dalle scelte ma resterà nello storico.',
    ],
    etichetta: 'Elimina',
    esegui: async () => {
      setError('');
      try {
        await api.deleteAttivita(a.id);
        setSuccessMsg(`"${a.nome}" eliminata`);
        load();
      } catch (e) { setError(messaggioErrore(e)); }
    },
  });

  /**
   * Abilita o disabilita un'attività per un istruttore. L'API sostituisce
   * l'insieme completo, quindi si invia lo stato risultante di tutte le
   * caselle, non la singola differenza.
   */
  const toggleAbilitazione = async (istruttore: Istruttore, attivitaId: string) => {
    const attuali = istruttore.attivita_ids ?? [];
    const nuove = attuali.includes(attivitaId)
      ? attuali.filter(id => id !== attivitaId)
      : [...attuali, attivitaId];
    // Aggiornamento ottimistico: la casella deve rispondere subito al click,
    // e un errore fa comunque ricaricare lo stato vero dal server.
    setIstruttori(prev => prev.map(i => (i.id === istruttore.id ? { ...i, attivita_ids: nuove } : i)));
    try {
      await api.setAbilitazioni(istruttore.id, nuove);
    } catch (e) {
      setError(messaggioErrore(e));
      load();
    }
  };

  if (!caricato && !error) return <div style={styles.loading}>Caricamento...</div>;

  const attivitaAttive = attivita.filter(a => a.attiva);

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Impostazioni</h1>

      {cardSocio}

      {error      && <Avviso tipo='errore' messaggio={error} onChiudi={() => setError('')} />}
      {successMsg && <Avviso tipo='successo' messaggio={successMsg} onChiudi={() => setSuccessMsg('')} />}

      {/* Mostrata una sola volta: a database resta solo l'hash, quindi
          ricaricando la pagina questa password non è più recuperabile e
          servirebbe un nuovo azzeramento. In una modale e non in cima alla
          pagina: l'azzeramento si fa dalla card Utenti, più in basso, e un
          riquadro fuori dallo schermo passava inosservato. Si chiude solo dal
          bottone, non con Esc o cliccando fuori: chiuderla per sbaglio
          significherebbe perdere la password. */}
      {passwordTemporanea && (
        <Modal
          title='Password temporanea'
          width={420}
          onClose={() => {}}
          footer={<button type='button' style={styles.btn} onClick={() => setPasswordTemporanea(null)}>Ho preso nota</button>}
        >
          <p style={styles.passwordNota}>Per <strong>{passwordTemporanea.email}</strong>:</p>
          <code style={styles.passwordValore}>{passwordTemporanea.password}</code>
          <p style={styles.passwordNota}>
            Consegnala all'interessato: le verrà chiesto di sostituirla al primo accesso.
            Non sarà più visibile dopo aver chiuso questa finestra.
          </p>
        </Modal>
      )}

      {/* Ricariche — sempre visibile, anche dove la modalità è "free": la
          configurazione si prepara prima di attivarla, e una card che compare
          dal nulla dopo un cambio di variabile sarebbe più difficile da
          trovare che una che spiega come accenderla. */}
      <CardCollassabile titolo='Ricariche' riepilogo={riepilogoRicariche}>
        {config.modalitaRicarica === 'free' && (
          <p style={styles.hint}>
            Per utilizzare questa funzionalità devi abilitarla configurando <code>RECHARGE_MODE</code> a
            <code> percentage</code> o <code>map</code>. Finché resta <code>free</code>, una ricarica
            accredita sul voucher esattamente l'importo pagato.
          </p>
        )}

        {config.modalitaRicarica === 'percentage' && (
          <>
            <p style={styles.hint}>
              Percentuale aggiunta al credito di ogni ricarica: pagando € 100 con il 10%, il socio si
              trova € 110 sul voucher. In Ricevute compaiono i € 100 pagati, non il valore accreditato.
            </p>
            <form noValidate onSubmit={inviaCon(controlloPercentuale, salvaPercentuale)} aria-label='Percentuale di ricarica' style={styles.row}>
              <Campo controllo={controlloPercentuale} nome='percentuale' etichetta='Percentuale (%)' obbligatorio style={{ flex: 1, maxWidth: 240 }}>
                {attributi => (
                  <input
                    {...attributi}
                    type='text' inputMode='decimal' autoComplete='off' placeholder='es. 10'
                    style={styles.input}
                    value={percentualeRicarica}
                    onChange={e => setPercentualeRicarica(e.target.value)}
                  />
                )}
              </Campo>
              <div style={styles.bottoneAccanto}>
                <BottoneIcona icona={Check} variante='primario' etichetta='Salva la percentuale' invia />
              </div>
            </form>
          </>
        )}

        {config.modalitaRicarica === 'map' && (
          <>
            <p style={styles.hint}>
              Tagli proposti al momento della ricarica: per ciascuno, quanto paga il socio e quanto gli
              viene accreditato sul voucher. In Ricevute compare l'importo pagato. I tagli sono
              mostrati dal più economico, e rimuoverne uno non tocca le ricariche già registrate.
            </p>

            {/* La riga del nuovo taglio sta in una tabella, e un <form> non
                può avvolgere un <tr>: campi e bottone vi appartengono con
                l'attributo form. */}
            <form id='form-nuovo-taglio' noValidate onSubmit={inviaCon(controlloTaglio, aggiungiTaglio)} aria-label='Nuovo taglio' />
            <TableScroll>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Importo pagato</th>
                    <th style={styles.th}>Valore sul voucher</th>
                    <th style={styles.th}></th>
                  </tr>
                </thead>
                <tbody>
                  {tagli.map(t => (
                    <tr key={t.id}>
                      <td style={styles.td}>{euro(t.importo)}</td>
                      <td style={styles.td}>{euro(t.valore)}</td>
                      <td style={styles.td}>
                        <BottoneIcona
                          icona={X}
                          etichetta={`Rimuovi il taglio da ${euro(t.importo)}`}
                          onClick={() => rimuoviTaglio(t.id)}
                          style={styles.btnTaglio}
                        />
                      </td>
                    </tr>
                  ))}
                  {/* Riga di inserimento in fondo alla tabella, con le stesse
                      colonne: il "+" sta dove starà la X della riga una volta
                      aggiunta. */}
                  <tr>
                    <td style={styles.td}>
                      <input
                        {...controlloTaglio.attributi('importo', true)}
                        form='form-nuovo-taglio'
                        type='text' inputMode='decimal' autoComplete='off' placeholder='es. 100'
                        style={styles.input}
                        aria-label='Importo pagato del nuovo taglio'
                        value={nuovoTaglio.importo}
                        onChange={e => setNuovoTaglio({ ...nuovoTaglio, importo: e.target.value })}
                      />
                      {controlloTaglio.errori.importo && (
                        <p id={`${controlloTaglio.id('importo')}-errore`} style={styles.erroreCampo}>{controlloTaglio.errori.importo}</p>
                      )}
                    </td>
                    <td style={styles.td}>
                      <input
                        {...controlloTaglio.attributi('valore', true)}
                        form='form-nuovo-taglio'
                        type='text' inputMode='decimal' autoComplete='off' placeholder='es. 110'
                        style={styles.input}
                        aria-label='Valore accreditato del nuovo taglio'
                        value={nuovoTaglio.valore}
                        onChange={e => setNuovoTaglio({ ...nuovoTaglio, valore: e.target.value })}
                      />
                      {controlloTaglio.errori.valore && (
                        <p id={`${controlloTaglio.id('valore')}-errore`} style={styles.erroreCampo}>{controlloTaglio.errori.valore}</p>
                      )}
                    </td>
                    <td style={styles.td}>
                      <BottoneIcona
                        icona={Plus}
                        variante='primario'
                        etichetta='Aggiungi il taglio'
                        invia
                        form='form-nuovo-taglio'
                        style={styles.btnTaglio}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </TableScroll>
          </>
        )}
      </CardCollassabile>

      {/* Tesseramento — solo se il club ha il modulo attivo: la quota
          configurata qui serve unicamente alla pagina Tesseramenti. */}
      {config.moduli.tesseramento && (
      <CardCollassabile titolo='Tesseramento' riepilogo={`Quota € ${quotaTesseramento}`}>
        <p style={styles.hint}>
          Quota proposta a ogni rinnovo dalla pagina Tesseramenti. Resta modificabile sul singolo rinnovo,
          e i rinnovi già registrati non cambiano se cambia questo valore.
        </p>
        <form noValidate onSubmit={inviaCon(controlloQuota, salvaQuota)} aria-label='Quota di tesseramento' style={styles.row}>
          <Campo controllo={controlloQuota} nome='quota' etichetta='Quota di tesseramento (€)' obbligatorio style={{ flex: 1, maxWidth: 240 }}>
            {attributi => (
              <input
                {...attributi}
                type='text' inputMode='decimal' autoComplete='off' placeholder='es. 25,00'
                style={styles.input}
                value={quotaTesseramento}
                onChange={e => setQuotaTesseramento(e.target.value)}
              />
            )}
          </Campo>
          <div style={styles.bottoneAccanto}>
            <BottoneIcona icona={Check} variante='primario' etichetta='Salva la quota' invia />
          </div>
        </form>
      </CardCollassabile>
      )}

      {/* Ricevute — solo col modulo attivo, come le altre sezioni opzionali */}
      {config.moduli.ricevute && (
      <CardCollassabile
        titolo='Ricevute'
        riepilogo={intestazione.trim() ? 'intestazione configurata' : 'intestazione da configurare'}
        attenzione={!intestazione.trim()}
      >
        <p style={styles.hint}>
          Testi stampati sulle ricevute in PDF e testo dell'email con cui si inviano. Il <strong>logo</strong> non si configura qui: è quello
          del club, lo stesso mostrato in testa a ogni pagina, e arriva dall'installazione.
        </p>
        <form
          noValidate
          onSubmit={e => { e.preventDefault(); if (inviatoDaBottoneDiInvio(e)) void salvaTestiRicevuta(); }}
          aria-label='Testi delle ricevute'
          style={{ ...styles.row, flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div>
            <label style={styles.label} htmlFor='ricevuta-intestazione'>Intestazione (una riga per riga stampata)</label>
            <textarea
              id='ricevuta-intestazione'
              style={{ ...styles.input, minHeight: 84, resize: 'vertical', fontFamily: 'inherit' }}
              value={intestazione}
              onChange={e => setIntestazione(e.target.value)}
              maxLength={2000}
              placeholder={'LA MIA ASD\nVia Roma 1, Parma - C.F. 00000000000\nIscritta al RASD n. 00000'}
            />
          </div>
          <div>
            <label style={styles.label} htmlFor='ricevuta-pie'>Piè di pagina</label>
            <textarea
              id='ricevuta-pie'
              style={{ ...styles.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit' }}
              value={piePagina}
              onChange={e => setPiePagina(e.target.value)}
              maxLength={2000}
              placeholder="Operazione esente da imposta di bollo ai sensi dell'art. 27-bis della Tabella all. B al DPR 642/72."
            />
          </div>
          <div>
            <label style={styles.label} htmlFor='ricevuta-email-testo'>Testo dell'email</label>
            <textarea
              id='ricevuta-email-testo'
              style={{ ...styles.input, minHeight: 110, resize: 'vertical', fontFamily: 'inherit' }}
              value={testoEmail}
              onChange={e => setTestoEmail(e.target.value)}
              maxLength={2000}
            />
            <span style={styles.nota}>
              L'oggetto è automatico, per esempio "Ricevuta numero 12 del 08/12/2026", e il PDF è allegato.
              La casella da cui parte si configura in <strong>Invio email</strong>.
            </span>
          </div>
          <div>
            <BottoneIcona
              icona={Check}
              variante='primario'
              etichetta='Salva i testi della ricevuta'
              invia
            />
          </div>
        </form>
        <p style={styles.hint}>
          I testi del PDF valgono dalla prossima ricevuta emessa: quelle già prodotte conservano il testo che avevano,
          perché il documento consegnato al socio non deve cambiare col tempo.
        </p>
      </CardCollassabile>
      )}

      {/* La casella da cui partono le ricevute (spec 017): col modulo Ricevute,
          sempre visibile anche se non configurata, perché tocca all'admin farlo. */}
      {config.moduli.ricevute && <CardEmailRicevute api={api} />}

      {/* Listino attività */}
      <CardCollassabile
        titolo='Attività'
        riepilogo={`${attivitaAttive.length} attive${attivita.length > attivitaAttive.length ? `, ${attivita.length - attivitaAttive.length} disattivate` : ''}`}
      >
        <p style={styles.hint}>
          Le attività proponibili in un incontro e il costo che viene suggerito quando si sceglie
          l'attività. Il costo resta modificabile sul singolo incontro, e gli incontri già
          registrati non cambiano se il listino cambia.
          {' '}<strong>Disattiva</strong> toglie l'attività dalle scelte dei nuovi incontri e la lascia
          nello storico; si può riattivare. <strong>Elimina</strong> la cancella definitivamente, ed è
          possibile solo se non è mai stata usata in un incontro.
        </p>
        <form noValidate onSubmit={inviaCon(controlloNuovaAttivita, creaAttivita)} aria-label='Nuova attività' style={styles.row}>
          <Campo controllo={controlloNuovaAttivita} nome='nome' etichetta='Nome' obbligatorio style={{ flex: 2 }}>
            {attributi => (
              <input
                {...attributi}
                style={styles.input}
                autoComplete='off'
                value={nuovaAttivita.nome}
                placeholder='Es. Mantrailing'
                onChange={e => setNuovaAttivita({ ...nuovaAttivita, nome: e.target.value })}
              />
            )}
          </Campo>
          <Campo controllo={controlloNuovaAttivita} nome='costo' etichetta='Costo proposto (€)' style={{ flex: 1 }}>
            {attributi => (
              <input
                {...attributi}
                type='text' inputMode='decimal' autoComplete='off' placeholder='es. 15,00'
                style={styles.input}
                value={nuovaAttivita.costo_default}
                onChange={e => setNuovaAttivita({ ...nuovaAttivita, costo_default: e.target.value })}
              />
            )}
          </Campo>
          <div style={styles.bottoneAccanto}>
            <BottoneIcona icona={Plus} variante='primario' etichetta="Aggiungi l'attività" invia />
          </div>
        </form>

        {/* La modifica di un'attività sta in una riga della tabella: campi e
            bottone appartengono a questo form con l'attributo form. */}
        <form id='form-modifica-attivita' noValidate onSubmit={inviaCon(controlloModificaAttivita, salvaAttivita)} aria-label="Modifica dell'attività" />

        <TableScroll>
          <table style={{ ...styles.table, marginTop: 16 }}>
            <thead>
              <tr>
                {['Attività', 'Costo proposto', 'Stato', 'Azioni'].map(h => <th key={h} style={styles.th}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {attivita.map(a => {
                const inModifica = attivitaInModifica?.id === a.id;
                return (
                  <tr key={a.id} style={styles.tr}>
                    <td style={styles.td}>
                      {inModifica
                        ? <>
                            <input
                              {...controlloModificaAttivita.attributi('nome', true)}
                              form='form-modifica-attivita'
                              aria-label={`Nome dell'attività ${a.nome}`}
                              autoComplete='off'
                              style={styles.input}
                              value={attivitaInModifica.nome}
                              onChange={e => setAttivitaInModifica({ ...attivitaInModifica, nome: e.target.value })}
                            />
                            {controlloModificaAttivita.errori.nome && (
                              <p id={`${controlloModificaAttivita.id('nome')}-errore`} style={styles.erroreCampo}>{controlloModificaAttivita.errori.nome}</p>
                            )}
                          </>
                        : a.nome}
                    </td>
                    <td style={styles.td}>
                      {inModifica
                        ? <>
                            <input
                              {...controlloModificaAttivita.attributi('costo')}
                              form='form-modifica-attivita'
                              aria-label={`Costo proposto di ${a.nome}`}
                              type='text' inputMode='decimal' autoComplete='off'
                              style={styles.input}
                              value={attivitaInModifica.costo_default}
                              onChange={e => setAttivitaInModifica({ ...attivitaInModifica, costo_default: e.target.value })}
                            />
                            {controlloModificaAttivita.errori.costo && (
                              <p id={`${controlloModificaAttivita.id('costo')}-errore`} style={styles.erroreCampo}>{controlloModificaAttivita.errori.costo}</p>
                            )}
                          </>
                        : euro(a.costo_default)}
                    </td>
                    <td style={styles.td}>{a.attiva ? '✓ Attiva' : '— Disattivata'}</td>
                    <td style={styles.td}>
                      {inModifica ? (
                        <>
                          <BottoneIcona icona={Check} etichetta={`Salva ${a.nome}`} invia form='form-modifica-attivita' />
                          <BottoneIcona icona={X} etichetta='Annulla la modifica' onClick={() => { setAttivitaInModifica(null); controlloModificaAttivita.azzera(); }} />
                        </>
                      ) : (
                        <>
                          <BottoneIcona
                            icona={Pencil}
                            etichetta={`Modifica ${a.nome}`}
                            onClick={() => { controlloModificaAttivita.azzera(); setAttivitaInModifica({ id: a.id, nome: a.nome, costo_default: importoInCampo(a.costo_default) }); }}
                          />
                          {/* Stesso lucchetto degli account: togliere dall'uso
                              senza cancellare ha lo stesso segno ovunque. */}
                          <BottoneIcona
                            icona={a.attiva ? Lock : LockOpen}
                            variante={a.attiva ? 'pericolo' : 'normale'}
                            etichetta={a.attiva ? `Disattiva ${a.nome}` : `Riattiva ${a.nome}`}
                            title={a.attiva
                              ? `Disattiva ${a.nome}: toglie l'attività dalle scelte dei nuovi incontri; resta nello storico`
                              : `Riattiva ${a.nome}: rende di nuovo l'attività selezionabile nei nuovi incontri`}
                            onClick={() => cambiaStatoAttivita(a)}
                          />
                          <BottoneIcona
                            icona={Trash2}
                            variante='pericolo'
                            etichetta={`Elimina ${a.nome}`}
                            title={`Elimina ${a.nome}: cancella definitivamente, solo per attività mai usate in un incontro`}
                            onClick={() => eliminaAttivita(a)}
                          />
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
        {attivita.length === 0 && <p style={styles.empty}>Nessuna attività in listino.</p>}
      </CardCollassabile>

      {/* Abilitazioni degli istruttori */}
      <CardCollassabile
        titolo='Abilitazioni degli istruttori'
        riepilogo={`${istruttori.length} ${istruttori.length === 1 ? 'istruttore' : 'istruttori'}`}
      >
        <p style={styles.hint}>
          Ogni istruttore può registrare incontri solo per le attività qui spuntate. Per rendere
          istruttore un utente, assegnagli il ruolo nella card Utenti - Soci.
        </p>
        {config.moduli.calendario && (
          <p style={styles.hint}>
            Il colore è quello dei suoi incontri nel calendario, uguale per tutti: tocca il pallino per cambiarlo.
          </p>
        )}
        {config.moduli.calendario && istruttori.some(i => i.colore.toLowerCase() === COLORE_SENZA) && (
          <p style={{ ...styles.hint, color: '#92400e' }}>
            I 12 colori sono tutti presi: chi è in grigio non ha un colore suo finché un istruttore non lascia il ruolo.
          </p>
        )}
        {istruttori.length === 0 ? (
          <p style={styles.empty}>Nessun utente ha il ruolo istruttore.</p>
        ) : attivitaAttive.length === 0 && !config.moduli.calendario ? (
          <p style={styles.empty}>Nessuna attività attiva da assegnare.</p>
        ) : (
          <TableScroll>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Istruttore</th>
                  {config.moduli.calendario && <th style={styles.th}>Colore</th>}
                  {attivitaAttive.map(a => (
                    <th key={a.id} style={styles.th}>{a.nome}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {istruttori.map(i => (
                  <tr key={i.id} style={styles.tr}>
                    <td style={styles.td}>{nomeIstruttore(i)}</td>
                    {config.moduli.calendario && (
                      <td style={styles.td}>
                        <button
                          type='button'
                          style={styles.btnColore}
                          onClick={() => { setError(''); setColoreDi(i); }}
                          aria-label={`Cambia il colore di ${nomeIstruttore(i)}`}
                        >
                          <span aria-hidden='true' style={{ ...styles.pallinoColore, background: i.colore }} />
                        </button>
                      </td>
                    )}
                    {attivitaAttive.map(a => (
                      <td key={a.id} style={styles.td}>
                        <input
                          type='checkbox'
                          checked={(i.attivita_ids ?? []).includes(a.id)}
                          onChange={() => toggleAbilitazione(i, a.id)}
                          aria-label={`${a.nome} per ${nomeIstruttore(i)}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
        {istruttori.length > 0 && attivitaAttive.length === 0 && config.moduli.calendario && (
          <p style={styles.empty}>Nessuna attività attiva da assegnare.</p>
        )}
        {coloreDi && (
          <SceltaColore
            api={api}
            istruttore={coloreDi}
            istruttori={istruttori}
            onChiudi={() => setColoreDi(null)}
            onScelto={nome => {
              setSuccessMsg(`${nomeIstruttore(coloreDi)} ora ha il colore ${nome.toLowerCase()}`);
              setColoreDi(null);
              load();
            }}
          />
        )}
      </CardCollassabile>

      {/* Anni e loro chiusura (spec 015) */}
      <CardAnni />

      {/* Soci senza utente associato */}
      <CardCollassabile
        titolo='Soci senza utente associato'
        riepilogo={`${elencoSociLiberi.totale} ${elencoSociLiberi.totale === 1 ? 'socio' : 'soci'}`}
      >
        <p style={styles.hint}>
          Schede socio a cui non è collegato nessun account: sono gestite solo dall'amministrazione e la
          persona non vede i propri dati nell'app. Per collegarne una usa "Collega socio" sull'account,
          nella card Utenti - Soci.
        </p>
        <TableScroll>
          <table style={styles.table}>
            <thead>
              <tr>
                {['Socio', 'Email'].map(h => <th key={h} style={styles.th}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {elencoSociLiberi.righe.map(s => (
                <tr key={s.id} style={styles.tr}>
                  <td style={styles.td}>{s.cognome} {s.nome}</td>
                  <td style={styles.td}>{s.email ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        {elencoSociLiberi.caricato && elencoSociLiberi.righe.length === 0 && <p style={styles.empty}>Tutti i soci hanno un account collegato.</p>}
        <CaricaAltri caricati={elencoSociLiberi.righe.length} totale={elencoSociLiberi.totale} inCaricamento={elencoSociLiberi.loadingMore} onCaricaAltri={elencoSociLiberi.caricaAltri} />
      </CardCollassabile>

      {/* Utenti - Soci */}
      <CardCollassabile
        titolo='Utenti - Soci'
        riepilogo={daCollegare > 0
          ? `${elencoUtenti.totale} account · ${daCollegare} da collegare`
          : `${elencoUtenti.totale} account`}
        attenzione={daCollegare > 0}
      >
        <p style={styles.hint}>
          Gli account registrati e la scheda socio a cui sono collegati; in cima quelli ancora da
          collegare. Il collegamento è sempre manuale.
          {' '}<strong>Al collegamento l'email dell'account viene copiata sul socio e da quel
          momento non è più modificabile.</strong>
        </p>
        <p style={styles.hint}>
          <strong>Disattiva</strong>: l'account non può più accedere e le sue sessioni vengono chiuse.
          Il collegamento alla scheda socio resta com'è: per scioglierlo usa "Scollega".
          Non si cancella nessun dato, e l'account si può riattivare.
        </p>
        <TableScroll>
          <table style={styles.table}>
            <thead>
              <tr>
                {['Socio', 'Email', 'Telefono', 'Ruolo', 'Admin', 'Stato', 'Azioni'].map(h => <th key={h} style={styles.th}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {elencoUtenti.righe.map(u => {
                const nome = nominativo(u);
                const collegabile = u.attivo && sociSenzaAccount.length > 0;
                return (
                  <tr key={u.id} style={{ ...styles.tr, ...(!u.socio_id ? styles.trDaCollegare : {}) }}>
                    <td style={styles.td}>
                      {nome ?? <span style={styles.nonCollegato}>Non collegato</span>}
                    </td>
                    <td style={styles.td}>{u.email}</td>
                    <td style={styles.td}>{formattaTelefono(u.telefono) || '—'}</td>
                    <td style={styles.td}>
                      {/* Il ruolo nel club è modificabile per chiunque, sé stessi
                          compresi: non tocca il privilegio di amministrazione,
                          quindi non c'è rischio di chiudersi fuori. */}
                      <select
                        style={styles.select}
                        value={u.ruolo}
                        onChange={e => cambiaRuolo(u, e.target.value as Ruolo)}
                        aria-label={`Ruolo di ${u.email}`}
                      >
                        {RUOLI.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </td>
                    <td style={styles.td}>
                      {/* Bloccata sulla propria riga: togliersi da soli il
                          privilegio è il modo più rapido di restare senza
                          amministratori. */}
                      <input
                        type='checkbox'
                        checked={u.admin}
                        disabled={u.id === user?.sub}
                        onChange={e => cambiaAdmin(u, e.target.checked)}
                        aria-label={`Amministratore: ${u.email}`}
                        title={u.id === user?.sub ? 'Non puoi togliere a te stesso il privilegio di amministratore' : undefined}
                      />
                    </td>
                    <td style={styles.td}>
                      {!u.attivo
                        ? '✗ Disattivato'
                        : u.cambio_password_richiesto
                          ? '⏳ Password da impostare'
                          : '✓ Attivo'}
                    </td>
                    <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
                      {u.socio_id ? (
                        <BottoneIcona icona={Unlink} etichetta={`Scollega ${u.email} dal socio`} onClick={() => scollega(u)} />
                      ) : (
                        <BottoneIcona
                          icona={Link}
                          variante={collegabile ? 'primario' : 'normale'}
                          etichetta={`Collega ${u.email} a un socio`}
                          title={!u.attivo
                            ? 'Riattiva l\'account prima di collegarlo'
                            : sociSenzaAccount.length === 0 ? 'Nessuna scheda socio libera' : undefined}
                          onClick={() => apriCollegamento(u)}
                          disabled={!collegabile}
                        />
                      )}
                      <BottoneIcona icona={KeyRound} etichetta={`Azzera la password di ${u.email}`} onClick={() => resetPassword(u)} />
                      {/* Un admin non può spegnere sé stesso: si chiuderebbe
                          fuori dalla porta con la chiave dentro. */}
                      {u.id !== user?.sub && (
                        <BottoneIcona
                          icona={u.attivo ? Lock : LockOpen}
                          variante={u.attivo ? 'pericolo' : 'normale'}
                          etichetta={u.attivo ? `Disattiva l'account ${u.email}` : `Riattiva l'account ${u.email}`}
                          title={u.attivo
                            ? `Disattiva l'account ${u.email}: blocca l'accesso e chiude le sessioni; nessun dato viene cancellato`
                            : `Riattiva l'account ${u.email}: consente di nuovo l'accesso`}
                          onClick={() => cambiaAttivo(u)}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
        {elencoUtenti.caricato && elencoUtenti.righe.length === 0 && <p style={styles.empty}>Nessun account registrato.</p>}
        <CaricaAltri caricati={elencoUtenti.righe.length} totale={elencoUtenti.totale} inCaricamento={elencoUtenti.loadingMore} onCaricaAltri={elencoUtenti.caricaAltri} />
      </CardCollassabile>

      <Conferma stato={conferma} />

      {collegamento && (
        <Modal
          title={`Collega ${collegamento.utente.email}`}
          onClose={() => { if (!saving) setCollegamento(null); }}
          conChiudi
          onSubmit={inviaCon(controlloCollegamento, () => { if (!saving) return confermaCollegamento(); })}
          footer={
            <button type='submit' style={{ ...styles.btn, ...(saving ? styles.btnDisabilitato : {}) }} disabled={saving}>
              {saving ? 'Collegamento...' : 'Collega'}
            </button>
          }
        >
          <p style={styles.hint}>
            Scegli la scheda socio di questa persona. Solo le schede ancora libere sono selezionabili.
            {' '}<strong>L'email dell'account verrà copiata sul socio e da quel momento non sarà più
            modificabile.</strong>
          </p>
          <Campo controllo={controlloCollegamento} nome='socio' etichetta='Socio' obbligatorio>
            {attributi => (
              <SocioSelect
                {...attributi}
                soci={sociSenzaAccount}
                value={collegamento.socio_id}
                onChange={id => setCollegamento({ ...collegamento, socio_id: id })}
              />
            )}
          </Campo>
        </Modal>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  ...ui,
  title: { margin: '0 0 24px', fontSize: 22, fontWeight: 700 },
  passwordValore: {
    display: 'block', margin: '10px 0', padding: '10px 14px', background: '#fff',
    border: '1px solid #e5e7eb', borderRadius: 6, fontFamily: 'monospace', fontSize: 18,
    letterSpacing: 1, userSelect: 'all',
  },
  passwordNota: { fontSize: 13, color: '#444', margin: '0 0 12px' },
  hint: { color: '#666', fontSize: 13, margin: '0 0 16px', lineHeight: 1.5 },
  nota: { display: 'block', fontSize: 12, color: '#6b7280', marginTop: 4 },
  row: { display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' },
  // Il bottone accanto a un campo: allineato al campo, sotto l'etichetta
  // (alta 20 px circa), anche quando sotto il campo compare un messaggio.
  bottoneAccanto: { paddingTop: 20 },
  btn: { background: theme.primary, color: theme.primaryText, border: 'none', borderRadius: 8, padding: '8px 20px', minHeight: 40, cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' },
  // Quadrato: + e X occupano lo stesso spazio, così la riga non si sposta
  // quando il bottone cambia di significato una volta salvato il taglio.
  btnTaglio: {
    width: 36, minWidth: 36, height: 36, padding: 0, marginRight: 0,
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  // Bottone del colore: 40×40 per il tocco, col pallino del colore al centro.
  btnColore: {
    width: 40, height: 40, padding: 0, border: '1px solid #d1d5db', borderRadius: 8, background: '#fff',
    cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  },
  pallinoColore: { width: 20, height: 20, borderRadius: '50%' },
  trDaCollegare: { background: '#fffbeb' },
  nonCollegato: { color: '#92400e', fontWeight: 600 },
  empty: { textAlign: 'center', color: '#999', marginTop: 16 },
};
