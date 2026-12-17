/**
 * Card "Le tue ricevute" di Impostazioni (spec 019, R21–R26): come il socio
 * riceve le ricevute che il club gli emette, per email o come notifica
 * nell'app installata.
 *
 * La notifica si sceglie solo dove può funzionare (app installata, Web Push
 * disponibile) e si salva solo dopo una prova che il socio conferma di aver
 * visto: una preferenza push che non arriva è una ricevuta persa. Finché la
 * prova non riesce la preferenza resta Email, e la card dice cosa controllare
 * sul telefono.
 */

import { useEffect, useState, type CSSProperties } from 'react';
import { BellRing, Trash2 } from 'lucide-react';
import type { createApiClient, Preferenze } from '../api/client';
import CardCollassabile from './CardCollassabile';
import BottoneIcona from './BottoneIcona';
import Avviso from './Avviso';
import { config } from '../config';
import { messaggioErrore } from '../utils/errori';
import { dataItaliana } from '../utils/formato';
import { installa, mostraIstruzioniIos, suSafariIos, useInstallabile } from '../utils/installazione';
import {
  chiediPermesso, disponibilita, idQuestoDispositivo, iscrivi, istruzioni, permesso, piattaforma, provaNotifica,
  ATTESA_PROVA_MS,
} from '../utils/notifiche';
import { ui } from '../styles/ui';
import { theme } from '../theme';

type Api = ReturnType<typeof createApiClient>;

/**
 * Il percorso di attivazione:
 *   pronto      si offre "Attiva le notifiche"
 *   inCorso     permesso, iscrizione, prova e attesa (fino a 30 secondi)
 *   vista?      la prova è arrivata al telefono: il socio dice se l'ha vista
 *   problema    permesso negato, prova non arrivata o non vista: istruzioni e Riprova
 */
type Fase =
  | { tipo: 'pronto' }
  | { tipo: 'inCorso'; passo: string }
  | { tipo: 'vista?' }
  | { tipo: 'problema'; motivo: string };

