import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { theme } from '../theme';
import { config } from '../config';
import { createApiClient } from '../api/client';
import { MOBILE_BREAKPOINT } from '../hooks/useIsMobile';
import { inAppInstallata, installa, mostraIstruzioniIos, suSafariIos, useInstallabile } from '../utils/installazione';

interface LayoutProps {
  children: React.ReactNode;
}

/** Voce di menu: `bloccata` la spegne e spiega il perché dietro un "?". */
interface VoceMenu {
  to: string;
  label: string;
  bloccata?: string;
}

/**
 * Nome della pagina nel titolo della scheda del browser (spec 022, R19):
 * "Voucher · Nome del club". Pagine diverse si distinguono fra le schede e
 * nelle app recenti, e un lettore di schermo annuncia il cambio di pagina.
 * Al login (e per un percorso non in elenco) resta il solo nome del club.
 */
const NOMI_PAGINE: Array<[string, string]> = [
  ['/voucher', 'Voucher'],
  ['/soci', 'Soci'],
  ['/incontri', 'Incontri'],
  ['/calendario', 'Calendario'],
  ['/resoconti', 'Resoconti'],
  ['/resoconto', 'Resoconto'],
  ['/tesseramenti', 'Tesseramenti'],
  ['/ricevute', 'Ricevute'],
  ['/ricevuta/', 'Ricevuta'],
  ['/impostazioni', 'Impostazioni'],
  ['/manuale', 'Manuale'],
  ['/info', 'Info'],
];

function titoloScheda(percorso: string): string {
  const voce = NOMI_PAGINE.find(([prefisso]) => percorso === prefisso || percorso.startsWith(prefisso.endsWith('/') ? prefisso : `${prefisso}/`));
  return voce ? `${voce[1]} · ${config.tenantName}` : config.tenantName;
}

const MOTIVO_SENZA_INTESTAZIONE =
  'Configura l\'intestazione delle ricevute nel menu Impostazioni (/impostazioni), card "Ricevute".';

