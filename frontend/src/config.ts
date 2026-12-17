/**
 * Configurazione del frontend, letta all'avvio.
 *
 * In un ambiente deployato arriva da /config.json, servito da nginx a partire
 * da un ConfigMap generato al deploy (frontend/k8s/configmap.yaml): la stessa
 * immagine serve così qualunque club, con nome, indirizzi, colori e logo del
 * proprio ambiente. Prima erano variabili VITE_* compilate nel bundle, e ogni
 * club avrebbe richiesto una build e un'immagine proprie.
 *
 * In locale (vite dev) /config.json non esiste e si ripiega sulle VITE_* di
 * frontend/.env.local, generato da scripts/init-local.sh:
 *   VITE_API_BASE_URL    = http://localhost:3000   (obbligatoria)
 *   VITE_AUTH_BASE_URL   = http://localhost:3001   (obbligatoria)
 *   VITE_TENANT_NAME     = La mia ASD              (obbligatoria)
 *   VITE_THEME_*         colori (opzionali, vedi theme.ts)
 *   VITE_LOGO_FILE       logo in branding/ alla radice (opzionale)
 *   VITE_ENABLE_MODULE_TESSERAMENTO  "true" per attivare il modulo
 *   VITE_ENABLE_MODULE_RICEVUTE      "true" per attivare il modulo
 *   VITE_ENABLE_MODULE_CALENDARIO    "true" per attivare il modulo (spec 023)
 *   VITE_RECHARGE_MODE   free | percentage | map (default free)
 *
 * Attività, costi e istruttori non sono configurazione: sono dati del club,
 * gestiti dalla pagina Impostazioni e serviti dall'API (/api/attivita,
 * /api/istruttori).
 */

export interface Tema {
  primary?: string;
  primaryText?: string;
  danger?: string;
  success?: string;
  navBg?: string;
  navText?: string;
}

/**
 * Moduli opzionali: un club che non li ha attivi non ne vede né le pagine né
 * le voci di menu. Attivi solo se esplicitamente accesi, come nel backend
 * (backend/src/util/moduli.ts), che è dove il controllo conta davvero: qui si
 * evita soltanto di mostrare sezioni che risponderebbero 404.
 */
export interface Moduli {
  /** Pagina Tesseramenti e quota di tesseramento nella pagina Impostazioni. */
  tesseramento: boolean;
  /** Pagina Ricevute: voci da documentare ed emissione delle ricevute. */
  ricevute: boolean;
  /** Pagina Calendario e card Notifiche nelle Impostazioni (spec 023). */
  calendario: boolean;
}

/**
 * Come si registra una ricarica (variabile RECHARGE_MODE dell'ambiente, la
 * stessa letta dal backend — vedi backend/src/util/ricariche.ts):
 *   free        importo libero, accreditato tale e quale
 *   percentage  importo libero, accreditato con una percentuale in più
 *   map         importo scelto fra i tagli preconfigurati dall'admin
 * Qui serve solo a costruire il modulo giusto: quanto accreditare lo decide
 * sempre il backend.
 */
export type ModalitaRicarica = 'free' | 'percentage' | 'map';

export interface ConfigFrontend {
  apiBaseUrl: string;
  /** URL dell'authorizer: registrazione, accesso e gestione della password. */
  authBaseUrl: string;
  tenantName: string;
  tema: Tema;
  /** Percorso del logo (favicon e barra di navigazione). */
  logo: string;
  moduli: Moduli;
  modalitaRicarica: ModalitaRicarica;
}

const LOGO_PREDEFINITO = '/logo.svg';

/**
 * Valorizzata da caricaConfig() prima che l'applicazione venga montata (vedi
 * main.tsx): chi la legge durante il rendering la trova sempre completa.
 */
export const config: ConfigFrontend = {
  apiBaseUrl: '',
  authBaseUrl: '',
  tenantName: '',
  tema: {},
  logo: LOGO_PREDEFINITO,
  moduli: { tesseramento: false, ricevute: false, calendario: false },
  modalitaRicarica: 'free',
};

/** Valore ammesso, altrimenti 'free' — come fa il backend con RECHARGE_MODE. */
function modalitaValida(valore: unknown): ModalitaRicarica {
  return valore === 'percentage' || valore === 'map' ? valore : 'free';
}

/**
 * Il server non si raggiunge: rete assente, non configurazione sbagliata.
 *
 * Con l'app installata (spec 012) è un caso normale: il service worker apre
 * l'app anche offline, ma /config.json arriva solo dal server. main.tsx lo
 * distingue per mostrare "Sei offline" invece di "Applicazione non
 * configurata", che manderebbe a cercare un guasto che non c'è.
 */
export class ErroreRete extends Error {
  constructor() {
    super('Server non raggiungibile');
    this.name = 'ErroreRete';
  }
}

