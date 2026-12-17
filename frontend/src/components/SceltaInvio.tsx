import type { CSSProperties } from 'react';
import BottoneConMenu from './BottoneConMenu';
import type { SceltaInvio } from '../hooks/useSceltaInvio';
import { ui } from '../styles/ui';
import Campo from './Campo';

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
    <Campo
      controllo={scelta.controllo} nome='destinatario' etichetta='Invia a' obbligatorio style={styles.campo}
      sotto={<p style={styles.nota}>Puoi cambiarlo per questo invio: la scheda del socio resta com'è.</p>}
    >
      {attributi => (
        <input
          {...attributi}
          type='email'
          style={ui.input}
          value={scelta.destinatario}
          onChange={e => scelta.setDestinatario(e.target.value)}
          placeholder='indirizzo@esempio.it'
          autoComplete='off'
          maxLength={254}
        />
      )}
    </Campo>
  );
}

/**
 * Il bottone di conferma, con il menu Crea e invia / Crea. È il bottone di
 * invio del form della modale (spec 022, R23): l'azione la fa il suo onSubmit,
 * dopo aver controllato l'indirizzo con scelta.controllo.
 */
export function BottoneEmetti({ scelta, inCorso }: {
  scelta: Scelta;
  inCorso: boolean;
}) {
  if (!scelta.possibile) {
    return (
      <button
        type='submit'
        style={{ ...ui.btn, ...(inCorso ? ui.btnDisabilitato : {}) }}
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
      invia
      inCorso={inCorso}
      testoInCorso={scelta.invia ? 'Emissione e invio...' : 'Emissione...'}
    />
  );
}

const styles: Record<string, CSSProperties> = {
  campo: { marginTop: 12 },
  nota: { fontSize: 12, color: '#6b7280', margin: '6px 0 0' },
};
