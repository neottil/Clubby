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

import { useState, type CSSProperties, type FormEvent } from 'react';
import { MailCheck, MailWarning } from 'lucide-react';
import type { createApiClient, Documento, UltimoInvio } from '../api/client';
import Modal from './Modal';
import Avviso from './Avviso';
import BottoneConMenu, { type OpzioneMenu } from './BottoneConMenu';
import { codiceRicevuta } from '../utils/ricevuta';
import { indirizzoValido } from '../utils/email';
import { descriviInvio, inviaUna, notificaNonConsegnata, type DaInviare } from '../utils/invio';
import { messaggioErrore } from '../utils/errori';
import { MOTIVO_EMAIL_NON_CONFIGURATA } from '../hooks/useEmailRicevute';
import { ui } from '../styles/ui';
import Campo from './Campo';
import { useControlloForm, inviatoDaBottoneDiInvio, type ControlloForm } from '../hooks/useControlloForm';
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

type ModoNotifica = 'notifica' | 'email';

/**
 * Le due vie di una ricevuta che va come notifica (spec 020, R10–R15): la
 * notifica, come ha scelto il socio, o l'email solo per quella volta. Un
 * bottone con menu, come "Crea e invia" / "Crea" nella creazione: la notifica
 * è la scelta proposta, l'email si sceglie dal menu e fa comparire il campo.
 *
 * L'email c'è sempre, anche dopo una notifica consegnata: "consegnata" vuol
 * dire solo che i servizi push l'hanno accettata, non che il socio l'abbia
 * vista, e lo sa solo l'admin.
 */
function opzioniNotifica(notificaFallita: boolean, emailConfigurata: boolean | null): OpzioneMenu<ModoNotifica>[] {
  return [
    { valore: 'notifica', etichetta: notificaFallita ? 'Riprova la notifica' : 'Invia la notifica' },
    {
      valore: 'email',
      etichetta: 'Invia per email',
      disabilitata: emailConfigurata === false,
      motivo: emailConfigurata === false ? MOTIVO_EMAIL_NON_CONFIGURATA : undefined,
    },
  ];
}

/**
 * Messaggio sotto il campo Invia a quando l'indirizzo non va (spec 022, R26),
 * o null se si può inviare. Il bottone non si spegne più per l'indirizzo (R29).
 */
function erroreIndirizzo(pulito: string): string | null {
  if (indirizzoValido(pulito)) return null;
  return pulito ? 'L\'indirizzo non è valido: scrivilo come nome@esempio.it.' : 'Scrivi a chi inviare la ricevuta.';
}

/** Il campo Invia a, con la nota che dice che cosa succede all'indirizzo. */
function CampoInviaA({ controllo, valore, onCambia, nota }: {
  controllo: ControlloForm<'destinatario'>;
  valore: string;
  onCambia: (v: string) => void;
  nota: string;
}) {
  return (
    <Campo controllo={controllo} nome='destinatario' etichetta='Invia a' obbligatorio sotto={<p style={styles.nota}>{nota}</p>}>
      {attributi => (
        <input
          {...attributi}
          type='email'
          style={ui.input}
          value={valore}
          onChange={e => onCambia(e.target.value)}
          placeholder='indirizzo@esempio.it'
          autoFocus
          data-autofocus
          autoComplete='off'
          maxLength={254}
        />
      )}
    </Campo>
  );
}

const NOTA_UNA_VOLTA = 'Solo per questa volta: il socio continua a ricevere le prossime come ha scelto.';

/**
 * Notifica o email, nel corpo del passo finale dell'emissione (spec 019 S3,
 * spec 020): dopo una notifica non consegnata il bottone propone Riprova la
 * notifica, dopo una consegnata Invia la notifica; in entrambi i casi dal menu
 * si sceglie Invia per email.
 */
