import { useEffect, useId, useRef, useState } from 'react';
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
 */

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
  dropdown: {
    position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4,
    background: '#fff', border: '1px solid #ddd', borderRadius: 6,
    maxHeight: 220, overflowY: 'auto', zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
  },
  option: { padding: '10px 12px', fontSize: 14, cursor: 'pointer' },
  optionSelected: { background: '#eff6ff', fontWeight: 600 },
  // Evidenziata da tastiera o dal mouse: sfondo pieno e bordo a sinistra, così
  // si riconosce anche senza colori.
  optionAttiva: { background: '#e0e7ff', boxShadow: 'inset 3px 0 0 #2563eb' },
  empty: { padding: '8px 12px', fontSize: 13, color: '#999' },
};
