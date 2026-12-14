import Modal from './Modal';
import type { StatoConferma } from '../hooks/useConferma';
import { ui } from '../styles/ui';
import { theme } from '../theme';

/**
 * Conferma di un'azione nella grafica dell'app, al posto del `confirm()` del
 * browser (spec 016). Titolo, testo e verbo arrivano dalla richiesta passata a
 * `useConferma().chiedi`; a richiesta vuota non mostra niente, quindi la
 * pagina la monta una volta sola e non deve controllare se è aperta.
 *
 * In fondo c'è solo il bottone di conferma, a testo perché dice che cosa
 * succede; per annullare c'è la X in alto a destra (oltre a Esc e al clic
 * fuori), spenta finché l'azione è in corso.
 */
export default function Conferma({ stato }: { stato: StatoConferma }) {
  const { richiesta, inCorso, annulla, conferma } = stato;
  if (!richiesta) return null;
  const colore = richiesta.variante === 'primario'
    ? { background: theme.primary, color: theme.primaryText }
    : { background: theme.danger, color: '#fff' };

  return (
    <Modal
      title={richiesta.titolo}
      width={420}
      onClose={() => { if (!inCorso) annulla(); }}
      conChiudi
      // Il focus va sulla X, l'azione sicura (spec 022, R12): un Invio di
      // troppo non deve eliminare niente.
      focusSuChiudi
      footer={
        <button
          style={{ ...ui.btn, ...colore, ...(inCorso ? ui.btnDisabilitato : {}) }}
          onClick={conferma}
          disabled={inCorso}
        >
          {inCorso ? 'Attendi...' : richiesta.etichetta}
        </button>
      }
    >
      <div style={stili.testo}>
        {richiesta.testo.map((paragrafo, i) => (
          <p key={i} style={i === richiesta.testo.length - 1 ? stili.ultimo : stili.paragrafo}>{paragrafo}</p>
        ))}
      </div>
    </Modal>
  );
}

const stili: Record<string, React.CSSProperties> = {
  testo: { fontSize: 14, color: '#333', lineHeight: 1.5 },
  paragrafo: { margin: '0 0 10px' },
  ultimo: { margin: 0 },
};
