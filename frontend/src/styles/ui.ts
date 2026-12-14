/**
 * Stili comuni a tutte le pagine: pulsanti, campi dei form, tabelle.
 *
 * Ogni pagina li include in testa al proprio oggetto di stili
 * (`const styles = { ...ui, ... }`) e ridefinisce solo ciò che le è proprio:
 * così un ritocco a un pulsante vale ovunque, invece di andare ripetuto in
 * sette file che col tempo divergono.
 */

import type { CSSProperties } from 'react';
import { theme } from '../theme';

/**
 * Aspetto della <select>. La freccia di sistema è attaccata al bordo, cambia
 * da browser a browser e non è distanziabile in alcun modo: `appearance: none`
 * la toglie e la ridisegniamo come immagine di sfondo, staccata dal bordo
 * quanto il testo lo è dall'altro lato. Il padding destro di 36px tiene le
 * opzioni lunghe lontane dalla freccia.
 */
/**
 * Dimensione del testo nei campi (spec 022, R1). Non meno di 16 px: sotto
 * quella soglia Safari per iOS ingrandisce la pagina sul campo che riceve il
 * focus, e non la rimpicciolisce più all'uscita. Vale per input, select e
 * textarea; index.css la impone anche ai campi con uno stile proprio.
 */
export const CAMPO_FONT = 16;

const frecciaSelect =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5 6 6.5 11 1.5' fill='none' stroke='%23666' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";

const selectBase: CSSProperties = {
  padding: '8px 36px 8px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: CAMPO_FONT,
  minHeight: 40, boxSizing: 'border-box', backgroundColor: '#fff',
  backgroundImage: frecciaSelect, backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 12px center', backgroundSize: '12px 8px',
  appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none',
};

export const ui = {
  page: { padding: 32 },
  loading: { padding: 48, textAlign: 'center', color: '#666' },

  // Pulsanti. minHeight 40: bersaglio tattile adeguato anche su mobile.
  btn: { background: theme.primary, color: theme.primaryText, border: 'none', borderRadius: 8, padding: '8px 20px', minHeight: 40, cursor: 'pointer', fontWeight: 600 },
  btnSecondary: { background: '#e5e7eb', color: '#333', border: 'none', borderRadius: 8, padding: '8px 20px', minHeight: 40, cursor: 'pointer', fontWeight: 600 },
  btnSmall: { background: '#e5e7eb', border: 'none', borderRadius: 6, padding: '8px 14px', minHeight: 40, cursor: 'pointer', fontSize: 13, marginRight: 6 },
  btnDanger: { background: '#fee', color: theme.danger },
  // Bottone a sola icona (spec 016): quadrato da 40px come l'altezza dei
  // bottoni a testo, stesso sfondo di btnSmall. Con due icone (Rinnova) si
  // allarga quanto serve. Si usa tramite il componente BottoneIcona.
  btnIcona: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 2,
    minWidth: 40, height: 40, padding: '0 10px', boxSizing: 'border-box',
    background: '#e5e7eb', color: '#333', border: 'none', borderRadius: 6,
    cursor: 'pointer', marginRight: 6, verticalAlign: 'middle',
  },
  btnIconaPrimario: { background: theme.primary, color: theme.primaryText },
  // Dentro una tabella (R26) il bottone è la sola icona, senza sfondo: lo
  // sfondo leggero compare al passaggio del mouse (classe `btn-icona-nudo` in
  // index.css, perché gli stili inline non hanno :hover). L'area cliccabile
  // resta di 40px. Le varianti cambiano solo il colore dell'icona.
  btnIconaNudo: { background: 'transparent', color: '#4b5563', padding: '0 8px', marginRight: 2, borderRadius: 8 },
  btnIconaNudoPericolo: { color: theme.danger },
  btnIconaNudoPrimario: { color: theme.primary },

  // Form
  formCard: { background: '#fff', borderRadius: 12, padding: 24, marginBottom: 24, boxShadow: '0 2px 12px rgba(0,0,0,0.08)' },
  field: { marginBottom: 14 },
  label: { display: 'block', fontSize: 13, color: '#555', marginBottom: 4, fontWeight: 500 },
  // Messaggio sotto un campo sbagliato (spec 022, R26) e asterisco dei campi
  // obbligatori (R25), nascosto ai lettori di schermo: lo dice già `required`.
  erroreCampo: { margin: '4px 0 0', fontSize: 13, color: '#b91c1c' },
  asterisco: { color: '#b91c1c', marginLeft: 2 },
  input: { width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: CAMPO_FONT, boxSizing: 'border-box' },
  // Da aggiungere a btn/btnSmall quando il pulsante è disabilitato. Gli stili
  // inline non hanno :disabled, e senza questo un pulsante spento è identico a
  // uno attivo: si clicca e non succede niente, senza capire perché.
  btnDisabilitato: { opacity: 0.45, cursor: 'not-allowed' },
  // `select` per i menu affiancati ad altro (filtri, celle di tabella), che si
  // dimensionano sul contenuto; `selectPieno` per i campi di un form, che
  // occupano la riga come gli input.
  select: selectBase,
  selectPieno: { ...selectBase, width: '100%' },
  textarea: { width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: CAMPO_FONT, minHeight: 80, boxSizing: 'border-box' },
  formActions: { display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 8 },

  // Riga dei filtri sopra un elenco
  filterRow: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' },
  filterInput: { flex: 1, minWidth: 240, padding: '8px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: CAMPO_FONT, boxSizing: 'border-box' },

  // Tabelle
  table: { width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' },
  th: { padding: '12px 16px', textAlign: 'left', background: '#f1f5f9', fontSize: 13, fontWeight: 600, color: '#555', borderBottom: '1px solid #e5e7eb' },
  tr: { borderBottom: '1px solid #f1f5f9' },
  td: { padding: '11px 16px', fontSize: 14, color: '#333' },
  empty: { textAlign: 'center', color: '#999', marginTop: 32 },

  // Chip: un elemento scelto in un elenco (i soci di un incontro di gruppo),
  // con il pulsante per toglierlo.
  chip: { display: 'inline-flex', alignItems: 'center', gap: 6, background: '#eef2ff', color: '#1e293b', borderRadius: 999, padding: '4px 4px 4px 12px', fontSize: 14, fontWeight: 500 },
  chipRimuovi: { background: 'transparent', border: 'none', borderRadius: 999, width: 32, height: 32, cursor: 'pointer', fontSize: 16, lineHeight: 1, color: '#475569' },
} satisfies Record<string, CSSProperties>;
