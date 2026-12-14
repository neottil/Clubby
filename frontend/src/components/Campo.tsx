import type { CSSProperties, ReactNode } from 'react';
import { ui } from '../styles/ui';
import type { AttributiCampo } from './SearchSelect';
import type { ControlloForm } from '../hooks/useControlloForm';

/**
 * Etichetta, campo e messaggio d'errore di un form (spec 022, R15, R25–R26).
 * L'etichetta è legata al campo (htmlFor/id), l'asterisco dei campi
 * obbligatori è nascosto ai lettori di schermo (lo dice già `required`), il
 * messaggio sotto il campo è legato con aria-describedby. Il campo vero lo
 * disegna chi usa il componente, con gli attributi che riceve.
 */
interface CampoProps<K extends string> {
  controllo: ControlloForm<K>;
  nome: K;
  etichetta: ReactNode;
  obbligatorio?: boolean;
  /** Accanto all'etichetta, a destra (es. la spunta Markdown delle note). */
  accanto?: ReactNode;
  /** Sotto il campo, prima dell'eventuale errore (es. un suggerimento). */
  sotto?: ReactNode;
  style?: CSSProperties;
  children: (attributi: AttributiCampo) => ReactNode;
}

export default function Campo<K extends string>({
  controllo, nome, etichetta, obbligatorio = false, accanto, sotto, style, children,
}: CampoProps<K>) {
  const attributi = controllo.attributi(nome, obbligatorio);
  const errore = controllo.errori[nome];
  const label = (
    <label style={ui.label} htmlFor={attributi.id}>
      {etichetta}
      {obbligatorio && <span aria-hidden='true' style={ui.asterisco}>*</span>}
    </label>
  );
  return (
    <div style={style ?? ui.field}>
      {accanto ? <div style={stili.rigaEtichetta}>{label}{accanto}</div> : label}
      {children(attributi)}
      {sotto}
      {errore && <p id={`${attributi.id}-errore`} style={ui.erroreCampo}>{errore}</p>}
    </div>
  );
}

const stili = {
  rigaEtichetta: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
} satisfies Record<string, CSSProperties>;
