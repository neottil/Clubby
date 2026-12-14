/**
 * Palette colori dell'app, personalizzabile per club.
 *
 * I valori arrivano dalla configurazione letta all'avvio (config.ts, campo
 * "tema" di /config.json); ognuno è opzionale e ha come default il colore del
 * logo Clubby.
 *
 * I colori si calcolano una volta, quando questo modulo viene valutato, e da
 * qui li leggono anche gli stili definiti a livello di modulo (styles/ui.ts e
 * le pagine). Per questo main.tsx importa l'applicazione solo dopo aver
 * caricato la configurazione.
 *
 * Default allineati ai colori del logo (frontend/public/logo.svg, "clubby"):
 * carbone #2E2A26 (wordmark/accento persone) e oro #F5C36B (accento persone)
 * per la barra di navigazione. Il primario è il corallo del logo scurito
 * (#B84D35 invece di #FF6B4A), e successo e pericolo sono le tonalità scure
 * (spec 022): il testo bianco sul corallo del logo arrivava a 2,8:1, e il verde
 * #16a34a a 3,3:1 su bianco, sotto il 4,5:1 di WCAG AA.
 */
import { config } from './config';

function colore(valore: string | undefined, predefinito: string): string {
  return typeof valore === 'string' && valore.trim() ? valore.trim() : predefinito;
}

export const theme = {
  primary:     colore(config.tema.primary, '#B84D35'),     // bottoni, link attivi, evidenze
  primaryText: colore(config.tema.primaryText, '#ffffff'), // testo sopra il colore primario
  danger:      colore(config.tema.danger, '#b91c1c'),      // importi negativi, azioni distruttive
  success:     colore(config.tema.success, '#15803d'),     // importi positivi, conferme
  navBg:       colore(config.tema.navBg, '#2E2A26'),       // sfondo della barra di navigazione
  navText:     colore(config.tema.navText, '#F5C36B'),     // testo della barra di navigazione
} as const;