export function InvioNotificaOEmail({ api, documento, emailProposta, emailConfigurata, notificaFallita, onInviata }: {
  api: Api;
  documento: DaInviare;
  emailProposta: string;
  emailConfigurata: boolean | null;
  notificaFallita: boolean;
  onInviata: (invio: UltimoInvio) => void;
}) {
  const [modo, setModo] = useState<ModoNotifica>('notifica');
  const [destinatario, setDestinatario] = useState(emailProposta);
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState('');
  const pulito = destinatario.trim();
  const perEmail = modo === 'email';
  const spento = perEmail && !emailConfigurata;
  const controllo = useControlloForm({ destinatario: perEmail ? erroreIndirizzo(pulito) : null });

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || inCorso || spento || !controllo.valido()) return;
    void invia();
  };

  const invia = async () => {
    setInCorso(true);
    setErrore('');
    try {
      const invio = await inviaUna(api, { ...documento, canale_invio: 'push' }, perEmail ? pulito : undefined, perEmail);
      onInviata(invio);
      if (invio.esito === 'errore') setErrore(invio.errore ?? 'Invio non riuscito');
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  return (
    <form noValidate onSubmit={onSubmit} aria-label='Invio della ricevuta' style={styles.nonConsegnata}>
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      {perEmail && <CampoInviaA controllo={controllo} valore={destinatario} onCambia={setDestinatario} nota={NOTA_UNA_VOLTA} />}
      <div style={styles.azioniRiga}>
        <BottoneConMenu
          opzioni={opzioniNotifica(notificaFallita, emailConfigurata)}
          valore={modo}
          onCambia={setModo}
          invia
          disabled={spento}
          title={spento ? MOTIVO_EMAIL_NON_CONFIGURATA : undefined}
          inCorso={inCorso}
          testoInCorso='Invio...'
        />
      </div>
    </form>
  );
}

/**
 * (Re)invio di una ricevuta. Per email, con l'indirizzo proposto e
 * modificabile (spec 017, S4). Come notifica, con il bottone con menu Invia la
 * notifica (o Riprova la notifica, dopo una non consegnata) / Invia per email,
 * solo per quella volta (spec 019 S3, spec 020).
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
  // consegnata qui dentro, il bottone diventa Riprova la notifica.
  const [ultimo, setUltimo] = useState(documento.ultimo_invio);
  const [modo, setModo] = useState<ModoNotifica>('notifica');
  const codice = codiceRicevuta(documento.anno, documento.numero);
  const pulito = destinatario.trim();
  const perNotifica = documento.canale_invio === 'push';
  // Con la notifica scelta non serve un indirizzo; con l'email (unica via, o
  // scelta dal menu per questa volta) sì.
  const perEmail = !perNotifica || modo === 'email';
  const fallita = perNotifica && notificaNonConsegnata(ultimo);
  const gia = ultimo?.esito === 'inviato' ? ultimo : null;

  const invia = async () => {
    setInCorso(true);
    setErrore('');
    try {
      const invio = await inviaUna(api, documento, perEmail ? pulito : undefined, perNotifica && perEmail);
      setUltimo(invio);
      onInviata(invio);
      if (invio.esito === 'inviato') onChiudi();
      else if (!notificaNonConsegnata(invio)) setErrore(invio.errore ?? 'Invio non riuscito');
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  // Finché non si sa se la casella è configurata (null) l'email non parte.
  // L'indirizzo sbagliato non spegne il bottone: lo dice il messaggio sotto
  // il campo all'invio (spec 022, R26 e R29).
  const motivo = perEmail && emailConfigurata === false ? MOTIVO_EMAIL_NON_CONFIGURATA : undefined;
  const spento = perEmail && !emailConfigurata;
  const controllo = useControlloForm({ destinatario: perEmail ? erroreIndirizzo(pulito) : null });

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || inCorso || spento || !controllo.valido()) return;
    void invia();
  };

  return (
    <Modal
      title={`Invia la ricevuta ${codice}`}
      width={440}
      onClose={() => { if (!inCorso) onChiudi(); }}
      onSubmit={onSubmit}
      footer={
        <>
          <button type='button' style={ui.btnSecondary} onClick={onChiudi} disabled={inCorso}>Annulla</button>
          {perNotifica ? (
            <BottoneConMenu
              opzioni={opzioniNotifica(fallita, emailConfigurata)}
              valore={modo}
              onCambia={setModo}
              invia
              disabled={spento}
              title={motivo}
              inCorso={inCorso}
              testoInCorso='Invio...'
            />
          ) : (
            <button
              type='submit'
              style={{ ...ui.btn, ...(inCorso || spento ? ui.btnDisabilitato : {}) }}
              disabled={inCorso || spento}
              title={motivo}
            >
              {inCorso ? 'Invio...' : 'Invia'}
            </button>
          )}
        </>
      }
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      <p style={styles.riga}><strong>{documento.intestatario}</strong> — {documento.causale}</p>
      {fallita && ultimo && <p style={{ ...styles.riga, color: theme.danger }}>{descriviInvio(ultimo)}</p>}
      {gia && (
        <p style={styles.gia}>
          {descriviInvio(gia)}: premendo {!perNotifica
            ? (gia.canale === 'push' ? 'Invia parte un\'email' : 'Invia parte una seconda email')
            : perEmail ? 'Invia per email la ricevuta arriva anche per email' : 'Invia la notifica parte una seconda notifica'}.
        </p>
      )}
      {perNotifica && !perEmail ? (
        <p style={styles.riga}>La ricevuta arriva al socio come ha scelto: non serve un indirizzo.</p>
      ) : (
        <CampoInviaA
          controllo={controllo}
          valore={destinatario}
          onCambia={setDestinatario}
          nota={perNotifica
            ? NOTA_UNA_VOLTA
            : documento.socio_id
              ? 'È l\'email del socio: puoi cambiarla per questo invio, la sua scheda resta com\'è.'
              : 'Una ricevuta libera non ha una scheda: l\'indirizzo resta solo come ultimo usato.'}
        />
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
  nota: { fontSize: 12, color: '#6b7280', margin: '6px 0 0' },
  casella: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', margin: '0 0 12px', cursor: 'pointer' },
  elenco: { margin: '0 0 12px', paddingLeft: 20, fontSize: 13, lineHeight: 1.6, maxHeight: 240, overflowY: 'auto', overflowWrap: 'anywhere' },
  nonConsegnata: { display: 'flex', flexDirection: 'column', gap: 12 },
  azioniRiga: { display: 'flex', gap: 8, flexWrap: 'wrap' },
};
