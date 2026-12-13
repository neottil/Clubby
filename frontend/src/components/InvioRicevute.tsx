/**
 * L'invio dalle Ricevute emesse (spec 017, 019): lo stato dell'ultimo
 * tentativo in una cella, il (re)invio di una ricevuta, l'invio di più
 * ricevute, e cosa fare quando una notifica non è stata consegnata.
 *
 * Il canale lo decide la scelta del socio (spec 019): notifica nell'app o
 * email. L'admin non lo sceglie e non lo vede nel passo di conferma; lo
 * incontra solo nel titolo dello stato e quando una notifica non arriva, dove
 * sceglie se riprovare o mandarla per email questa volta (S3).
 *
 * L'invio multiplo non ha un endpoint suo: chiama quello singolo una ricevuta
 * alla volta, come l'incontro di gruppo della spec 010. Così l'avanzamento e
 * l'esito sono per riga, un fallimento a metà lascia partite quelle già
 * partite, e si riprova solo il resto.
 */

import { useState, type CSSProperties } from 'react';
import { MailCheck, MailWarning } from 'lucide-react';
import type { createApiClient, Documento, UltimoInvio } from '../api/client';
import Modal from './Modal';
import Avviso from './Avviso';
import { codiceRicevuta } from '../utils/ricevuta';
import { indirizzoValido } from '../utils/email';
import { descriviInvio, inviaUna, notificaNonConsegnata, type DaInviare } from '../utils/invio';
import { messaggioErrore } from '../utils/errori';
import { MOTIVO_EMAIL_NON_CONFIGURATA } from '../hooks/useEmailRicevute';
import { ui } from '../styles/ui';
import { theme } from '../theme';

type Api = ReturnType<typeof createApiClient>;

/** Al più tante ricevute in un invio multiplo: lontano dai limiti giornalieri delle caselle. */
export const MAX_INVIO_MULTIPLO = 50;

/** La cella con lo stato: niente se mai inviata, busta con spunta o con avviso. */
export function StatoInvio({ invio }: { invio: UltimoInvio | null }) {
  if (!invio) return null;
  const ok = invio.esito === 'inviato';
  const testo = descriviInvio(invio);
  const Icona = ok ? MailCheck : MailWarning;
  return (
    <span title={testo} aria-label={testo} role='img' style={{ ...styles.stato, color: ok ? theme.success : theme.danger }}>
      <Icona size={18} aria-hidden='true' focusable='false' />
    </span>
  );
}

/**
 * L'invio per email di una ricevuta che va come notifica, solo per quella
 * volta (spec 019, S3; spec 020, R10–R15): campo con l'email della scheda,
 * modificabile, e Invia per email.
 *
 * Dove la notifica non è stata consegnata il campo è già aperto. Dove risulta
 * partita sta dietro un link chiuso: "consegnata" vuol dire solo che i servizi
 * push l'hanno accettata, non che il socio l'abbia vista, e lo sa solo
 * l'admin. Chiuso, perché nel caso normale l'email non è un'alternativa alla
 * pari della notifica che il socio ha scelto.
 */
