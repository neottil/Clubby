/**
 * Card "Notifiche" di Impostazioni (spec 023, R39): col modulo Calendario,
 * per ogni account. Qui si attivano le notifiche su questo dispositivo (con la
 * prova "L'hai vista?" della spec 019) e si scelgono gli avvisi programmati:
 * il riepilogo del giorno per l'istruttore, i giorni di anticipo del
 * promemoria per chi ha una scheda socio.
 *
 * Gli avvisi immediati (nuovo incontro, spostato, annullato) non hanno
 * scelte: arrivano a ogni dispositivo attivato. Per questo la card dice
 * chiaramente quando non ce n'è nessuno.
 */

import { useEffect, useId, useState, type CSSProperties } from 'react';
import { BellRing, Trash2 } from 'lucide-react';
import type { createApiClient, PreferenzeCalendario } from '../api/client';
import CardCollassabile from './CardCollassabile';
import BottoneIcona from './BottoneIcona';
import Avviso from './Avviso';
import { Istruzioni } from './CardLeTueRicevute';
import { config } from '../config';
import { messaggioErrore } from '../utils/errori';
import { dataItaliana } from '../utils/formato';
import { installa, mostraIstruzioniIos, suSafariIos, useInstallabile } from '../utils/installazione';
import {
  chiediPermesso, disponibilita, idQuestoDispositivo, iscrivi, permesso, provaNotifica, ATTESA_PROVA_MS,
} from '../utils/notifiche';
import { ui } from '../styles/ui';
import { theme } from '../theme';

type Api = ReturnType<typeof createApiClient>;

/** Il percorso di attivazione su questo dispositivo, come in "Le tue ricevute". */
type Fase =
  | { tipo: 'inCorso'; passo: string }
  | { tipo: 'vista?' }
  | { tipo: 'problema'; motivo: string };

const GIORNI = [1, 2, 3, 4, 5, 6, 7];