export default function CardLeTueRicevute({ api, apertaDiDefault = false }: { api: Api; apertaDiDefault?: boolean }) {
  const [pref, setPref] = useState<Preferenze | null>(null);
  const [errore, setErrore] = useState('');
  const [successo, setSuccesso] = useState('');
  // La card sta aprendo il percorso della notifica (scelta ma non ancora salvata).
  const [attivazione, setAttivazione] = useState<Fase | null>(null);
  const [salvataggio, setSalvataggio] = useState(false);
  const installabile = useInstallabile();

  const disp = disponibilita();
  const questo = idQuestoDispositivo();
  const club = config.tenantName;

  const carica = async () => {
    try {
      setPref(await api.getPreferenze());
    } catch (e) {
      setErrore(messaggioErrore(e));
    }
  };
  // Una volta all'apertura: poi la card ricarica da sé dopo ogni azione.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void carica(); }, []);

  const salva = async (invio_ricevute: 'email' | 'push') => {
    setSalvataggio(true);
    setErrore('');
    try {
      setPref(await api.aggiornaPreferenze({ invio_ricevute }));
      setSuccesso(invio_ricevute === 'push'
        ? 'Fatto: le prossime ricevute ti arriveranno come notifica.'
        : 'Fatto: le prossime ricevute ti arriveranno per email.');
      setAttivazione(null);
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setSalvataggio(false);
    }
  };

  /**
   * "Attiva le notifiche": tutto dentro il tocco, perché il permesso si può
   * chiedere solo lì. Poi iscrizione, prova e attesa.
   */
  const attiva = async () => {
    setErrore('');
    setSuccesso('');
    setAttivazione({ tipo: 'inCorso', passo: 'Chiedo il permesso…' });
    try {
      const p = await chiediPermesso();
      if (p !== 'granted') {
        setAttivazione({
          tipo: 'problema',
          motivo: p === 'denied'
            ? 'Le notifiche sono bloccate per questa app: vanno riattivate dalle impostazioni del telefono.'
            : 'Il permesso non è stato concesso.',
        });
        return;
      }
      setAttivazione({ tipo: 'inCorso', passo: 'Registro questo dispositivo…' });
      const iscrizione = await iscrivi(api);
      await carica();
      setAttivazione({ tipo: 'inCorso', passo: `Ti mando una notifica di prova: attendi fino a ${ATTESA_PROVA_MS / 1000} secondi…` });
      const arrivata = await provaNotifica(api, iscrizione.endpoint);
      setAttivazione(arrivata
        ? { tipo: 'vista?' }
        : { tipo: 'problema', motivo: 'La notifica di prova non è arrivata entro 30 secondi.' });
    } catch (e) {
      setAttivazione({ tipo: 'problema', motivo: messaggioErrore(e) });
    }
  };

  /** Notifica di prova a richiesta, con la notifica già attiva (R26). */
  const [provaInCorso, setProvaInCorso] = useState(false);
  const provaOra = async () => {
    setProvaInCorso(true);
    setErrore('');
    setSuccesso('');
    try {
      const iscrizione = await iscrivi(api);
      await carica();
      const arrivata = await provaNotifica(api, iscrizione.endpoint);
      if (arrivata) setSuccesso('Notifica di prova arrivata. Se non l\'hai vista, controlla le impostazioni qui sotto.');
      else setAttivazione({ tipo: 'problema', motivo: 'La notifica di prova non è arrivata entro 30 secondi.' });
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setProvaInCorso(false);
    }
  };

  const togli = async (id: string) => {
    setErrore('');
    try {
      await api.togliDispositivo(id);
      await carica();
    } catch (e) {
      setErrore(messaggioErrore(e));
    }
  };

  if (!pref) {
    return (
      <CardCollassabile titolo='Le tue ricevute' apertaDiDefault={apertaDiDefault}>
        {errore ? <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} /> : <p style={styles.nota}>Caricamento…</p>}
      </CardCollassabile>
    );
  }

  const conNotifica = pref.invio_ricevute === 'push';
  const sceltaPush = conNotifica || attivazione !== null;
  const senzaDispositivi = conNotifica && pref.dispositivi.length === 0;

  return (
    <CardCollassabile
      titolo='Le tue ricevute'
      riepilogo={conNotifica ? (senzaDispositivi ? 'notifica, nessun dispositivo' : 'come notifica') : 'per email'}
      attenzione={senzaDispositivi}
      apertaDiDefault={apertaDiDefault}
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      {successo && <Avviso tipo='successo' messaggio={successo} onChiudi={() => setSuccesso('')} />}

      <p style={styles.testo}>Come vuoi ricevere le ricevute che il club ti emette?</p>

      <label style={styles.opzione}>
        <input
          type='radio'
          name='invio-ricevute'
          checked={!sceltaPush}
          disabled={salvataggio}
          onChange={() => { if (conNotifica) void salva('email'); else setAttivazione(null); }}
        />
        <span>
          <strong>Email</strong>
          <span style={styles.nota}>
            {pref.email
              ? <> Arrivano a <strong>{pref.email}</strong>.</>
              : ' La tua scheda non ha un indirizzo email: l\'admin te ne chiederà uno a ogni invio.'}
          </span>
        </span>
      </label>

      <label style={{ ...styles.opzione, ...(disp.possibile || conNotifica ? {} : styles.spenta) }}>
        <input
          type='radio'
          name='invio-ricevute'
          checked={sceltaPush}
          disabled={!disp.possibile || salvataggio}
          onChange={() => { if (!conNotifica) setAttivazione({ tipo: 'pronto' }); }}
        />
        <span>
          <strong>Notifica nell'app</strong>
          <span style={styles.nota}> Ti arriva una notifica sul telefono; toccandola apri la ricevuta.</span>
        </span>
      </label>

      {!disp.possibile && (
        <div style={styles.riquadro}>
          {disp.motivo === 'non-installata' && (
            <>
              <p style={styles.testo}>
                La notifica si può scegliere solo dall'app installata: aprila dalla schermata Home (o installala) e
                torna qui.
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
        </div>
      )}

      {attivazione && (
        <div style={styles.riquadro}>
          {attivazione.tipo === 'pronto' && (
            <>
              <p style={styles.testo}>
                Tocca il bottone: il telefono ti chiederà il permesso, poi ti mandiamo una notifica di prova.
              </p>
              <button type='button' style={ui.btn} onClick={() => void attiva()}>
                <BellRing size={16} aria-hidden='true' style={{ verticalAlign: '-3px', marginRight: 6 }} />
                Attiva le notifiche
              </button>
            </>
          )}
          {attivazione.tipo === 'inCorso' && <p style={styles.testo} role='status'>{attivazione.passo}</p>}
          {attivazione.tipo === 'vista?' && (
            <>
              <p style={styles.testo}>Ti è arrivata una notifica di prova. <strong>L'hai vista comparire?</strong></p>
              <div style={styles.azioni}>
                <button type='button' style={ui.btn} disabled={salvataggio} onClick={() => void salva('push')}>
                  Sì, l'ho vista
                </button>
                <button
                  type='button'
                  style={ui.btnSecondary}
                  onClick={() => setAttivazione({ tipo: 'problema', motivo: 'La notifica è arrivata al telefono ma non si è vista.' })}
                >
                  No
                </button>
              </div>
            </>
          )}
          {attivazione.tipo === 'problema' && (
            <>
              <p style={{ ...styles.testo, color: theme.danger }}>{attivazione.motivo}</p>
              <Istruzioni club={club} />
              <p style={styles.nota}>Finché la prova non riesce, le ricevute continuano ad arrivarti per email.</p>
              <div style={styles.azioni}>
                <button type='button' style={ui.btn} onClick={() => void attiva()}>Riprova</button>
                <button type='button' style={ui.btnSecondary} onClick={() => setAttivazione(null)}>Lascia l'email</button>
              </div>
            </>
          )}
        </div>
      )}

      {conNotifica && !attivazione && (
        <div style={styles.riquadro}>
          {senzaDispositivi ? (
            <p style={{ ...styles.testo, color: theme.danger }}>
              Nessun dispositivo ha le notifiche attive: le ricevute non ti arrivano. Riattivale su questo telefono, o
              torna all'email.
            </p>
          ) : (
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
          )}
          {disp.possibile && (
            <div style={styles.azioni}>
              {permesso() === 'granted' && !senzaDispositivi ? (
                <button type='button' style={ui.btnSecondary} disabled={provaInCorso} onClick={() => void provaOra()}>
                  {provaInCorso ? 'Attendo la notifica…' : 'Invia una notifica di prova'}
                </button>
              ) : (
                <button type='button' style={ui.btn} onClick={() => void attiva()}>Attiva le notifiche su questo dispositivo</button>
              )}
            </div>
          )}
        </div>
      )}
    </CardCollassabile>
  );
}

/** Cosa controllare sul telefono: prima la piattaforma di chi legge. */
export function Istruzioni({ club }: { club: string }) {
  const p = piattaforma();
  const titolo = p === 'iphone' ? 'Su iPhone' : p === 'android' ? 'Su Android' : 'Sul computer';
  return (
    <div>
      <p style={{ ...styles.testo, fontWeight: 600 }}>{titolo}, controlla:</p>
      <ol style={styles.elenco}>
        {istruzioni(p, club).map(r => <li key={r}>{r}</li>)}
      </ol>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  testo: { margin: '0 0 10px', fontSize: 14, color: '#374151', lineHeight: 1.5 },
  nota: { fontSize: 13, color: '#6b7280' },
  opzione: { display: 'flex', alignItems: 'flex-start', gap: 10, margin: '0 0 10px', fontSize: 14, lineHeight: 1.5, cursor: 'pointer' },
  spenta: { opacity: 0.6, cursor: 'not-allowed' },
  riquadro: { background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 14px', margin: '4px 0 12px' },
  azioni: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  elenco: { margin: '0 0 10px', paddingLeft: 20, fontSize: 14, lineHeight: 1.6, color: '#374151' },
  dispositivo: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, listStyle: 'none', marginLeft: -20 },
};
