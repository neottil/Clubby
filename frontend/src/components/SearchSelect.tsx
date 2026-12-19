import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { corrispondeRicerca } from '../utils/ricerca';
import { CAMPO_FONT } from '../styles/ui';

/**
 * Select con ricerca testuale: un input che filtra le opzioni mentre si
 * digita, al posto della <select> nativa (illeggibile appena le opzioni sono
 * più di una decina, e su mobile apre il picker di sistema).
 *
 * Componente generico e senza dominio: sa solo estrarre da ogni opzione il
 * valore (quello che finisce in `value`/`onChange`) e l'etichetta (quella
 * mostrata a video e su cui filtra). I wrapper di dominio — SocioSelect,
 * ActivitySelect — lo configurano e restano il punto in cui vivono etichette
 * e regole specifiche.
 *
 * Segue il modello ARIA "combobox" con elenco (spec 022, R14): frecce su e
 * giù spostano l'opzione evidenziata, Invio la sceglie, Esc chiude lasciando
 * il valore di prima. Il focus resta sempre nel campo; l'opzione evidenziata
 * la annuncia aria-activedescendant.
 *
 * L'elenco è `position: fixed`, con le coordinate prese dal campo (spec 024):
 * dentro una modale il corpo scorre (`overflow-y: auto`), e un elenco
 * `absolute` ne faceva parte, tagliato dal bordo e visibile solo scorrendo.
 * Un discendente `fixed` non viene tagliato dall'overflow degli antenati
 * finché nessuno di loro ha `transform`, `filter` o `contain`: se un giorno la
 * modale o la card ne avessero uno, l'elenco tornerebbe relativo a quella.
 * Resta nello stesso punto del DOM, quindi dentro il <dialog> (top layer, non
 * inerte) e con gli stessi legami ARIA.
 */

/** Spazio fra campo ed elenco, e margine minimo dal bordo della parte visibile. */
const DISTANZA = 4;
const MARGINE = 8;
/** Altezza massima dell'elenco, come prima della spec 024. */
const ALTEZZA_MAX = 220;
/** Sotto almeno questo spazio (circa 3 righe) l'elenco prova ad aprirsi sopra. */
const ALTEZZA_MIN_SOTTO = 160;

/** Il primo antenato che scorre in verticale: il corpo di una modale, di solito. */
function contenitoreCheScorre(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
}

/**
 * Mette l'elenco attaccato al campo, sotto o sopra (spec 024, R1–R3, R6).
 * Restituisce false se il campo è uscito dalla vista del suo contenitore che
 * scorre (R5): l'elenco va chiuso.
 */
function posizionaElenco(campo: HTMLElement, lista: HTMLElement, contenitore: HTMLElement | null): boolean {
  const r = campo.getBoundingClientRect();
  if (contenitore) {
    const c = contenitore.getBoundingClientRect();
    if (r.bottom <= c.top || r.top >= c.bottom) return false;
  }
  // La parte davvero visibile: su telefono la tastiera la accorcia, e
  // visualViewport è l'unica misura che lo sa. offsetTop la riporta nelle
  // coordinate di getBoundingClientRect e di position: fixed.
  const vv = window.visualViewport;
  const cima = vv ? vv.offsetTop : 0;
  const fondo = vv ? vv.offsetTop + vv.height : window.innerHeight;
  const sotto = fondo - r.bottom - DISTANZA - MARGINE;
  const sopra = r.top - cima - DISTANZA - MARGINE;
  const versoAlto = sotto < ALTEZZA_MIN_SOTTO && sopra > sotto;
  Object.assign(lista.style, {
    left: `${r.left}px`,
    width: `${r.width}px`,
    maxHeight: `${Math.max(0, Math.min(ALTEZZA_MAX, versoAlto ? sopra : sotto))}px`,
    // Verso l'alto il bordo inferiore dell'elenco va sopra il campo: con
    // translateY(-100%) non serve conoscerne l'altezza, che cambia filtrando.
    top: versoAlto ? `${r.top - DISTANZA}px` : `${r.bottom + DISTANZA}px`,
    transform: versoAlto ? 'translateY(-100%)' : 'none',
  });
  return true;
}