export default function CardNotificheCalendario({ api, apertaDiDefault = false }: { api: Api; apertaDiDefault?: boolean }) {
  const [pref, setPref] = useState<PreferenzeCalendario | null>(null);
  const [errore, setErrore] = useState('');
  const [successo, setSuccesso] = useState('');
  const [fase, setFase] = useState<Fase | null>(null);
  const [salvataggio, setSalvataggio] = useState(false);
  const installabile = useInstallabile();
  const idGiorni = useId();

  const disp = disponibilita();
  const questo = idQuestoDispositivo();
  const club = config.tenantName;

  const carica = async () => {
    try {
      setPref(await api.getPreferenzeCalendario());
    } catch (e) {
      setErrore(messaggioErrore(e));
    }
  };
  // Una volta all'apertura: poi la card ricarica da sé dopo ogni azione.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void carica(); }, []);

  const salva = async (body: { riepilogo?: boolean; giorni_promemoria?: number | null }, fatto: string) => {
    setSalvataggio(true);
    setErrore('');
    setSuccesso('');
    try {
      setPref(await api.aggiornaPreferenzeCalendario(body));
      setSuccesso(fatto);
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setSalvataggio(false);
    }
  };

  /**
   * Permesso, iscrizione, prova e attesa: tutto dentro il tocco, perché il
   * permesso si può chiedere solo lì.
   */
  const attiva = async () => {
    setErrore('');
    setSuccesso('');
    setFase({ tipo: 'inCorso', passo: 'Chiedo il permesso…' });
    try {
      const p = await chiediPermesso();
      if (p !== 'granted') {
        setFase({
          tipo: 'problema',
          motivo: p === 'denied'
            ? 'Le notifiche sono bloccate per questa app: vanno riattivate dalle impostazioni del telefono.'
            : 'Il permesso non è stato concesso.',
        });
        return;
      }
      setFase({ tipo: 'inCorso', passo: 'Registro questo dispositivo…' });
      const iscrizione = await iscrivi(api);
      await carica();
      setFase({ tipo: 'inCorso', passo: `Ti mando una notifica di prova: attendi fino a ${ATTESA_PROVA_MS / 1000} secondi…` });
      const arrivata = await provaNotifica(api, iscrizione.endpoint);
      setFase(arrivata ? { tipo: 'vista?' } : { tipo: 'problema', motivo: 'La notifica di prova non è arrivata entro 30 secondi.' });
    } catch (e) {
      setFase({ tipo: 'problema', motivo: messaggioErrore(e) });
    }
  };

  const togli = async (id: string) => {
    setErrore('');
    setSuccesso('');
    try {
      await api.togliDispositivo(id);
      await carica();
    } catch (e) {
      setErrore(messaggioErrore(e));
    }
  };

  if (!pref) {
    return (
      <CardCollassabile titolo='Notifiche' apertaDiDefault={apertaDiDefault}>
        {errore ? <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} /> : <p style={styles.nota}>Caricamento…</p>}
      </CardCollassabile>
    );
  }

  const n = pref.dispositivi.length;
  const questoAttivo = questo !== null && pref.dispositivi.some(d => d.id === questo) && permesso() === 'granted';
  const conScelte = pref.riepilogo || pref.giorni_promemoria !== null;

  return (
    <CardCollassabile
      titolo='Notifiche'
      riepilogo={n === 0 ? 'nessun dispositivo' : n === 1 ? '1 dispositivo' : `${n} dispositivi`}
      attenzione={n === 0 && conScelte}
      apertaDiDefault={apertaDiDefault}
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      {successo && <Avviso tipo='successo' messaggio={successo} onChiudi={() => setSuccesso('')} />}

      <p style={styles.testo}>
        Gli avvisi del calendario arrivano come notifica nell'app installata: quando un incontro viene creato,
        spostato o annullato, e quelli che scegli qui sotto.
      </p>

      {/* Questo dispositivo */}
      <div style={styles.riquadro}>
        {!disp.possibile ? (
          <>
            {disp.motivo === 'non-installata' && (
              <>
                <p style={styles.testo}>
                  Le notifiche si attivano solo dall'app installata: aprila dalla schermata Home (o installala) e torna qui.
                </p>
                {(installabile || suSafariIos()) && (
                  <button type='button' style={ui.btnSecondary} onClick={() => { if (installabile) void installa(); else mostraIstruzioniIos(); }}>
                    Installa l'app
                  </button>
                )}
              </>
            )}
            {disp.motivo === 'ios-vecchio' && (
              <p style={styles.testo}>
                Su iPhone le notifiche delle app installate arrivano da iOS 16.4: aggiorna il telefono da Impostazioni ›
                Generali › Aggiornamento software.
              </p>
            )}
            {disp.motivo === 'non-supportato' && (
              <p style={styles.testo}>Questo browser non supporta le notifiche delle app installate.</p>
            )}
          </>
        ) : fase?.tipo === 'inCorso' ? (
          <p style={styles.testo} role='status'>{fase.passo}</p>
        ) : fase?.tipo === 'vista?' ? (
          <>
            <p style={styles.testo}>Ti è arrivata una notifica di prova. <strong>L'hai vista comparire?</strong></p>
            <div style={styles.azioni}>
              <button
                type='button'
                style={ui.btn}
                onClick={() => { setFase(null); setSuccesso('Fatto: su questo dispositivo ti arriveranno gli avvisi del calendario.'); }}
              >
                Sì, l'ho vista
              </button>
              <button
                type='button'
                style={ui.btnSecondary}
                onClick={() => setFase({ tipo: 'problema', motivo: 'La notifica è arrivata al dispositivo ma non si è vista.' })}
              >
                No
              </button>
            </div>
          </>
        ) : fase?.tipo === 'problema' ? (
          <>
            <p style={{ ...styles.testo, color: theme.danger }}>{fase.motivo}</p>
            <Istruzioni club={club} />
            <div style={styles.azioni}>
              <button type='button' style={ui.btn} onClick={() => void attiva()}>Riprova</button>
              <button type='button' style={ui.btnSecondary} onClick={() => setFase(null)}>Lascia stare</button>
            </div>
          </>
        ) : questoAttivo ? (
          <>
            <p style={styles.testo}>Le notifiche sono attive su questo dispositivo.</p>
            <button type='button' style={ui.btnSecondary} onClick={() => void attiva()}>Invia una notifica di prova</button>
          </>
        ) : (
          <>
            <p style={styles.testo}>
              Tocca il bottone: il dispositivo ti chiederà il permesso, poi ti mandiamo una notifica di prova.
            </p>
            <button type='button' style={ui.btn} onClick={() => void attiva()}>
              <BellRing size={16} aria-hidden='true' style={{ verticalAlign: '-3px', marginRight: 6 }} />
              Attiva le notifiche su questo dispositivo
            </button>
          </>
        )}
      </div>

      {n > 0 ? (
        <>
          <p style={styles.testo}>Dispositivi con le notifiche attive:</p>
          <ul style={styles.elenco}>
            {pref.dispositivi.map(d => (
              <li key={d.id} style={styles.dispositivo}>
                <span>
                  {d.descrizione ?? 'Dispositivo'}
                  {d.id === questo && <strong> · questo dispositivo</strong>}
                  <span style={styles.nota}> dal {dataItaliana(d.created_at.slice(0, 10))}</span>
                </span>
                <BottoneIcona icona={Trash2} etichetta={`Togli ${d.descrizione ?? 'il dispositivo'}`} onClick={() => void togli(d.id)} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p style={{ ...styles.testo, ...(conScelte ? { color: theme.danger } : styles.nota) }}>
          Nessun dispositivo ha le notifiche attive: gli avvisi del calendario non ti arrivano.
        </p>
      )}

      {(pref.istruttore || pref.scheda) && <h3 style={styles.sottotitolo}>Avvisi programmati</h3>}

      {pref.istruttore && (
        <label style={styles.opzione}>
          <input
            type='checkbox'
            checked={pref.riepilogo}
            disabled={salvataggio}
            onChange={e => void salva(
              { riepilogo: e.target.checked },
              e.target.checked ? 'Fatto: ogni mattina riceverai gli incontri del giorno.' : 'Fatto: niente più riepilogo del mattino.',
            )}
          />
          <span>
            <strong>Riepilogo del giorno</strong>
            <span style={styles.nota}> Ogni mattina, una notifica con i tuoi incontri di oggi (solo nei giorni in cui ne hai).</span>
          </span>
        </label>
      )}

      {pref.scheda && (
        <div style={styles.campo}>
          <label htmlFor={idGiorni} style={styles.etichetta}>Promemoria degli incontri</label>
          <select
            id={idGiorni}
            style={{ ...ui.input, maxWidth: 260 }}
            value={pref.giorni_promemoria ?? ''}
            disabled={salvataggio}
            onChange={e => {
              const giorni = e.target.value === '' ? null : Number(e.target.value);
              void salva(
                { giorni_promemoria: giorni },
                giorni === null ? 'Fatto: niente promemoria.' : `Fatto: il promemoria ti arriverà ${giorni === 1 ? 'il giorno prima' : `${giorni} giorni prima`}.`,
              );
            }}
          >
            <option value=''>Nessun promemoria</option>
            {GIORNI.map(g => <option key={g} value={g}>{g === 1 ? 'Il giorno prima' : `${g} giorni prima`}</option>)}
          </select>
          <span style={styles.nota}>La mattina, un avviso degli incontri a cui partecipi come socio.</span>
        </div>
      )}
    </CardCollassabile>
  );
}

const styles: Record<string, CSSProperties> = {
  testo: { margin: '0 0 10px', fontSize: 14, color: '#374151', lineHeight: 1.5 },
  nota: { fontSize: 13, color: '#6b7280' },
  sottotitolo: { margin: '16px 0 10px', fontSize: 15, color: '#111827' },
  opzione: { display: 'flex', alignItems: 'flex-start', gap: 10, margin: '0 0 12px', fontSize: 14, lineHeight: 1.5, cursor: 'pointer' },
  campo: { display: 'flex', flexDirection: 'column', gap: 6, margin: '0 0 8px' },
  etichetta: { fontSize: 14, fontWeight: 600, color: '#374151' },
  riquadro: { background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 14px', margin: '4px 0 12px' },
  azioni: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  elenco: { margin: '0 0 10px', paddingLeft: 20, fontSize: 14, lineHeight: 1.6, color: '#374151' },
  dispositivo: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, listStyle: 'none', marginLeft: -20 },
};
