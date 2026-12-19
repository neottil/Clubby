import { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useAuth } from '../auth/AuthContext';
import { createApiClient } from '../api/client';
import { controllaAllApertura, idQuestoDispositivo, permesso } from '../utils/notifiche';
import { config } from '../config';
import { theme } from '../theme';
import { inAppInstallata, nascondiIstruzioniIos, suSafariIos, useIstruzioniIosRichieste } from '../utils/installazione';

/** Ogni quanto l'app aperta chiede al server se c'è una versione nuova. */
const CONTROLLO_AGGIORNAMENTI_MS = 60 * 60 * 1000;

/** Chiave dell'avviso iOS chiuso: in localStorage, vale per il dispositivo. */
const CHIAVE_AVVISO_IOS = 'clubby_avviso_ios_chiuso';

function avvisoIosChiuso(): boolean {
  try {
    return localStorage.getItem(CHIAVE_AVVISO_IOS) === '1';
  } catch {
    return false;
  }
}

/**
 * Gli avvisi dell'app installabile (spec 012), sopra a qualunque pagina:
 *
 * - **versione nuova**: il service worker l'ha già scaricata, "Aggiorna" la
 *   attiva e ricarica. Non si ricarica da soli: potrebbe succedere a metà di
 *   un form, e il form andrebbe perso;
 * - **offline**: la connessione è caduta mentre l'app era aperta;
 * - **come installare su iPhone**: Safari non ha un pulsante da offrire, si può
 *   solo spiegare dove toccare. Chiuso una volta, non torna da solo: lo riapre
 *   la voce "Installa l'app" del menu (Layout).
 *
 * - **notifiche spente** (spec 019, R25): chi ha scelto di ricevere le
 *   ricevute come notifica ma su questo dispositivo ha tolto il permesso; col
 *   modulo Calendario (spec 023) anche chi aveva attivato le notifiche qui.
 *
 * Montato una volta sola in App.tsx, fuori dalle rotte: è anche il punto in
 * cui si registra il service worker.
 */