export default function Layout({ children }: LayoutProps) {
  const { user, logout, socioCollegato, token } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const hamburger = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => { document.title = titoloScheda(pathname); }, [pathname]);

  // Esc chiude il menu e riporta il focus sul bottone che lo apre (spec 022,
  // R17). Il listener esiste solo a menu aperto, così non intercetta l'Esc
  // destinato ad altro (una modale, un elenco a tendina).
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      setMenuOpen(false);
      hamburger.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);
  const [spiegazioneAperta, setSpiegazioneAperta] = useState('');
  // "Installa l'app" solo dove l'app non è già installata. Dove il browser lo
  // permette da un pulsante (Chrome e simili) apre la sua finestra; su Safari
  // per iPhone, che non ha un pulsante da offrire, riapre le istruzioni
  // dell'avviso (vedi AvvisiApp), anche dopo che l'avviso è stato chiuso.
  const installabile = useInstallabile();
  const [istruzioniIos] = useState(() => suSafariIos() && !inAppInstallata());

  // Il modulo Ricevute acceso non basta: senza intestazione la pagina
  // produrrebbe documenti monchi e irreversibili. null = non ancora saputo,
  // e in quel caso la voce resta attiva — spegnerla e riaccenderla a risposta
  // arrivata sarebbe un lampeggio a ogni apertura del menu.
  const serveIntestazione = !!user?.isAdmin && config.moduli.ricevute;
  const [intestazioneConfigurata, setIntestazioneConfigurata] = useState<boolean | null>(null);

  // Si rilegge a ogni apertura del menu, non una volta sola: l'admin che la
  // configura in Impostazioni deve trovare la voce attiva subito dopo, senza
  // ricaricare la pagina.
  useEffect(() => {
    if (!serveIntestazione || !menuOpen || !token) return;
    let annullato = false;
    createApiClient(token).getImpostazioni()
      .then(i => { if (!annullato) setIntestazioneConfigurata(!!i.ricevuta_intestazione?.trim()); })
      // Un errore qui non deve nascondere la voce: al massimo resta attiva e
      // sarà la pagina a dire cosa non va.
      .catch(() => { if (!annullato) setIntestazioneConfigurata(null); });
    return () => { annullato = true; };
  }, [serveIntestazione, menuOpen, token]);

  const ricevuteBloccate = serveIntestazione && intestazioneConfigurata === false;

  // Voucher è la home (vedi App.tsx): primo nel menu.
  // L'istruttore ha bisogno dell'elenco soci (ne vede il solo nominativo) e
  // del proprio resoconto; l'amministrazione resta agli admin.
  const navLinks: VoceMenu[] = !user ? [
    // Senza sessione resta solo Info, che serve proprio quando l'accesso non
    // funziona, e la strada per tornare al form: da /info non ce ne sarebbe
    // un'altra se non riscrivere l'indirizzo.
    { to: '/info',  label: 'Info' },
    { to: '/login', label: 'Accedi' },
  ] : [
    { to: '/voucher', label: 'Voucher' },
    ...(user?.isAdmin || user?.isIstruttore ? [{ to: '/soci', label: 'Soci' }] : []),
    { to: '/incontri', label: 'Incontri' },
    // Calendario degli incontri (spec 023, R1): per ogni ruolo, col modulo.
    ...(config.moduli.calendario ? [{ to: '/calendario', label: 'Calendario' }] : []),
    // Resoconto è la vista del singolo istruttore: un admin consulta gli
    // stessi dati da Resoconti, scegliendo sé stesso.
    ...(user?.isIstruttore && !user?.isAdmin ? [{ to: '/resoconto', label: 'Resoconto' }] : []),
    // Tesseramenti è per tutti col modulo attivo: l'admin ci gestisce il club,
    // il socio ci trova la propria scadenza e i propri rinnovi. Sta fuori dal
    // blocco riservato all'admin proprio per questo.
    ...(config.moduli.tesseramento ? [{ to: '/tesseramenti', label: 'Tesseramenti' }] : []),
    ...(user?.isAdmin ? [
      { to: '/resoconti', label: 'Resoconti' },
      // Moduli opzionali del club: senza, le rotte non esistono (vedi App.tsx).
      ...(config.moduli.ricevute
        ? [{ to: '/ricevute', label: 'Ricevute', bloccata: ricevuteBloccate ? MOTIVO_SENZA_INTESTAZIONE : undefined }]
        : []),
    ] : []),
    { to: '/manuale', label: 'Manuale' },
    { to: '/info',    label: 'Info' },
    // Impostazioni anche per chi ha una scheda socio, col modulo Ricevute:
    // lì sceglie come ricevere le ricevute (spec 019, R21). Col modulo
    // Calendario per tutti: la card Notifiche è di ogni account (spec 023, R39).
    ...(user?.isAdmin || config.moduli.calendario || (config.moduli.ricevute && socioCollegato === true)
      ? [{ to: '/impostazioni', label: 'Impostazioni' }]
      : []),
  ];

  return (
    <div style={styles.wrapper}>
      {/* Sopra MOBILE_BREAKPOINT il menu diventa un dropdown ancorato in alto
          a destra (come un tipico menu desktop), con un overlay che lo chiude
          al click fuori; sotto resta a tutta larghezza sotto la navbar (come
          un menu mobile). Media query non esprimibile con gli style inline
          React, da qui questo <style> scoped via classi. */}
      <style>{`
        .navbar-overlay { display: none; }
        @media (min-width: ${MOBILE_BREAKPOINT + 1}px) {
          .navbar-menu {
            position: absolute;
            top: 100%;
            right: 32px;
            width: 260px;
            border-top: none !important;
            border-radius: 10px;
            box-shadow: 0 8px 28px rgba(0,0,0,0.28);
          }
          .navbar-overlay.open {
            display: block;
          }
        }
      `}</style>
      <nav style={styles.nav} aria-label='Menu principale'>
        <Link to={user ? '/voucher' : '/login'} style={styles.brandLink}>
          <img src={config.logo} alt="" style={styles.brandLogo} />
          <span style={styles.brand} translate='no'>{config.tenantName}</span>
        </Link>

        <button
          ref={hamburger}
          type='button'
          style={styles.hamburgerBtn}
          onClick={() => setMenuOpen(open => !open)}
          aria-label={menuOpen ? 'Chiudi il menu' : 'Apri il menu'}
          aria-expanded={menuOpen}
        >
          <span style={styles.hamburgerBar} />
          <span style={styles.hamburgerBar} />
          <span style={styles.hamburgerBar} />
        </button>

        {menuOpen && (
          <div className="navbar-menu" style={styles.menu}>
            {navLinks.map(link => (link.bloccata ? (
              // Voce spenta: resta visibile perché sparire non spiegherebbe
              // niente, e il "?" dice cosa manca. Un <div> e non un <Link>
              // disabilitato: un'ancora disabilitata non esiste in HTML, e
              // togliere l'href lasciando il resto confonde chi naviga da
              // tastiera.
              <div key={link.to} style={styles.menuVoceBloccata}>
                <div style={styles.menuRigaBloccata}>
                  <span style={styles.menuLabelBloccata}>{link.label}</span>
                  <button
                    style={styles.menuAiutoBtn}
                    onClick={() => setSpiegazioneAperta(a => (a === link.to ? '' : link.to))}
                    aria-expanded={spiegazioneAperta === link.to}
                    aria-controls={`spiegazione-${link.to.slice(1)}`}
                    aria-label={`Perché ${link.label} non è disponibile`}
                    title={link.bloccata}
                  >
                    ?
                  </button>
                </div>
                {spiegazioneAperta === link.to && (
                  <p id={`spiegazione-${link.to.slice(1)}`} style={styles.menuSpiegazione}>
                    {link.bloccata}
                  </p>
                )}
              </div>
            ) : (
              // NavLink e non Link: mette da sé aria-current="page" sulla voce
              // della pagina in cui si è (spec 022, R17).
              <NavLink
                key={link.to}
                to={link.to}
                onClick={() => setMenuOpen(false)}
                style={({ isActive }) => ({
                  ...styles.menuLink,
                  ...(isActive ? styles.linkActive : {}),
                })}
              >
                {link.label}
              </NavLink>
            )))}
            {(installabile || istruzioniIos) && (
              <button
                style={styles.menuInstallaBtn}
                onClick={() => {
                  setMenuOpen(false);
                  if (installabile) void installa();
                  else mostraIstruzioniIos();
                }}
              >
                Installa l'app
              </button>
            )}
            {user && (
              <>
                <div style={styles.menuDivider} />
                {/* Esci a icona accanto all'indirizzo con cui si è entrati
                    (spec 016): la riga dice chi è collegato e come uscire. */}
                <div style={styles.menuUtente}>
                  <span style={styles.menuEmail}>{user.email}</span>
                  <button
                    style={styles.menuLogoutBtn}
                    onClick={() => { setMenuOpen(false); logout(); }}
                    aria-label='Esci'
                    title='Esci'
                  >
                    <LogOut size={20} aria-hidden='true' focusable='false' />
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </nav>

      {/* Overlay: solo desktop (vedi media query sopra) — chiude il menu al
          click fuori, come un tipico menu a tendina. Su mobile resta sempre
          nascosto (display:none), il menu lì è già a piena larghezza. */}
      {menuOpen && (
        <div
          className={`navbar-overlay${menuOpen ? ' open' : ''}`}
          style={styles.overlay}
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Un account che non è ancora legato a un socio vede l'applicazione
          vuota: senza questo avviso sembrerebbe rotta. Non riguarda gli admin,
          che lavorano sui dati di tutti e non hanno bisogno di un socio
          proprio. */}
      {user && socioCollegato === false && !user.isAdmin && (
        <div style={styles.avvisoSocio}>
          Il tuo account non è ancora collegato alla tua scheda socio. Chiedi a un amministratore di collegarlo.
        </div>
      )}

      <main style={styles.main}>{children}</main>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  // dvh e non vh (spec 022, R3): su iPhone vh è l'altezza a barre nascoste.
  wrapper: { minHeight: '100dvh', background: '#f8f9fa' },
  avvisoSocio: {
    background: '#fff7ed', color: '#9a3412', borderBottom: '1px solid #fed7aa',
    padding: '12px 32px', fontSize: 14, lineHeight: 1.5,
  },
  nav: {
    position: 'relative',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    padding: '0 32px',
    minHeight: 56,
    background: theme.navBg,
    color: theme.navText,
  },
  brandLink: { display: 'flex', alignItems: 'center', textDecoration: 'none', flexShrink: 0 },
  brandLogo: { height: 40, width: 40, marginRight: 4, flexShrink: 0 },
  brand: { fontWeight: 700, fontSize: 20, color: theme.navText, flexShrink: 0 },
  hamburgerBtn: {
    marginLeft: 'auto',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    width: 44,
    height: 44,
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    flexShrink: 0,
  },
  hamburgerBar: {
    display: 'block',
    width: 22,
    height: 2,
    background: theme.navText,
    borderRadius: 1,
  },
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.15)',
    zIndex: 100,
  },
  menu: {
    // flexBasis 100%: dentro il <nav> flex (flexWrap:wrap), forza il menu a
    // occupare una riga propria a piena larghezza sotto logo/brand/hamburger
    // (mobile). Ignorato quando la media query desktop lo passa a
    // position:absolute (esce dal flusso flex).
    flexBasis: '100%',
    display: 'flex',
    flexDirection: 'column',
    background: theme.navBg,
    borderTop: `1px solid rgba(255,255,255,0.15)`,
    padding: '8px 16px 16px',
    zIndex: 101,
  },
  menuLink: {
    color: theme.navText,
    textDecoration: 'none',
    padding: '12px 14px',
    minHeight: 44,
    display: 'flex',
    alignItems: 'center',
    borderRadius: 6,
    fontSize: 15,
    fontWeight: 500,
  },
  // La voce attiva si riconosce anche senza colore: grassetto e una barra a
  // sinistra, oltre allo sfondo (spec 022, R17).
  linkActive: {
    background: theme.primary, color: theme.primaryText, fontWeight: 700,
    boxShadow: `inset 4px 0 0 ${theme.primaryText}`,
  },
  // Voce spenta: stessa metrica di menuLink, così l'elenco non si scompone.
  menuVoceBloccata: { display: 'flex', flexDirection: 'column' },
  menuRigaBloccata: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '12px 14px', minHeight: 44,
  },
  menuLabelBloccata: {
    color: theme.navText, opacity: 0.45, fontSize: 15, fontWeight: 500, cursor: 'not-allowed',
  },
  menuAiutoBtn: {
    width: 22, height: 22, flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'transparent', color: theme.navText,
    border: `1px solid ${theme.navText}`, borderRadius: '50%',
    fontSize: 13, lineHeight: 1, cursor: 'pointer', padding: 0,
    fontFamily: 'inherit', fontWeight: 700, opacity: 0.8,
  },
  menuSpiegazione: {
    margin: '0 14px 12px',
    padding: '10px 12px',
    background: 'rgba(255,255,255,0.10)',
    borderRadius: 6,
    color: theme.navText,
    fontSize: 13,
    lineHeight: 1.5,
  },
  // Stessa metrica di menuLink: è una voce del menu, solo che apre la
  // finestra del browser invece di una pagina.
  menuInstallaBtn: {
    color: theme.navText,
    background: 'transparent',
    border: 'none',
    padding: '12px 14px',
    minHeight: 44,
    display: 'flex',
    alignItems: 'center',
    borderRadius: 6,
    fontSize: 15,
    fontWeight: 500,
    fontFamily: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
  },
  menuDivider: {
    height: 1,
    background: 'rgba(255,255,255,0.15)',
    margin: '8px 0',
  },
  menuUtente: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '4px 14px 0',
  },
  menuEmail: {
    fontSize: 13,
    color: theme.navText,
    minWidth: 0,
    wordBreak: 'break-all',
  },
  menuLogoutBtn: {
    background: 'transparent',
    border: `1px solid ${theme.navText}`,
    color: theme.navText,
    borderRadius: 6,
    width: 44,
    height: 44,
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    cursor: 'pointer',
  },
};