/** /config.json se servito, altrimenti null (in locale non esiste). */
async function leggiConfigJson(): Promise<Partial<ConfigFrontend> | null> {
  let res: Response;
  try {
    res = await fetch('/config.json', { cache: 'no-store' });
  } catch {
    // fetch fallisce così solo senza risposta: in locale vite risponde sempre
    // (con index.html), quindi qui si arriva solo senza rete.
    throw new ErroreRete();
  }
  try {
    // Controllo sul tipo: un server che risponde con index.html per ogni
    // percorso sconosciuto darebbe 200 anche senza il file.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    return await res.json() as Partial<ConfigFrontend>;
  } catch {
    return null;
  }
}

function daVariabiliVite(): Partial<ConfigFrontend> {
  const env = import.meta.env;
  return {
    apiBaseUrl: env.VITE_API_BASE_URL,
    authBaseUrl: env.VITE_AUTH_BASE_URL,
    tenantName: env.VITE_TENANT_NAME,
    tema: {
      primary: env.VITE_THEME_PRIMARY,
      primaryText: env.VITE_THEME_PRIMARY_TEXT,
      danger: env.VITE_THEME_DANGER,
      success: env.VITE_THEME_SUCCESS,
      navBg: env.VITE_THEME_NAV_BG,
      navText: env.VITE_THEME_NAV_TEXT,
    },
    logo: env.VITE_LOGO_FILE ? `/branding/${env.VITE_LOGO_FILE}` : '',
    moduli: {
      tesseramento: env.VITE_ENABLE_MODULE_TESSERAMENTO === 'true',
      ricevute: env.VITE_ENABLE_MODULE_RICEVUTE === 'true',
      calendario: env.VITE_ENABLE_MODULE_CALENDARIO === 'true',
    },
    modalitaRicarica: modalitaValida(env.VITE_RECHARGE_MODE),
  };
}

/**
 * Legge la configurazione e la rende disponibile in `config`. Fallisce se
 * mancano i valori senza i quali l'app non può funzionare, invece di partire
 * e rompersi alla prima chiamata.
 */
export async function caricaConfig(): Promise<void> {
  const letta = (await leggiConfigJson()) ?? daVariabiliVite();

  const mancanti = (['apiBaseUrl', 'authBaseUrl', 'tenantName'] as const).filter(k => !letta[k]);
  if (mancanti.length > 0) {
    throw new Error(`Configurazione incompleta: mancano ${mancanti.join(', ')}.`);
  }

  Object.assign(config, {
    apiBaseUrl: letta.apiBaseUrl,
    authBaseUrl: letta.authBaseUrl,
    tenantName: letta.tenantName,
    tema: letta.tema ?? {},
    logo: letta.logo || LOGO_PREDEFINITO,
    // Non elencato fra i valori obbligatori: un config.json senza "moduli"
    // (ambiente deployato prima che i moduli esistessero) li lascia spenti,
    // che è il default voluto, invece di bloccare l'avvio dell'app.
    moduli: {
      tesseramento: letta.moduli?.tesseramento === true,
      ricevute: letta.moduli?.ricevute === true,
      calendario: letta.moduli?.calendario === true,
    },
    modalitaRicarica: modalitaValida(letta.modalitaRicarica),
  });
}

/**
 * Icona dell'app installata su iOS (apple-touch-icon), ricavata dal logo del
 * club: scripts/genera-icone.mjs la produce in build per ogni logo, con lo
 * stesso nome del file senza estensione ("/branding/romaasd.svg" →
 * "/branding/icone/romaasd-180.png"; il logo di default "/logo.svg" →
 * "/branding/icone/logo-180.png").
 */
export function iconaApple(logo: string): string {
  const file = logo.split('/').pop() ?? '';
  const nome = file.replace(/\.[^.]*$/, '') || 'logo';
  return `/branding/icone/${nome}-180.png`;
}

/**
 * Versione del frontend in esecuzione: il tag dell'immagine deployata, servito
 * da nginx su /version.json a partire da un ConfigMap valorizzato al deploy
 * (frontend/k8s/configmap.yaml). NON è una VITE_* compilata nel bundle: il
 * bundle è buildato una volta sola e non sa con quale tag l'immagine verrà poi
 * deployata — Promote la ri-tagga X.Y.Z senza ribuildarla.
 *
 * null se non la si conosce: un deploy che non l'ha scritta va mostrato come
 * tale. Stesso modello di backend e authorizer: nessun valore di ripiego
 * inventato.
 *
 * In locale (vite dev) il file non esiste, e si legge VITE_APP_VERSION da
 * frontend/.env.local. Solo lì: import.meta.env.DEV è falso nella build di
 * produzione e Vite elimina il ramo, quindi il bundle non porta con sé nessuna
 * versione compilata (vedi .github/README.md).
 */
export async function fetchFrontendVersion(): Promise<string | null> {
  if (import.meta.env.DEV) return import.meta.env.VITE_APP_VERSION || null;
  try {
    const res = await fetch('/version.json', { cache: 'no-store' });
    // Controllo sul tipo, come per /config.json: vite risponde index.html con
    // 200 a qualunque percorso sconosciuto.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    const data = await res.json() as { version?: string };
    return data.version || null;
  } catch {
    return null;
  }
}

// Accesso, registrazione e gestione della sessione avvengono con chiamate
// dirette all'authorizer: vedi auth/authApi.ts.
