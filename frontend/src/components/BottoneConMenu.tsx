import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { ui } from '../styles/ui';
import { theme } from '../theme';

export interface OpzioneMenu<T extends string> {
  valore: T;
  etichetta: string;
  /** Spenta: si vede, ma non si sceglie. Il motivo compare al passaggio. */
  disabilitata?: boolean;
  motivo?: string;
}

interface BottoneConMenuProps<T extends string> {
  opzioni: OpzioneMenu<T>[];
  /** L'azione scelta: è l'etichetta del bottone e ciò che fa il click. */
  valore: T;
  onCambia: (valore: T) => void;
  onClick: () => void;
  disabled?: boolean;
  /** Durante l'azione il bottone mostra questo testo invece dell'etichetta. */
  testoInCorso?: string;
  inCorso?: boolean;
  title?: string;
}

/**
 * Bottone con menu (spec 017, S3): un'azione principale, e una freccia
 * accanto che apre le alternative. Nasce per "Crea e invia" / "Crea": il
 * bottone mostra l'azione scelta, e scegliere dal menu cambia l'azione senza
 * eseguirla, perché nessuna delle due si annulla.
 *
 * Il menu si apre verso l'alto: sta nel piede delle modali, e verso il basso
 * uscirebbe dalla card.
 */
export default function BottoneConMenu<T extends string>({
  opzioni, valore, onCambia, onClick, disabled, testoInCorso, inCorso, title,
}: BottoneConMenuProps<T>) {
  const [aperto, setAperto] = useState(false);
  const contenitore = useRef<HTMLDivElement>(null);

  // Un click fuori chiude il menu, come quelli del sistema.
  useEffect(() => {
    if (!aperto) return;
    const fuori = (e: MouseEvent) => {
      if (!contenitore.current?.contains(e.target as Node)) setAperto(false);
    };
    document.addEventListener('mousedown', fuori);
    return () => document.removeEventListener('mousedown', fuori);
  }, [aperto]);

  const scelta = opzioni.find(o => o.valore === valore);
  const spento = disabled || inCorso;

  return (
    <div ref={contenitore} style={styles.gruppo}>
      <button
        type='button'
        style={{ ...ui.btn, ...styles.principale, ...(spento ? ui.btnDisabilitato : {}) }}
        onClick={onClick}
        disabled={spento}
        title={title}
      >
        {inCorso && testoInCorso ? testoInCorso : scelta?.etichetta}
      </button>
      <button
        type='button'
        style={{ ...ui.btn, ...styles.freccia, ...(inCorso ? ui.btnDisabilitato : {}) }}
        onClick={() => setAperto(a => !a)}
        disabled={inCorso}
        aria-haspopup='menu'
        aria-expanded={aperto}
        aria-label={"Scegli l'azione"}
        title={"Scegli l'azione"}
      >
        <ChevronDown size={18} aria-hidden='true' focusable='false' />
      </button>
      {aperto && (
        <div role='menu' style={styles.menu}>
          {opzioni.map(o => (
            <button
              key={o.valore}
              type='button'
              role='menuitemradio'
              aria-checked={o.valore === valore}
              disabled={o.disabilitata}
              title={o.disabilitata ? o.motivo : undefined}
              style={{ ...styles.voce, ...(o.disabilitata ? styles.voceSpenta : {}) }}
              onClick={() => { onCambia(o.valore); setAperto(false); }}
            >
              <span style={styles.spunta}>
                {o.valore === valore && <Check size={16} aria-hidden='true' focusable='false' />}
              </span>
              <span>
                {o.etichetta}
                {o.disabilitata && o.motivo && <span style={styles.motivo}>{o.motivo}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  gruppo: { position: 'relative', display: 'inline-flex' },
  principale: { borderTopRightRadius: 0, borderBottomRightRadius: 0 },
  // Separata dal bottone da una linea del colore del testo, semitrasparente:
  // si legge come una parte a sé anche sul colore del club.
  freccia: {
    borderTopLeftRadius: 0, borderBottomLeftRadius: 0, padding: '0 10px',
    borderLeft: `1px solid ${theme.primaryText}55`,
    display: 'inline-flex', alignItems: 'center',
  },
  menu: {
    position: 'absolute', bottom: 'calc(100% + 6px)', right: 0, zIndex: 10,
    minWidth: 220, maxWidth: 'calc(100vw - 48px)',
    background: '#fff', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
    padding: 6, display: 'flex', flexDirection: 'column',
  },
  voce: {
    display: 'flex', alignItems: 'flex-start', gap: 8, textAlign: 'left',
    background: 'transparent', border: 'none', borderRadius: 6, padding: '10px 10px',
    minHeight: 40, cursor: 'pointer', font: 'inherit', fontSize: 14, color: '#111',
  },
  voceSpenta: { color: '#9ca3af', cursor: 'not-allowed' },
  spunta: { width: 16, flexShrink: 0, display: 'inline-flex', paddingTop: 2 },
  motivo: { display: 'block', fontSize: 12, color: '#6b7280', marginTop: 2, lineHeight: 1.4 },
};
