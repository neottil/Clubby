import type { CSSProperties } from 'react';
import BottoneConMenu from './BottoneConMenu';
import type { SceltaInvio } from '../hooks/useSceltaInvio';
import { ui } from '../styles/ui';

/*
 * I due pezzi di "Crea e invia" / "Crea" nel passo di conferma (spec 017, S3):
 * il campo dell'indirizzo e il bottone con menu. Lo stato sta in
 * hooks/useSceltaInvio.ts.
 *
 * Con la spec 019 il passo non nomina il canale: il campo compare solo se
 * l'invio andrà per email, e se la ricevuta non si può inviare in nessun modo
 * resta solo Crea (prima c'era Crea e invia spento, 017 R21).
 */

type Scelta = SceltaInvio;

/** Il campo "Invia a", solo con Crea e invia scelto e l'invio per email. */
export function CampoInvia({ scelta }: { scelta: Scelta }) {
  if (!scelta.serveIndirizzo) return null;
  return (
    <label style={styles.campo}>
      Invia a
      <input
        type='email'
        style={ui.input}
        value={scelta.destinatario}
        onChange={e => scelta.setDestinatario(e.target.value)}
        placeholder='indirizzo@esempio.it'
        autoComplete='off'
        maxLength={254}
      />
      <span style={styles.nota}>
        Puoi cambiarlo per questo invio: la scheda del socio resta com'è.
      </span>
    </label>
  );
}

/** Il bottone di conferma, con il menu Crea e invia / Crea. */
export function BottoneEmetti({ scelta, onConferma, inCorso }: {
  scelta: Scelta;
  onConferma: () => void;
  inCorso: boolean;
}) {
  if (!scelta.possibile) {
    return (
      <button
        type='button'
        style={{ ...ui.btn, ...(inCorso ? ui.btnDisabilitato : {}) }}
        onClick={onConferma}
        disabled={inCorso}
      >
        {inCorso ? 'Emissione...' : 'Crea'}
      </button>
    );
  }
  return (
    <BottoneConMenu
      opzioni={[
        { valore: 'invia' as const, etichetta: 'Crea e invia' },
        { valore: 'crea' as const, etichetta: 'Crea' },
      ]}
      valore={scelta.modo}
      onCambia={scelta.setModo}
      onClick={onConferma}
      disabled={!!scelta.motivoBlocco}
      title={scelta.motivoBlocco || undefined}
      inCorso={inCorso}
      testoInCorso={scelta.invia ? 'Emissione e invio...' : 'Emissione...'}
    />
  );
}

const styles: Record<string, CSSProperties> = {
  campo: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: '#555', marginTop: 12 },
  nota: { fontSize: 12, color: '#6b7280' },
};