/** Attributi del campo che arrivano dal form: etichetta, obbligo, errore. */
export interface AttributiCampo {
  /** id del campo, per legarlo a una <label htmlFor>. */
  id?: string;
  /** Nome accessibile quando non c'è un'etichetta visibile (filtri). */
  'aria-label'?: string;
  required?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

interface SearchSelectProps<T> extends AttributiCampo {
  options: T[];
  /** Valore attualmente selezionato (stringa vuota = nessuna selezione). */
  value: string;
  onChange: (value: string) => void;
  /** Valore memorizzato per l'opzione: quello passato a onChange e confrontato con `value`. */
  getValue: (option: T) => string;
  /** Etichetta mostrata a video e usata per il filtro testuale. */
  getLabel: (option: T) => string;
  placeholder?: string;
  /** Messaggio quando la ricerca non produce risultati. */
  emptyLabel?: string;
  /**
   * Se impostata, aggiunge in cima un'opzione che riporta la selezione a
   * stringa vuota, con questa etichetta (es. "Tutte le attività"). Serve nei
   * filtri, dove "nessuna selezione" è a sua volta una scelta valida e deve
   * restare raggiungibile dopo aver scelto un valore.
   */
  resetLabel?: string;
}

export default function SearchSelect<T>({
  options,
  value,
  onChange,
  getValue,
  getLabel,
  placeholder,
  emptyLabel,
  resetLabel,
  id,
  required,
  ...aria
}: SearchSelectProps<T>) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  // Indice dell'opzione evidenziata nell'elenco filtrato; -1 = nessuna.
  const [attiva, setAttiva] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const prefisso = useId();
  const idLista = `${prefisso}-lista`;
  const idOpzione = (i: number) => `${prefisso}-opz-${i}`;

  // Normalizza opzioni ed eventuale reset in un'unica lista {value, label}:
  // da qui in giù filtro, rendering e selezione non devono più distinguerli.
  const entries: Array<{ value: string; label: string }> = [
    ...(resetLabel !== undefined ? [{ value: '', label: resetLabel }] : []),
    ...options.map(o => ({ value: getValue(o), label: getLabel(o) })),
  ];

  const selected = entries.find(e => e.value === value) ?? null;

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const filtered = entries.filter(e => corrispondeRicerca(e.label, query));

