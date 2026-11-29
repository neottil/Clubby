import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * Un pulsante a icona citato nel testo (spec 016): l'icona com'è nella pagina
 * seguita dal nome dell'azione, che è anche il suo suggerimento. Senza
 * l'icona il manuale descriverebbe pulsanti che a video non hanno più testo.
 */
export default function Pulsante({ icona: Icona, iconaSecondaria: IconaSecondaria, nome }: {
  icona: LucideIcon; iconaSecondaria?: LucideIcon; nome: string;
}) {
  return (
    <span style={stili.pulsante}>
      <span style={stili.pulsanteIcona} aria-hidden='true'>
        <Icona size={15} />
        {IconaSecondaria && <IconaSecondaria size={12} />}
      </span>
      <strong>{nome}</strong>
    </span>
  );
}

const stili: Record<string, CSSProperties> = {
  pulsante: { whiteSpace: 'nowrap' },
  pulsanteIcona: {
    display: 'inline-flex', alignItems: 'center', gap: 1, verticalAlign: '-3px',
    padding: '2px 4px', marginRight: 4, borderRadius: 4, background: '#e5e7eb', color: '#333',
  },
};