export function InvioPerEmail({ api, documento, emailProposta, emailConfigurata, aperto: apertoIniziale = false, onInviata }: {
  api: Api;
  documento: DaInviare;
  emailProposta: string;
  emailConfigurata: boolean | null;
  aperto?: boolean;
  onInviata: (invio: UltimoInvio) => void;
}) {
  const [aperto, setAperto] = useState(apertoIniziale);
  const [destinatario, setDestinatario] = useState(emailProposta);
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState('');
  const pulito = destinatario.trim();
  const spento = !emailConfigurata || !indirizzoValido(pulito) || inCorso;
  const motivo = emailConfigurata === false
    ? MOTIVO_EMAIL_NON_CONFIGURATA
    : !indirizzoValido(pulito) ? (pulito ? 'L\'indirizzo email non è valido' : 'Scrivi a chi inviare la ricevuta') : undefined;

  if (!aperto) {
    return (
      <button type='button' style={styles.link} onClick={() => setAperto(true)} aria-expanded={false}>
        La notifica non è arrivata? Mandala per email
      </button>
    );
  }

  const invia = async () => {
    setInCorso(true);
    setErrore('');
    try {
      const invio = await inviaUna(api, { ...documento, canale_invio: 'push' }, pulito, true);
      onInviata(invio);
      if (invio.esito === 'errore') setErrore(invio.errore ?? 'Invio non riuscito');
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  return (
    <div style={styles.nonConsegnata}>
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      <label style={styles.campo}>
        {apertoIniziale ? 'Oppure mandala per email a' : 'Mandala per email a'}
        <input
          type='email'
          style={ui.input}
          value={destinatario}
          onChange={e => setDestinatario(e.target.value)}
          placeholder='indirizzo@esempio.it'
          autoComplete='off'
          maxLength={254}
          disabled={!emailConfigurata}
        />
        <span style={styles.nota}>Solo per questa volta: il socio continua a ricevere le prossime come ha scelto.</span>
      </label>
      <div style={styles.azioniRiga}>
        <button
          type='button'
          style={{ ...ui.btn, ...(spento ? ui.btnDisabilitato : {}) }}
          onClick={invia}
          disabled={spento}
          title={motivo}
        >
          {inCorso ? 'Invio...' : 'Invia per email'}
        </button>
      </div>
      {emailConfigurata === false && <p style={styles.nota}>{MOTIVO_EMAIL_NON_CONFIGURATA}.</p>}
    </div>
  );
}

/**
 * Dopo una notifica non consegnata (spec 019, S3): Riprova, o Invia per email
 * all'indirizzo della scheda, modificabile. Nel passo finale dell'emissione e
 * nella finestra Invia della riga. Dopo una Riprova riuscita l'invio per email
 * resta (spec 020, R12): la notifica può risultare partita e non arrivare.
 */
export function AzioniNotificaNonConsegnata({ api, documento, emailProposta, emailConfigurata, onInviata }: {
  api: Api;
  documento: DaInviare;
  emailProposta: string;
  emailConfigurata: boolean | null;
  onInviata: (invio: UltimoInvio) => void;
}) {
  const [inCorso, setInCorso] = useState(false);
  const [riuscita, setRiuscita] = useState(false);
  const [errore, setErrore] = useState('');

  const riprova = async () => {
    setInCorso(true);
    setErrore('');
    try {
      const invio = await inviaUna(api, { ...documento, canale_invio: 'push' });
      onInviata(invio);
      if (invio.esito === 'errore') setErrore(invio.errore ?? 'Invio non riuscito');
      else setRiuscita(true);
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  return (
    <div style={styles.nonConsegnata}>
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      {riuscita ? (
        <p style={{ ...styles.riga, margin: 0, color: theme.success }}>Notifica inviata di nuovo.</p>
      ) : (
        <div style={styles.azioniRiga}>
          <button
            type='button'
            style={{ ...ui.btnSecondary, ...(inCorso ? ui.btnDisabilitato : {}) }}
            onClick={riprova}
            disabled={inCorso}
          >
            {inCorso ? 'Invio...' : 'Riprova la notifica'}
          </button>
        </div>
      )}
      <InvioPerEmail
        api={api}
        documento={documento}
        emailProposta={emailProposta}
        emailConfigurata={emailConfigurata}
        aperto={!riuscita}
        key={riuscita ? 'dopo-riprova' : 'non-consegnata'}
        onInviata={onInviata}
      />
    </div>
  );
}

/**
 * (Re)invio di una ricevuta. Per email, con l'indirizzo proposto e
 * modificabile (spec 017, S4); come notifica, senza niente da scrivere, e
 * dopo una notifica non consegnata con Riprova / Invia per email (spec 019).
 * Come notifica c'è sempre anche la via dell'email, dietro un link (spec 020).
 */
export function ModaleInvio({ api, documento, emailConfigurata, onInviata, onChiudi }: {
  api: Api;
  documento: Documento;
  emailConfigurata: boolean | null;
  onInviata: (invio: UltimoInvio) => void;
  onChiudi: () => void;
}) {
  const [destinatario, setDestinatario] = useState(documento.email_proposta ?? '');
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState('');
  // L'ultimo tentativo visto da questa finestra: dopo una notifica non
  // consegnata qui dentro, compaiono Riprova e Invia per email.
  const [ultimo, setUltimo] = useState(documento.ultimo_invio);
  const codice = codiceRicevuta(documento.anno, documento.numero);
  const pulito = destinatario.trim();
  const perNotifica = documento.canale_invio === 'push';
  const gia = ultimo?.esito === 'inviato' ? ultimo : null;

  // Dopo una notifica non consegnata (all'apertura o premendo Invia la
  // notifica) la finestra passa a Riprova / Invia per email, e ci resta: si
  // chiude solo con l'email partita, mentre una Riprova riuscita la lascia
  // aperta con l'email ancora a portata (spec 020, R12).
  const [nonConsegnata, setNonConsegnata] = useState(perNotifica && notificaNonConsegnata(ultimo));
  const registra = (invio: UltimoInvio) => {
    setUltimo(invio);
    onInviata(invio);
    if (invio.esito === 'inviato') onChiudi();
    if (notificaNonConsegnata(invio)) setNonConsegnata(true);
  };
  const registraDopoNonConsegnata = (invio: UltimoInvio) => {
    setUltimo(invio);
    onInviata(invio);
    if (invio.esito === 'inviato' && invio.canale === 'email') onChiudi();
  };

  const invia = async () => {
    setInCorso(true);
    setErrore('');
    try {
      const invio = await inviaUna(api, documento, perNotifica ? undefined : pulito);
      registra(invio);
      if (invio.esito === 'errore' && !notificaNonConsegnata(invio)) setErrore(invio.errore ?? 'Invio non riuscito');
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  // Notifica non consegnata: le azioni sono nel corpo, il piede ha solo Chiudi.
  if (nonConsegnata && ultimo) {
    return (
      <Modal
        title={`Invia la ricevuta ${codice}`}
        width={440}
        onClose={onChiudi}
        footer={<button type='button' style={ui.btnSecondary} onClick={onChiudi}>Chiudi</button>}
      >
        <p style={styles.riga}><strong>{documento.intestatario}</strong> — {documento.causale}</p>
        <p style={{ ...styles.riga, color: notificaNonConsegnata(ultimo) ? theme.danger : theme.success }}>{descriviInvio(ultimo)}</p>
        <AzioniNotificaNonConsegnata
          api={api}
          documento={documento}
          emailProposta={documento.email_proposta ?? ''}
          emailConfigurata={emailConfigurata}
          onInviata={registraDopoNonConsegnata}
        />
      </Modal>
    );
  }

  const spento = inCorso || (!perNotifica && (!indirizzoValido(pulito) || !emailConfigurata));

  return (
    <Modal
      title={`Invia la ricevuta ${codice}`}
      width={440}
      onClose={() => { if (!inCorso) onChiudi(); }}
      footer={
        <>
          <button type='button' style={ui.btnSecondary} onClick={onChiudi} disabled={inCorso}>Annulla</button>
          <button
            type='button'
            style={{ ...ui.btn, ...(spento ? ui.btnDisabilitato : {}) }}
            onClick={invia}
            disabled={spento}
            title={!perNotifica && emailConfigurata === false ? MOTIVO_EMAIL_NON_CONFIGURATA : undefined}
          >
            {inCorso ? 'Invio...' : perNotifica ? 'Invia la notifica' : 'Invia'}
          </button>
        </>
      }
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      <p style={styles.riga}><strong>{documento.intestatario}</strong> — {documento.causale}</p>
      {gia && (
        <p style={styles.gia}>
          {descriviInvio(gia)}: premendo Invia {gia.canale === 'push' ? 'parte una seconda notifica' : 'parte una seconda email'}.
        </p>
      )}
      {perNotifica ? (
        <>
          <p style={styles.riga}>La ricevuta arriva al socio come ha scelto: non serve un indirizzo.</p>
          <InvioPerEmail
            api={api}
            documento={documento}
            emailProposta={documento.email_proposta ?? ''}
            emailConfigurata={emailConfigurata}
            onInviata={registra}
          />
        </>
      ) : (
        <label style={styles.campo}>
          Invia a
          <input
            type='email'
            style={ui.input}
            value={destinatario}
            onChange={e => setDestinatario(e.target.value)}
            placeholder='indirizzo@esempio.it'
            autoFocus
            autoComplete='off'
            maxLength={254}
          />
          <span style={styles.nota}>
            {documento.socio_id
              ? 'È l\'email del socio: puoi cambiarla per questo invio, la sua scheda resta com\'è.'
              : 'Una ricevuta libera non ha una scheda: l\'indirizzo resta solo come ultimo usato.'}
          </span>
        </label>
      )}
    </Modal>
  );
}

type Esito = { stato: 'attesa' | 'inviata' | 'errore'; messaggio?: string; notifica?: boolean };

/**
 * Invio di più ricevute insieme (spec 017, S5). Tre passi: la conferma, che
 * dice quante partono e quali no; l'invio, una alla volta; il riepilogo.
 * All'uscita le non riuscite (notifiche non consegnate comprese) restano
 * selezionate, per riprovare solo quelle.
 */
export function ModaleInvioMultiplo({ api, documenti, emailConfigurata, onInviata, onFine }: {
  api: Api;
  /** Le ricevute selezionate, nell'ordine dell'elenco. */
  documenti: Documento[];
  emailConfigurata: boolean | null;
  onInviata: (id: string, invio: UltimoInvio) => void;
  /** Gli id da lasciare selezionati: le non riuscite, o tutte se si annulla. */
  onFine: (daRiprovare: string[]) => void;
}) {
  const [includiGia, setIncludiGia] = useState(false);
  const [fase, setFase] = useState<'conferma' | 'invio' | 'fine'>('conferma');
  const [esiti, setEsiti] = useState<Record<string, Esito>>({});

  // Una ricevuta che andrà come notifica non ha bisogno di un indirizzo né
  // della casella; una che andrà per email sì.
  const perEmail = (d: Documento) => d.canale_invio !== 'push';
  const senzaIndirizzo = documenti.filter(d => perEmail(d) && !d.email_proposta);
  const senzaCasella = emailConfigurata ? [] : documenti.filter(d => perEmail(d) && d.email_proposta);
  const inviabili = documenti.filter(d => !perEmail(d) || (d.email_proposta && emailConfigurata));
  const gia = inviabili.filter(d => d.ultimo_invio?.esito === 'inviato');
  const daInviare = inviabili.filter(d => includiGia || d.ultimo_invio?.esito !== 'inviato');
  const troppe = daInviare.length > MAX_INVIO_MULTIPLO;

  const avvia = async () => {
    setFase('invio');
    setEsiti(Object.fromEntries(daInviare.map(d => [d.id, { stato: 'attesa' } as Esito])));
    // In sequenza: in parallelo si arriverebbe ai limiti della casella, e
    // l'ordine dell'esito non sarebbe quello dell'elenco.
    for (const d of daInviare) {
      let esito: Esito;
      try {
        const invio = await inviaUna(api, d);
        onInviata(d.id, invio);
        esito = invio.esito === 'inviato'
          ? { stato: 'inviata' }
          : { stato: 'errore', messaggio: invio.errore ?? '', notifica: invio.canale === 'push' };
      } catch (e) {
        esito = { stato: 'errore', messaggio: messaggioErrore(e) };
      }
      setEsiti(prima => ({ ...prima, [d.id]: esito }));
    }
    setFase('fine');
  };

  const valori = Object.values(esiti);
  const fatte = valori.filter(e => e.stato !== 'attesa').length;
  const riuscite = valori.filter(e => e.stato === 'inviata').length;
  const nonRiuscite = daInviare.filter(d => esiti[d.id]?.stato === 'errore').map(d => d.id);
  const notificheNonConsegnate = valori.filter(e => e.stato === 'errore' && e.notifica).length;

  const chiudi = () => {
    if (fase === 'invio') return;
    onFine(fase === 'fine' ? nonRiuscite : documenti.map(d => d.id));
  };

  const nome = (d: Documento) => `${codiceRicevuta(d.anno, d.numero)} — ${d.intestatario}`;

  return (
    <Modal
      title={fase === 'conferma' ? 'Invia le ricevute selezionate' : fase === 'invio' ? 'Invio in corso' : 'Invio concluso'}
      width={520}
      onClose={chiudi}
      footer={
        fase === 'conferma' ? (
          <>
            <button type='button' style={ui.btnSecondary} onClick={chiudi}>Annulla</button>
            <button
              type='button'
              style={{ ...ui.btn, ...(daInviare.length === 0 || troppe ? ui.btnDisabilitato : {}) }}
              onClick={avvia}
              disabled={daInviare.length === 0 || troppe}
              title={troppe ? `Al massimo ${MAX_INVIO_MULTIPLO} ricevute per volta` : undefined}
            >
              Invia {daInviare.length}
            </button>
          </>
        ) : (
          <button type='button' style={{ ...ui.btn, ...(fase === 'invio' ? ui.btnDisabilitato : {}) }} onClick={chiudi} disabled={fase === 'invio'}>
            Chiudi
          </button>
        )
      }
    >
      {fase === 'conferma' ? (
        <>
          <p style={styles.riga}>
            Partono <strong>{daInviare.length}</strong> {daInviare.length === 1 ? 'ricevuta' : 'ricevute'}, ciascuna
            come ha scelto il socio: per email o come notifica nell'app.
          </p>
          {troppe && (
            <p style={{ ...styles.riga, color: theme.danger }}>
              Al massimo {MAX_INVIO_MULTIPLO} per volta: togli qualche ricevuta dalla selezione.
            </p>
          )}
          {gia.length > 0 && (
            <label style={styles.casella}>
              <input type='checkbox' checked={includiGia} onChange={e => setIncludiGia(e.target.checked)} />
              Includi anche le {gia.length} già inviate (riceveranno un secondo invio)
            </label>
          )}
          {senzaIndirizzo.length > 0 && (
            <>
              <p style={styles.riga}>
                Saltate perché senza indirizzo ({senzaIndirizzo.length}): mandale una alla volta, scrivendo
                l'indirizzo, o aggiungilo alla scheda del socio.
              </p>
              <ul style={styles.elenco}>
                {senzaIndirizzo.map(d => <li key={d.id}>{nome(d)}</li>)}
              </ul>
            </>
          )}
          {senzaCasella.length > 0 && (
            <>
              <p style={styles.riga}>
                Saltate perché vanno per email e la casella non è configurata ({senzaCasella.length}).
              </p>
              <ul style={styles.elenco}>
                {senzaCasella.map(d => <li key={d.id}>{nome(d)}</li>)}
              </ul>
            </>
          )}
        </>
      ) : (
        <>
          <p style={styles.riga}>
            {fase === 'invio'
              ? <>Invio {Math.min(fatte + 1, daInviare.length)} di {daInviare.length}…</>
              : <>
                  Inviate <strong>{riuscite}</strong>
                  {nonRiuscite.length > 0 && <>, non riuscite <strong>{nonRiuscite.length}</strong>
                    {notificheNonConsegnate > 0 && <> (di cui {notificheNonConsegnate} {notificheNonConsegnate === 1 ? 'notifica non consegnata' : 'notifiche non consegnate'}: dalla riga puoi riprovare o mandarle per email)</>}
                    : restano selezionate per riprovare</>}.
                </>}
          </p>
          <ul style={styles.elenco}>
            {daInviare.map(d => {
              const e = esiti[d.id];
              const testo = e?.stato === 'inviata'
                ? 'inviata'
                : e?.stato === 'errore'
                  ? `${e.notifica ? 'notifica non consegnata' : 'non riuscita'}: ${e.messaggio}`
                  : 'in attesa';
              return (
                <li key={d.id} style={{ color: e?.stato === 'errore' ? theme.danger : e?.stato === 'inviata' ? theme.success : '#6b7280' }}>
                  {nome(d)} — {testo}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Modal>
  );
}

const styles: Record<string, CSSProperties> = {
  stato: { display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle', marginRight: 4 },
  riga: { margin: '0 0 12px', fontSize: 14, color: '#374151', lineHeight: 1.5, overflowWrap: 'anywhere' },
  gia: { margin: '0 0 12px', fontSize: 13, color: '#92400e', background: '#fffbeb', padding: '8px 12px', borderRadius: 6, lineHeight: 1.5 },
  campo: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: '#555' },
  nota: { fontSize: 12, color: '#6b7280', margin: 0 },
  casella: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', margin: '0 0 12px', cursor: 'pointer' },
  elenco: { margin: '0 0 12px', paddingLeft: 20, fontSize: 13, lineHeight: 1.6, maxHeight: 240, overflowY: 'auto', overflowWrap: 'anywhere' },
  nonConsegnata: { display: 'flex', flexDirection: 'column', gap: 12 },
  azioniRiga: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  // Il link che apre l'invio per email: testo, non un bottone pieno, perché
  // è la via di riserva e non un'alternativa alla pari (spec 020).
  link: { background: 'none', border: 'none', padding: 0, color: theme.primary, fontSize: 13, textDecoration: 'underline', cursor: 'pointer', textAlign: 'left', alignSelf: 'flex-start' },
};
