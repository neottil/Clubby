/**
 * La striscia dei giorni del telefono (spec 023, R30-ter): sette bottoni con
 * il numero del giorno e un punto per slot nel colore del suo istruttore. Si
 * apre sull'intero mese con lo stesso aspetto: è la vista mese del telefono.
 *
 * Bottoni veri (<button aria-pressed>), raggiungibili con Tab e con un nome
 * completo ("martedì 15 dicembre, 2 incontri"): sette in settimana, fino a
 * 42 nel mese. Una griglia ARIA con le frecce sarebbe più rapida da
 * tastiera, ma su telefono, dove la striscia esiste, non serve, e i bottoni
 * semplici funzionano con ogni lettore di schermo.
 */

import type { CSSProperties } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import BottoneIcona from '../BottoneIcona';
import { dataDa, giornoEsteso, lunediDi, meseEsteso, piuGiorni, settimaneDelMese } from '../../utils/calendario';
import { theme } from '../../theme';

const INIZIALI = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
/** Quanti punti al più per giorno: oltre, la striscia diventerebbe un elenco. */
const PUNTI_MASSIMI = 3;

interface Props {
  /** Il giorno mostrato sotto, nella vista Giorno. */
  giorno: string;
  oggi: string;
  /** I colori degli slot di ciascun giorno, in ordine di ora. */
  punti: Map<string, string[]>;
  aperta: boolean;
  onScegli: (giorno: string) => void;
  onApri: (aperta: boolean) => void;
}

export default function StrisciaGiorni({ giorno, oggi, punti, aperta, onScegli, onApri }: Props) {
  const settimane = aperta
    ? settimaneDelMese(giorno)
    : [Array.from({ length: 7 }, (_, i) => piuGiorni(lunediDi(giorno), i))];
  const mese = giorno.slice(0, 7);

  // ‹ › spostano di una settimana o di un mese, secondo com'è aperta; il
  // giorno scelto si sposta con loro, e la vista Giorno lo segue.
  const sposta = (verso: 1 | -1) => {
    if (!aperta) { onScegli(piuGiorni(giorno, 7 * verso)); return; }
    const d = dataDa(giorno);
    d.setDate(1);
    d.setMonth(d.getMonth() + verso);
    onScegli(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`);
  };

  return (
    <div style={stili.striscia}>
      <div style={stili.testa}>
        <BottoneIcona icona={ChevronLeft} etichetta={aperta ? 'Mese precedente' : 'Settimana precedente'} onClick={() => sposta(-1)} style={stili.freccia} />
        <span style={stili.mese} aria-live='polite'>{meseEsteso(giorno)}</span>
        <BottoneIcona icona={ChevronRight} etichetta={aperta ? 'Mese successivo' : 'Settimana successiva'} onClick={() => sposta(1)} style={stili.freccia} />
      </div>

      <div style={stili.griglia} aria-hidden='true'>
        {INIZIALI.map((l, i) => <span key={i} style={stili.iniziale}>{l}</span>)}
      </div>
      {settimane.map(settimana => (
        <div key={settimana[0]} style={stili.griglia}>
          {settimana.map(g => {
            const colori = punti.get(g) ?? [];
            const scelto = g === giorno;
            const fuoriMese = aperta && g.slice(0, 7) !== mese;
            const quanti = colori.length;
            return (
              <button
                key={g}
                type='button'
                aria-pressed={scelto}
                aria-current={g === oggi ? 'date' : undefined}
                aria-label={`${giornoEsteso(g)}, ${quanti === 0 ? 'nessun incontro' : quanti === 1 ? '1 incontro' : `${quanti} incontri`}`}
                onClick={() => onScegli(g)}
                style={{
                  ...stili.giorno,
                  ...(fuoriMese ? stili.fuoriMese : {}),
                  ...(g === oggi && !scelto ? stili.oggi : {}),
                  ...(scelto ? stili.scelto : {}),
                }}
              >
                <span style={stili.numero}>{Number(g.slice(8, 10))}</span>
                <span style={stili.punti}>
                  {colori.slice(0, PUNTI_MASSIMI).map((c, i) => (
                    <span key={i} style={{ ...stili.punto, background: scelto ? theme.primaryText : c }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      ))}

      <button type='button' aria-expanded={aperta} onClick={() => onApri(!aperta)} style={stili.apri}>
        {aperta ? 'Mostra la settimana' : 'Mostra il mese'}
        {aperta ? <ChevronUp size={16} aria-hidden='true' /> : <ChevronDown size={16} aria-hidden='true' />}
      </button>
    </div>
  );
}

const stili: Record<string, CSSProperties> = {
  striscia: { background: '#fff', borderRadius: 12, padding: '8px 8px 4px', marginBottom: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.06)' },
  testa: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  freccia: { background: 'transparent', marginRight: 0 },
  mese: { fontWeight: 700, fontSize: 15 },
  griglia: { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 },
  iniziale: { textAlign: 'center', fontSize: 12, color: '#6b7280', fontWeight: 600, padding: '2px 0' },
  // 44 px: il bersaglio tattile minimo consigliato.
  giorno: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3,
    minHeight: 44, border: 'none', borderRadius: 10, background: 'transparent', color: '#1a1a2e',
    cursor: 'pointer', padding: '4px 0', fontVariantNumeric: 'tabular-nums',
  },
  numero: { fontSize: 15, fontWeight: 600, lineHeight: 1 },
  punti: { display: 'flex', gap: 3, height: 6 },
  punto: { width: 6, height: 6, borderRadius: '50%' },
  oggi: { boxShadow: `inset 0 0 0 2px ${theme.primary}` },
  scelto: { background: theme.primary, color: theme.primaryText },
  fuoriMese: { color: '#9ca3af' },
  apri: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, width: '100%', minHeight: 40,
    marginTop: 2, border: 'none', background: 'transparent', color: '#4b5563', fontSize: 14, cursor: 'pointer',
  },
};
