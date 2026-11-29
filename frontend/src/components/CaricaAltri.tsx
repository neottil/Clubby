import BottoneIcona from './BottoneIcona';
import { ChevronsDown, LoaderCircle } from 'lucide-react';

interface CaricaAltriProps {
  /** Righe già mostrate. */
  caricati: number;
  /** Righe che soddisfano i filtri in tutto. */
  totale: number;
  inCaricamento: boolean;
  onCaricaAltri: () => void;
}

/**
 * Piede di un elenco caricato a blocchi: dice a che punto si è del totale e,
 * se c'è dell'altro, offre "Carica altri" (una doppia freccia in giù, spec
 * 016). Il contatore evita che "Carica altri" sembri un pozzo senza fondo, e
 * accanto alla freccia dice anche di che cosa si tratta. Non mostra nulla a elenco vuoto.
 */
export default function CaricaAltri({ caricati, totale, inCaricamento, onCaricaAltri }: CaricaAltriProps) {
  if (caricati === 0) return null;

  return (
    <div style={styles.paginazione}>
      <span style={styles.conteggio}>{caricati} di {totale}</span>
      {caricati < totale && (
        <BottoneIcona
          icona={inCaricamento ? LoaderCircle : ChevronsDown}
          etichetta={inCaricamento ? 'Caricamento in corso' : 'Carica altri'}
          onClick={onCaricaAltri}
          disabled={inCaricamento}
          inCorso={inCaricamento}
          style={{ marginRight: 0 }}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  paginazione: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 16, flexWrap: 'wrap' },
  conteggio: { fontSize: 13, color: '#666' },
};
