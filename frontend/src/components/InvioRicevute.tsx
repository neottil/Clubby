/**
 * L'invio per email dalle Ricevute emesse (spec 017): lo stato dell'ultimo
 * tentativo in una cella, il reinvio di una ricevuta, l'invio di più ricevute.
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
import { ApiError } from '../api/client';
import { codiceRicevuta } from '../utils/ricevuta';
import { indirizzoValido, quandoInviata } from '../utils/email';
import { messaggioErrore } from '../utils/errori';
import { ui } from '../styles/ui';
import { theme } from '../theme';

type Api = ReturnType<typeof createApiClient>;

/** Al più tante ricevute in un invio multiplo: lontano dai limiti giornalieri delle caselle. */
export const MAX_INVIO_MULTIPLO = 50;

/**
 * Invia una ricevuta e restituisce l'ultimo tentativo da mostrare sulla riga.
 * Un 502 è un tentativo arrivato al server di posta e fallito, che il backend
 * ha registrato: diventa una riga in errore. Gli altri errori (indirizzo
 * mancante, casella non pronta) non lasciano traccia e si rilanciano.
 */
async function inviaUna(api: Api, documento: Documento, destinatario?: string): Promise<UltimoInvio> {
  try {
    return await api.inviaDocumento(documento.id, destinatario);
  } catch (e) {
    if (e instanceof ApiError && e.status === 502) {
      return {
        inviato_il: new Date().toISOString(),
        destinatario: destinatario ?? documento.email_proposta ?? '',
        esito: 'errore',
        errore: e.message,
      };
    }
    throw e;
  }
}

/** La cella con lo stato: niente se mai inviata, busta con spunta o con avviso. */
export function StatoInvio({ invio }: { invio: UltimoInvio | null }) {
  if (!invio) return null;
  const ok = invio.esito === 'inviato';
  const testo = ok
    ? `Inviata a ${invio.destinatario} il ${quandoInviata(invio.inviato_il)}`
    : `Invio a ${invio.destinatario} non riuscito il ${quandoInviata(invio.inviato_il)}: ${invio.errore ?? ''}`;
  const Icona = ok ? MailCheck : MailWarning;
  return (
    <span title={testo} aria-label={testo} role='img' style={{ ...styles.stato, color: ok ? theme.success : theme.danger }}>
      <Icona size={18} aria-hidden='true' focusable='false' />
    </span>
  );
}

/** Reinvio di una ricevuta, con l'indirizzo proposto e modificabile (S4). */
export function ModaleInvio({ api, documento, onInviata, onChiudi }: {
  api: Api;
  documento: Documento;
  onInviata: (invio: UltimoInvio) => void;
  onChiudi: () => void;
}) {
  const [destinatario, setDestinatario] = useState(documento.email_proposta ?? '');
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState('');
  const codice = codiceRicevuta(documento.anno, documento.numero);
  const pulito = destinatario.trim();
  const gia = documento.ultimo_invio?.esito === 'inviato' ? documento.ultimo_invio : null;

  const invia = async () => {
    setInCorso(true);
    setErrore('');
    try {
      const invio = await inviaUna(api, documento, pulito);
      onInviata(invio);
      if (invio.esito === 'inviato') onChiudi();
      else setErrore(invio.errore ?? 'Invio non riuscito');
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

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
            style={{ ...ui.btn, ...(!indirizzoValido(pulito) || inCorso ? ui.btnDisabilitato : {}) }}
            onClick={invia}
            disabled={!indirizzoValido(pulito) || inCorso}
          >
            {inCorso ? 'Invio...' : 'Invia'}
          </button>
        </>
      }
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      <p style={styles.riga}><strong>{documento.intestatario}</strong> — {documento.causale}</p>
      {gia && (
        <p style={styles.gia}>
          Già inviata a <strong>{gia.destinatario}</strong> il {quandoInviata(gia.inviato_il)}: premendo Invia
          parte una seconda email.
        </p>
      )}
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
    </Modal>
  );
}

type Esito = { stato: 'attesa' | 'inviata' | 'errore'; messaggio?: string };

/**
 * Invio di più ricevute insieme (S5). Tre passi: la conferma, che dice quante
 * partono e quali no; l'invio, una alla volta; il riepilogo. All'uscita le non
 * riuscite restano selezionate, per riprovare solo quelle.
 */
export function ModaleInvioMultiplo({ api, documenti, onInviata, onFine }: {
  api: Api;
  /** Le ricevute selezionate, nell'ordine dell'elenco. */
  documenti: Documento[];
  onInviata: (id: string, invio: UltimoInvio) => void;
  /** Gli id da lasciare selezionati: le non riuscite, o tutte se si annulla. */
  onFine: (daRiprovare: string[]) => void;
}) {
  const [includiGia, setIncludiGia] = useState(false);
  const [fase, setFase] = useState<'conferma' | 'invio' | 'fine'>('conferma');
  const [esiti, setEsiti] = useState<Record<string, Esito>>({});

  const senzaIndirizzo = documenti.filter(d => !d.email_proposta);
  const gia = documenti.filter(d => d.email_proposta && d.ultimo_invio?.esito === 'inviato');
  const daInviare = documenti.filter(d => d.email_proposta && (includiGia || d.ultimo_invio?.esito !== 'inviato'));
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
        esito = invio.esito === 'inviato' ? { stato: 'inviata' } : { stato: 'errore', messaggio: invio.errore ?? '' };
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
            all'email del socio o, per le libere, all'ultimo indirizzo usato.
          </p>
          {troppe && (
            <p style={{ ...styles.riga, color: theme.danger }}>
              Al massimo {MAX_INVIO_MULTIPLO} per volta: togli qualche ricevuta dalla selezione.
            </p>
          )}
          {gia.length > 0 && (
            <label style={styles.casella}>
              <input type='checkbox' checked={includiGia} onChange={e => setIncludiGia(e.target.checked)} />
              Includi anche le {gia.length} già inviate (riceveranno una seconda email)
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
        </>
      ) : (
        <>
          <p style={styles.riga}>
            {fase === 'invio'
              ? <>Invio {Math.min(fatte + 1, daInviare.length)} di {daInviare.length}…</>
              : <>Inviate <strong>{riuscite}</strong>{nonRiuscite.length > 0 && <>, non riuscite <strong>{nonRiuscite.length}</strong>: restano selezionate per riprovare</>}.</>}
          </p>
          <ul style={styles.elenco}>
            {daInviare.map(d => {
              const e = esiti[d.id];
              return (
                <li key={d.id} style={{ color: e?.stato === 'errore' ? theme.danger : e?.stato === 'inviata' ? theme.success : '#6b7280' }}>
                  {nome(d)} — {e?.stato === 'inviata' ? 'inviata' : e?.stato === 'errore' ? `non riuscita: ${e.messaggio}` : 'in attesa'}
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
  nota: { fontSize: 12, color: '#6b7280' },
  casella: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', margin: '0 0 12px', cursor: 'pointer' },
  elenco: { margin: '0 0 12px', paddingLeft: 20, fontSize: 13, lineHeight: 1.6, maxHeight: 240, overflowY: 'auto', overflowWrap: 'anywhere' },
};
