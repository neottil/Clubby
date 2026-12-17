import { useContext, type CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ui } from '../styles/ui';
import { ContestoTabella } from './contestoTabella';

interface BottoneIconaProps {
  /** L'icona dell'azione (da lucide-react). */
  icona: LucideIcon;
  /**
   * Seconda icona, più piccola, accanto alla prima: serve quando la stessa
   * icona indica due azioni vicine (la tessera per Tessera e, con le frecce,
   * per Rinnova).
   */
  iconaSecondaria?: LucideIcon;
  /**
   * L'azione per esteso, con il nome della riga quando c'è ("Modifica Anna
   * Conti"). Diventa l'aria-label e, se `title` manca, anche il suggerimento.
   */
  etichetta: string;
  /** Suggerimento diverso dall'etichetta, quando c'è altro da spiegare. */
  title?: string;
  /** Facoltativo per il bottone di invio di un form: lì agisce l'onSubmit. */
  onClick?: () => void;
  /**
   * Bottone di invio del form che lo contiene (spec 022, R23): type="submit",
   * così anche Invio in un campo lo preme. Tutti gli altri sono type="button".
   */
  invia?: boolean;
  /**
   * id del form a cui appartiene, quando il bottone non può starci dentro
   * (una riga di tabella: un <form> non può avvolgere un <tr>).
   */
  form?: string;
  disabled?: boolean;
  /** `pericolo` per le azioni distruttive (rosso), `primario` per quelle evidenziate. */
  variante?: 'normale' | 'pericolo' | 'primario';
  /** Per i bottoni che aprono e chiudono un pannello (Movimenti). */
  ariaExpanded?: boolean;
  /** Azione in corso: l'icona gira e il bottone lo dichiara ai lettori di schermo. */
  inCorso?: boolean;
  style?: CSSProperties;
}

/**
 * Bottone a sola icona (spec 016), usato nelle celle delle tabelle e accanto
 * agli elenchi al posto dei bottoni a testo. Dentro una tabella è la sola
 * icona, senza sfondo; fuori ha lo sfondo grigio (o il colore principale)
 * come i bottoni a testo.
 *
 * Il testo non sparisce: sta nell'aria-label, che legge un lettore di schermo,
 * e nel title, che compare passando il mouse. Le icone hanno aria-hidden,
 * altrimenti l'azione verrebbe annunciata due volte.
 */
export default function BottoneIcona({
  icona: Icona, iconaSecondaria: IconaSecondaria, etichetta, title, onClick,
  invia = false, form, disabled, variante = 'normale', ariaExpanded, inCorso, style,
}: BottoneIconaProps) {
  const inTabella = useContext(ContestoTabella);
  const stile: CSSProperties = {
    ...ui.btnIcona,
    ...(variante === 'pericolo' ? ui.btnDanger : {}),
    ...(variante === 'primario' ? ui.btnIconaPrimario : {}),
    ...(inTabella ? ui.btnIconaNudo : {}),
    ...(inTabella && variante === 'pericolo' ? ui.btnIconaNudoPericolo : {}),
    ...(inTabella && variante === 'primario' ? ui.btnIconaNudoPrimario : {}),
    // Durante un caricamento il bottone è spento ma la rotellina deve vedersi.
    ...(disabled && !inCorso ? ui.btnDisabilitato : {}),
    ...style,
  };
  return (
    <button
      type={invia ? 'submit' : 'button'}
      form={form}
      className={inTabella ? 'btn-icona-nudo' : undefined}
      style={stile}
      onClick={onClick}
      disabled={disabled}
      aria-label={etichetta}
      title={title ?? etichetta}
      aria-expanded={ariaExpanded}
      aria-busy={inCorso || undefined}
    >
      <Icona size={18} aria-hidden='true' focusable='false' className={inCorso ? 'icona-gira' : undefined} />
      {IconaSecondaria && <IconaSecondaria size={14} aria-hidden='true' focusable='false' />}
    </button>
  );
}
