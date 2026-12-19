import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { config } from './config';
import Layout from './components/Layout';
import AvvisiApp from './components/AvvisiApp';
import LoginPage from './pages/LoginPage';
import CambioPasswordPage from './pages/CambioPasswordPage';
import SociPage from './pages/SociPage';
import IncontriPage from './pages/IncontriPage';
import VouchersPage from './pages/VouchersPage';
import ResocontoPage from './pages/ResocontoPage';
import ImpostazioniPage from './pages/ImpostazioniPage';
import ResocontiAdminPage from './pages/ResocontiAdminPage';
import TesseramentiPage from './pages/TesseramentiPage';
import RicevutePage from './pages/RicevutePage';
import InfoPage from './pages/InfoPage';
import ManualePage from './pages/ManualePage';
import RicevutaDaNotificaPage from './pages/RicevutaDaNotificaPage';
import CalendarioPage from './pages/CalendarioPage';

/**
 * Le pagine a cui si torna dopo l'accesso, se ci si arrivava senza sessione:
 * solo quelle aperte da una notifica, la ricevuta (spec 019, R28) e il
 * calendario su un giorno (spec 023).
 */
const dopoAccesso = (percorso: unknown): string =>
  typeof percorso === 'string' &&
  (/^\/ricevuta\/[0-9a-f-]+$/i.test(percorso) || /^\/calendario(\?data=\d{4}-\d{2}-\d{2})?$/.test(percorso))
    ? percorso
    : '/';

function ProtectedRoutes() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <div style={{ padding: 64, textAlign: 'center' }}>Caricamento...</div>;

  // Senza sessione l'unica pagina raggiungibile è Info, con il menu ridotto:
  // serve proprio quando l'accesso non funziona. Tutto il resto torna al
  // form. Il caricamento della sessione è già passato qui sopra, così il menu
  // ridotto non compare per un istante a chi una sessione ce l'ha.
  if (!user) {
    return (
      <Routes>
        <Route path='/info' element={<Layout><InfoPage /></Layout>} />
        <Route path='*'     element={<Navigate to='/login' replace state={{ da: location.pathname + location.search }} />} />
      </Routes>
    );
  }

  // Password temporanea non ancora sostituita: nessuna rotta dell'app è
  // raggiungibile finché non lo è. Il backend rifiuterebbe comunque le
  // operazioni, ma è meglio dirlo qui che lasciar sbattere l'utente contro
  // errori sparsi.
  if (user.cambioPasswordRichiesto) return <CambioPasswordPage />;

  // Voucher è la home per tutti: sia admin che viewer atterrano lì dopo il login.
  const defaultRoute = '/voucher';

  return (
    <Layout>
      <Routes>
        <Route path='/'         element={<Navigate to={defaultRoute} replace />} />
        <Route path='/soci'     element={<SociPage />} />
        <Route path='/incontri' element={<IncontriPage />} />
        <Route path='/voucher'  element={<VouchersPage />} />
        {/* Resoconto è la pagina dell'istruttore con gli incontri che ha
            tenuto. Non c'è per gli admin, che vedono gli stessi dati da
            Resoconti scegliendo sé stessi. Le rotte non registrate ricadono
            sul catch-all e tornano alla home, invece di aprire una pagina
            vuota o rifiutata dal backend. */}
        {user.isIstruttore && !user.isAdmin && <Route path='/resoconto' element={<ResocontoPage />} />}
        {user.isAdmin && <Route path='/resoconti'    element={<ResocontiAdminPage />} />}
        {/* Moduli opzionali: se il club non li ha attivi la rotta non esiste
            proprio, e /tesseramenti digitato a mano ricade sul catch-all qui
            sotto tornando alla home. Il backend risponde comunque 404 alle
            relative API (backend/src/util/moduli.ts). */}
        {/* Tesseramenti non è più solo dell'admin: un socio ci trova la propria
            scadenza e i propri rinnovi (la pagina sceglie la vista in base al
            ruolo). Il confine lo applica il backend, che confronta il socio
            richiesto con la scheda collegata a chi chiama. */}
        {config.moduli.tesseramento && <Route path='/tesseramenti' element={<TesseramentiPage />} />}
        {user.isAdmin && config.moduli.ricevute && <Route path='/ricevute' element={<RicevutePage />} />}
        {/* Calendario degli incontri (spec 023): ogni ruolo, la pagina sceglie
            che cosa mostrare; il tocco su una notifica porta qui con ?data=. */}
        {config.moduli.calendario && <Route path='/calendario' element={<CalendarioPage />} />}
        <Route path='/impostazioni' element={<ImpostazioniPage />} />
        <Route path='/manuale' element={<ManualePage />} />
        {/* Il tocco sulla notifica di una ricevuta (spec 019, R28). */}
        {config.moduli.ricevute && <Route path='/ricevuta/:id' element={<RicevutaDaNotificaPage />} />}
        <Route path='/info'     element={<InfoPage />} />
        <Route path='*'         element={<Navigate to={defaultRoute} replace />} />
      </Routes>
    </Layout>
  );
}

/**
 * Pagina di accesso, ma solo finché non c'è una sessione.
 *
 * Il redirect vive qui e non nel gestore del form perché deve valere per
 * qualunque modo di arrivare su /login: dopo un accesso riuscito, dopo una
 * registrazione, o digitando l'indirizzo a mano con la sessione già aperta.
 * Senza, l'accesso andava a buon fine ma la schermata restava quella del
 * form, e sembrava che il bottone non facesse nulla.
 *
 * `replace`: il tasto indietro non deve riportare al form di una sessione
 * ormai aperta.
 */
function RottaAccesso() {
  const { user } = useAuth();
  const location = useLocation();
  // Dentro il Layout, che senza sessione mostra il menu ridotto: è da qui che
  // si raggiunge Info prima di aver fatto l'accesso.
  return user
    ? <Navigate to={dopoAccesso((location.state as { da?: unknown } | null)?.da)} replace />
    : <Layout><LoginPage /></Layout>;
}

export default function App() {
  return (
    <AuthProvider>
      {/* Versione nuova, offline, installazione su iPhone (spec 012): valgono
          per ogni pagina, con o senza sessione. */}
      <AvvisiApp />
      <BrowserRouter>
        <Routes>
          {/* Non c'è più una rotta /callback: con l'accesso via email e
              password non si esce dall'app verso un provider esterno, quindi
              non c'è alcun ritorno da gestire. */}
          <Route path='/login' element={<RottaAccesso />} />
          <Route path='/*'     element={<ProtectedRoutes />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
