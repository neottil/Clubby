import { useId, useLayoutEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import BottoneIcona from './BottoneIcona';

interface ModalProps {
  /** Titolo mostrato in testa alla card. Omesso, l'intestazione non viene resa. */
  title?: string;
  /** Larghezza della card. Il default (360) è quello del dettaglio incontro
   *  nella pagina Voucher; contenuti più larghi (es. una nota Markdown)
   *  possono chiedere di più. */
  width?: number;
  onClose: () => void;
  children: ReactNode;
  /** Contenuto della riga di azioni in fondo (tipicamente i bottoni). */
  footer?: ReactNode;
  /**
   * Mostra la X in alto a destra che chiude la modale (spec 016). Per le
   * modali di sola lettura, al posto del vecchio bottone "Chiudi" in fondo;
   * quelle con un form si chiudono con la X di Annulla accanto alla spunta.
   */
  conChiudi?: boolean;
  /**
   * Il focus all'apertura va sulla X invece che sul primo campo (spec 022,
   * R12): per le conferme, dove l'azione sicura è non fare niente.
   */
  focusSuChiudi?: boolean;
  /**
   * Modale che raccoglie dati (spec 022, R23): corpo e azioni stanno in un
   * <form noValidate> che chiama questa funzione all'invio (Invio in un campo
   * o il bottone type="submit" fra le azioni).
   */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
}

/** Il punto (clientX/clientY) cade fuori dal riquadro dell'elemento. */
function fuoriDa(e: React.PointerEvent, elemento: HTMLElement): boolean {
  const r = elemento.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

/**
 * Modale generica: un <dialog> aperto con showModal() (spec 022).
 *
 * È il browser a rendere inerte la pagina dietro (niente Tab né lettore di
 * schermo fuori dalla modale), a tenerla sopra tutto (top layer, sopra
 * qualunque z-index) e a riportare il focus sul bottone che l'aveva aperta
 * quando si chiude. Velo e blocco dello scorrimento stanno in index.css
 * (`dialog.modale`), perché gli stili inline non arrivano a ::backdrop.
 *
 * Aperta e chiusa resta una decisione della pagina, come prima: la modale è
 * aperta finché è montata. Esc non chiude da sé il <dialog>: l'evento cancel
 * viene fermato e diventa una chiamata a onClose, così è la pagina a decidere
 * (la Conferma, per esempio, non si chiude durante l'azione).
 *
 * Clic fuori: closedby="any" lo farebbe senza codice, ma Safari non lo
 * supporta. Chiude se la pressione e il rilascio cadono entrambi fuori dal
 * riquadro della card, così un trascinamento per selezionare del testo che
 * finisce sul velo non la chiude.
 */
export default function Modal({ title, width = 360, onClose, children, footer, conChiudi, focusSuChiudi, onSubmit }: ModalProps) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const chiudi = useRef<HTMLDivElement>(null);
  const premutoFuori = useRef(false);
  const idTitolo = useId();

  // Sempre l'ultima versione di onClose, senza riaprire la modale quando la
  // pagina passa una funzione nuova a ogni render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // useLayoutEffect e non useEffect: la chiusura deve avvenire prima che
  // React tolga il <dialog> dal documento, perché il browser restituisca il
  // focus a chi l'aveva aperta. La pulizia di un useEffect arriva dopo, a
  // elemento già staccato, e il focus finirebbe sul body.
  useLayoutEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!d.open) d.showModal();
    // showModal() mette il focus sul primo controllo della modale (la X, se
    // c'è). Il campo che deve riceverlo lo dichiara con data-autofocus: il
    // prop autoFocus di React non basta, perché scatta quando il <dialog> è
    // ancora chiuso e invisibile, e non scrive l'attributo nel DOM.
    if (focusSuChiudi) chiudi.current?.querySelector<HTMLElement>('button')?.focus();
    else d.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      if (d.open) d.close();
      // Di norma ci pensa close(); se il bottone che l'aveva aperta esiste
      // ancora e il focus è rimasto sul body, glielo si riporta.
      if (opener?.isConnected && (document.activeElement === document.body || document.activeElement === null)) {
        opener.focus();
      }
    };
  }, [focusSuChiudi]);

  return (
    <dialog
      ref={dialogo}
      className='modale'
      aria-labelledby={title ? idTitolo : undefined}
      onCancel={e => { e.preventDefault(); onCloseRef.current(); }}
      onPointerDown={e => { premutoFuori.current = !!card.current && fuoriDa(e, card.current); }}
      onPointerUp={e => {
        if (premutoFuori.current && card.current && fuoriDa(e, card.current)) onCloseRef.current();
        premutoFuori.current = false;
      }}
    >
      <div ref={card} style={{ ...styles.card, width, maxWidth: 'calc(100vw - 32px)' }}>
        {(title || conChiudi) && (
          <div style={styles.testata}>
            {/* h1: un <dialog> è una finestra a sé, e questo è il suo titolo
                principale (spec 022, R13). L'aspetto resta quello di prima. */}
            {title ? <h1 id={idTitolo} style={styles.title}>{title}</h1> : <span />}
            {conChiudi && (
              <div ref={chiudi} style={styles.chiudiBox}>
                <BottoneIcona icona={X} etichetta='Chiudi' onClick={() => onCloseRef.current()} style={styles.chiudi} />
              </div>
            )}
          </div>
        )}
        {onSubmit ? (
          // display: contents: il form non spezza la colonna flessibile della
          // card, e il corpo continua a scorrere con le azioni sempre in vista.
          <form noValidate onSubmit={onSubmit} style={styles.form}>
            <div style={styles.body}>{children}</div>
            {footer && <div style={styles.actions}>{footer}</div>}
          </form>
        ) : (
          <>
            <div style={styles.body}>{children}</div>
            {footer && <div style={styles.actions}>{footer}</div>}
          </>
        )}
      </div>
    </dialog>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    background: '#fff', borderRadius: 12, padding: 24,
    boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
    // La card non deve mai superare l'altezza della finestra: è il corpo a
    // scrollare, così titolo e azioni restano sempre raggiungibili. dvh e non
    // vh (spec 022, R3): su Safari per iOS 100vh è l'altezza a barre nascoste,
    // e con le barre visibili il fondo finirebbe sotto la barra degli strumenti.
    maxHeight: 'calc(100dvh - 32px)', display: 'flex', flexDirection: 'column',
    boxSizing: 'border-box', color: '#1a1a2e',
  },
  testata: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexShrink: 0 },
  title: { margin: 0, fontSize: 16, fontWeight: 700, alignSelf: 'center' },
  chiudiBox: { display: 'contents' },
  // In alto a destra, fuori dal flusso del titolo: trasparente come la × degli
  // avvisi, per non sembrare un'azione sul contenuto.
  chiudi: { marginRight: -8, marginTop: -8, background: 'transparent', color: '#555' },
  body: { overflowY: 'auto', minHeight: 0 },
  form: { display: 'contents' },
  actions: { display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 16, flexShrink: 0 },
};