export default function AvvisiApp() {
  const { needRefresh: [versioneNuova], updateServiceWorker } = useRegisterSW({
    // Il browser controlla gli aggiornamenti solo quando si naviga, e in
    // un'app a pagina singola non si naviga mai davvero: un'app installata
    // lasciata aperta per giorni non saprebbe di un deploy. Si chiede quindi
    // ogni ora, e ogni volta che l'app torna in primo piano.
    onRegisteredSW(_url, registrazione) {
      if (!registrazione) return;
      const controlla = () => { void registrazione.update().catch(() => {}); };
      window.setInterval(controlla, CONTROLLO_AGGIORNAMENTI_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') controlla();
      });
    },
  });

  /**
   * Attiva la versione nuova e ricarica la pagina appena il nuovo service
   * worker ne prende il controllo. La ricarica la fa già updateServiceWorker,
   * ma solo per gli aggiornamenti che workbox-window ha visto nascere: quelli
   * trovati dal controllo periodico qui sopra (registrazione.update()) li
   * considera "esterni" e non ricaricherebbe, lasciando la pagina sulla
   * versione vecchia dopo il tocco su "Aggiorna".
   */
  const aggiorna = () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
    void updateServiceWorker(true);
  };

  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const aggiorna = () => setOnline(navigator.onLine);
    window.addEventListener('online', aggiorna);
    window.addEventListener('offline', aggiorna);
    return () => {
      window.removeEventListener('online', aggiorna);
      window.removeEventListener('offline', aggiorna);
    };
  }, []);

  const [mostraIosDaSolo, setMostraIosDaSolo] = useState(() => suSafariIos() && !inAppInstallata() && !avvisoIosChiuso());
  const richiestoDalMenu = useIstruzioniIosRichieste();
  const mostraIos = mostraIosDaSolo || richiestoDalMenu;
  const chiudiIos = () => {
    setMostraIosDaSolo(false);
    nascondiIstruzioniIos();
    try {
      localStorage.setItem(CHIAVE_AVVISO_IOS, '1');
    } catch {
      // Navigazione privata: l'avviso tornerà alla prossima apertura, pazienza.
    }
  };

  const notificheSpente = useNotificheSpente();

  return (
    <>
      {(versioneNuova || !online || notificheSpente) && (
        <div style={styles.barraAlta}>
          {versioneNuova && (
            <div role='status' style={{ ...styles.barra, ...styles.barraAggiornamento }}>
              <span style={styles.testo}>È disponibile una nuova versione.</span>
              <button type='button' style={styles.bottoneAggiorna} onClick={aggiorna}>
                Aggiorna
              </button>
            </div>
          )}
          {!online && (
            <div role='status' style={{ ...styles.barra, ...styles.barraOffline }}>
              <span style={styles.testo}>Sei offline: finché non torna la connessione i dati non si aggiornano e le modifiche non si salvano.</span>
            </div>
          )}
          {notificheSpente && (
            <div role='status' style={{ ...styles.barra, ...styles.barraOffline }}>
              <span style={styles.testo}>
                {notificheSpente === 'ricevute'
                  ? 'Le notifiche sono spente su questo dispositivo: le ricevute non ti arrivano qui.'
                  : notificheSpente === 'calendario'
                    ? 'Le notifiche sono spente su questo dispositivo: gli avvisi del calendario non ti arrivano qui.'
                    : 'Le notifiche sono spente su questo dispositivo: ricevute e avvisi del calendario non ti arrivano qui.'}
              </span>
              {/* Un link vero e non il router: questi avvisi stanno fuori dalle rotte. */}
              <a href='/impostazioni' style={{ ...styles.bottoneAggiorna, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Riattivale</a>
            </div>
          )}
        </div>
      )}

      {mostraIos && (
        <div role='region' aria-label="Installa l'app" style={styles.avvisoIos}>
          <div style={styles.testoIos}>
            <strong>Usa <span translate='no'>{config.tenantName}</span> come un'app</strong>
            <span>
              Tocca <IconaCondividi /> <strong>Condividi</strong> nella barra di Safari (o nel menu{' '}
              <strong>···</strong>), poi <strong>Aggiungi alla schermata Home</strong>.
            </span>
          </div>
          <button type='button' style={styles.chiudi} onClick={chiudiIos} aria-label="Chiudi l'avviso">
            ×
          </button>
        </div>
      )}
    </>
  );
}

/**
 * All'apertura dell'app installata, per chi ha scelto le ricevute come
 * notifica (spec 019, R25) e, col modulo Calendario, per chi aveva attivato le
 * notifiche su questo dispositivo (spec 023): se il permesso di questo
 * dispositivo è stato revocato lo dice; altrimenti rinnova da sola
 * l'iscrizione, che il browser può aver cambiato o che Esci ha tolto (R27).
 * Una volta per accesso. Dice anche per cosa servivano, per il testo
 * dell'avviso; null se non c'è nulla da dire.
 */
type NotificheSpente = 'ricevute' | 'calendario' | 'entrambe' | null;

function useNotificheSpente(): NotificheSpente {
  const { user, token, socioCollegato } = useAuth();
  const [spente, setSpente] = useState<NotificheSpente>(null);
  const controllato = useRef<string | null>(null);

  useEffect(() => {
    if (!user || !token || !inAppInstallata()) {
      if (!user) { controllato.current = null; setSpente(null); }
      return;
    }
    // Si aspetta di sapere se c'è una scheda: deciderlo prima perderebbe le ricevute.
    if (config.moduli.ricevute && socioCollegato === null) return;
    const conRicevute = config.moduli.ricevute && socioCollegato === true;
    if (!conRicevute && !config.moduli.calendario) return;
    if (controllato.current === user.sub) return;
    controllato.current = user.sub;
    const api = createApiClient(token);
    void (async () => {
      try {
        const ricevute = conRicevute && (await api.getPreferenze()).invio_ricevute === 'push';
        let calendario = false;
        if (config.moduli.calendario) {
          // Del calendario arrivano anche gli avvisi immediati, senza scelte:
          // conta che le notifiche fossero state attivate su QUESTO dispositivo
          // (registrato, o col permesso già dato), non su un altro.
          const { dispositivi } = await api.getPreferenzeCalendario();
          const questo = idQuestoDispositivo();
          calendario = dispositivi.length > 0 && (permesso() === 'granted' || dispositivi.some(d => d.id === questo));
        }
        if (!ricevute && !calendario) return;
        const esito = await controllaAllApertura(api);
        if (esito !== 'permesso-revocato') return;
        setSpente(ricevute && calendario ? 'entrambe' : ricevute ? 'ricevute' : 'calendario');
      } catch {
        // Offline o backend irraggiungibile: niente avviso, si riprova al prossimo accesso.
      }
    })();
  }, [user, token, socioCollegato]);

  return spente;
}

/** L'icona di Condividi di Safari: un quadrato con una freccia verso l'alto. */
function IconaCondividi() {
  return (
    <svg width='16' height='18' viewBox='0 0 16 18' aria-hidden='true' style={{ verticalAlign: '-3px' }}>
      <path d='M8 1v11M4.5 4.5 8 1l3.5 3.5' fill='none' stroke='currentColor' strokeWidth='1.6' strokeLinecap='round' strokeLinejoin='round' />
      <path d='M5 7H2.5v10h11V7H11' fill='none' stroke='currentColor' strokeWidth='1.6' strokeLinejoin='round' />
    </svg>
  );
}

const styles: Record<string, React.CSSProperties> = {
  // Sopra la barra di navigazione, che non è fissa: la barra resta visibile
  // anche scorrendo una tabella lunga. Sotto la barra di stato dell'iPhone
  // nell'app installata (vedi index.css), altrove l'inset vale zero.
  barraAlta: {
    position: 'sticky', top: 'env(safe-area-inset-top)', zIndex: 200,
    display: 'flex', flexDirection: 'column',
  },
  barra: {
    display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
    padding: '8px 16px', fontSize: 14, lineHeight: 1.4,
  },
  barraAggiornamento: { background: '#eff6ff', color: '#1e3a8a', borderBottom: '1px solid #bfdbfe' },
  barraOffline: { background: '#fff7ed', color: '#9a3412', borderBottom: '1px solid #fed7aa' },
  testo: { flex: 1, minWidth: 180 },
  bottoneAggiorna: {
    background: theme.primary, color: theme.primaryText, border: 'none', borderRadius: 6,
    padding: '8px 16px', minHeight: 40, fontSize: 14, fontWeight: 600, cursor: 'pointer',
  },
  avvisoIos: {
    position: 'fixed', zIndex: 200,
    left: 12, right: 12,
    // Sopra l'indicatore Home dell'iPhone e la barra degli strumenti di Safari.
    bottom: 'calc(12px + env(safe-area-inset-bottom))',
    display: 'flex', alignItems: 'flex-start', gap: 8,
    background: '#fff', color: '#1a1a2e', borderRadius: 12,
    boxShadow: '0 8px 28px rgba(0,0,0,0.25)', padding: '12px 8px 12px 16px',
    fontSize: 14, lineHeight: 1.5,
  },
  testoIos: { flex: 1, display: 'flex', flexDirection: 'column', gap: 4 },
  chiudi: {
    flexShrink: 0, width: 32, height: 32, border: 'none', background: 'transparent',
    color: 'inherit', fontSize: 22, lineHeight: 1, cursor: 'pointer', borderRadius: 6,
  },
};