  // A elenco aperto la posizione segue il campo (spec 024, R4): scorrimento
  // di qualunque contenitore (in cattura, perché lo scroll non risale), finestra
  // ridimensionata, tastiera del telefono che si apre o si chiude. Il calcolo è
  // scritto direttamente nello stile dell'elenco, senza stato: scorrendo non
  // serve rifare il render del componente. useLayoutEffect: la prima posizione
  // c'è già quando l'elenco compare.
  useLayoutEffect(() => {
    const campo = inputRef.current;
    const lista = listaRef.current;
    if (!open || !campo || !lista) return;
    const contenitore = contenitoreCheScorre(campo);
    let frame = 0;
    const aggiorna = () => {
      if (!posizionaElenco(campo, lista, contenitore)) {
        setOpen(false); setQuery(''); setAttiva(-1);
      }
    };
    const alProssimoFrame = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(aggiorna);
    };
    aggiorna();
    const vv = window.visualViewport;
    window.addEventListener('scroll', alProssimoFrame, true);
    window.addEventListener('resize', alProssimoFrame);
    vv?.addEventListener('resize', alProssimoFrame);
    vv?.addEventListener('scroll', alProssimoFrame);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', alProssimoFrame, true);
      window.removeEventListener('resize', alProssimoFrame);
      vv?.removeEventListener('resize', alProssimoFrame);
      vv?.removeEventListener('scroll', alProssimoFrame);
    };
  }, [open]);

  // L'opzione evidenziata resta visibile scorrendo l'elenco con le frecce.
  useEffect(() => {
    if (!open || attiva < 0) return;
    document.getElementById(idOpzione(attiva))?.scrollIntoView({ block: 'nearest' });
    // idOpzione dipende solo dal prefisso, stabile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attiva, open]);

  // Aperto mostra ciò che si sta digitando, chiuso l'etichetta selezionata.
  const displayValue = open ? query : selected?.label ?? '';

  const select = (entryValue: string) => {
    onChange(entryValue);
    setQuery('');
    setOpen(false);
    setAttiva(-1);
  };

  const apri = () => {
    setOpen(true);
    setQuery('');
    // Si parte dall'opzione già scelta, se c'è: è lì che si vuole tornare.
    setAttiva(entries.findIndex(e => e.value === value));
  };

  const chiudi = () => { setOpen(false); setQuery(''); setAttiva(-1); };

  const daTastiera = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { apri(); return; }
      if (filtered.length === 0) return;
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      setAttiva(i => (i < 0 ? (passo > 0 ? 0 : filtered.length - 1) : (i + passo + filtered.length) % filtered.length));
    } else if (e.key === 'Enter') {
      // Invio sceglie l'opzione evidenziata, e non invia il form che contiene
      // il campo: a elenco aperto è una scelta, non una conferma.
      if (open) {
        e.preventDefault();
        if (attiva >= 0 && attiva < filtered.length) select(filtered[attiva].value);
        else if (filtered.length === 1) select(filtered[0].value);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        // Fermato qui: dentro una modale, Esc chiuderebbe anche quella.
        e.preventDefault();
        e.stopPropagation();
        chiudi();
      }
    } else if (e.key === 'Tab') {
      if (open) chiudi();
    }
  };

  return (
    <div style={styles.wrapper} ref={wrapperRef}>
      <input
        ref={inputRef}
        id={id}
        style={styles.input}
        value={displayValue}
        placeholder={placeholder ?? 'Cerca...'}
        role='combobox'
        aria-expanded={open}
        aria-autocomplete='list'
        aria-controls={idLista}
        aria-activedescendant={open && attiva >= 0 && attiva < filtered.length ? idOpzione(attiva) : undefined}
        aria-required={required || undefined}
        {...aria}
        autoComplete='off'
        autoCorrect='off'
        autoCapitalize='off'
        spellCheck={false}
        onFocus={apri}
        // Anche su click, non solo su focus: dopo una selezione l'input resta
        // focalizzato, quindi un secondo click non rifarebbe scattare onFocus
        // e il campo sembrerebbe bloccato sul valore già scelto.
        onClick={() => { if (!open) apri(); }}
        onChange={e => { setQuery(e.target.value); setAttiva(-1); if (!open) setOpen(true); }}
        onKeyDown={daTastiera}
      />
      {/* L'elenco esiste sempre (aria-controls deve puntare a qualcosa), e si
          nasconde a combobox chiuso. */}
      <div ref={listaRef} id={idLista} style={styles.dropdown} role='listbox' hidden={!open}>
        {open && filtered.length === 0 && (
          <div style={styles.empty}>{emptyLabel ?? 'Nessun risultato'}</div>
        )}
        {open && filtered.map((e, i) => (
          <div
            key={e.value}
            id={idOpzione(i)}
            role='option'
            aria-selected={e.value === value}
            style={{
              ...styles.option,
              ...(e.value === value ? styles.optionSelected : {}),
              ...(i === attiva ? styles.optionAttiva : {}),
            }}
            // onMouseDown e non onClick: il blur dell'input (che chiude il
            // dropdown) arriverebbe prima del click, annullando la scelta.
            onMouseDown={ev => { ev.preventDefault(); select(e.value); }}
            onMouseMove={() => { if (attiva !== i) setAttiva(i); }}
          >
            {e.label}
          </div>
        ))}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: { position: 'relative' },
  input: {
    width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #ddd',
    fontSize: CAMPO_FONT, boxSizing: 'border-box',
  },
  // Posizione, larghezza e altezza massima le scrive posizionaElenco.
  dropdown: {
    position: 'fixed', boxSizing: 'border-box',
    background: '#fff', border: '1px solid #ddd', borderRadius: 6,
    overflowY: 'auto', overscrollBehavior: 'contain', zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
  },
  option: { padding: '10px 12px', fontSize: 14, cursor: 'pointer' },
  optionSelected: { background: '#eff6ff', fontWeight: 600 },
  // Evidenziata da tastiera o dal mouse: sfondo pieno e bordo a sinistra, così
  // si riconosce anche senza colori.
  optionAttiva: { background: '#e0e7ff', boxShadow: 'inset 3px 0 0 #2563eb' },
  empty: { padding: '8px 12px', fontSize: 13, color: '#999' },
};
