import type { CSSProperties } from 'react';
import type { DocumentoEmesso } from '../api/client';
import Modal from './Modal';
import { euro } from '../utils/formato';
import { nomeFileRicevuta, scaricaBlob, pdfDaBase64 } from '../utils/ricevuta';
import { ui } from '../styles/ui';
import { theme } from '../theme';

interface RicevutaEmessaProps {
  emessa: DocumentoEmesso;
  /** "Ricevuta" o "Ricevuta libera": solo il titolo cambia. */
  tipo?: string;
  onChiudi: () => void;
}

/**
 * L'ultimo passo dell'emissione (spec 017, R22): com'è andata, e la domanda se
 * scaricare il PDF.
 *
 * Prima il PDF si scaricava da solo alla conferma. Ora lo si chiede: il
 * download parte da un tocco, che sui telefoni è più affidabile, e chi ha
 * appena mandato la ricevuta per email non si ritrova un file che non voleva.
 * Il PDF è già nella risposta dell'emissione: Scarica non fa un'altra
 * richiesta. Chiudere non perde niente, la ricevuta si riapre dall'elenco.
 */
export default function RicevutaEmessa({ emessa, tipo = 'Ricevuta', onChiudi }: RicevutaEmessaProps) {
  const scarica = () => {
    // Il nome dall'unica funzione che decide come si chiama una ricevuta,
    // come per il download dalle tabelle.
    scaricaBlob(pdfDaBase64(emessa.pdf_base64), nomeFileRicevuta(emessa.anno, emessa.numero));
    onChiudi();
  };

  return (
    <Modal
      title={`${tipo} emessa`}
      width={440}
      onClose={onChiudi}
      footer={
        <>
          <button type='button' style={ui.btnSecondary} onClick={onChiudi}>Chiudi</button>
          <button type='button' style={ui.btn} onClick={scarica}>Scarica il PDF</button>
        </>
      }
    >
      <p style={styles.riga}>
        Ricevuta n. <strong>{emessa.numero}/{emessa.anno}</strong> emessa per <strong>{euro(emessa.importo)}</strong>.
      </p>
      {emessa.invio && (
        emessa.invio.esito === 'inviato' ? (
          <p style={{ ...styles.riga, color: theme.success }}>
            Inviata per email a <strong>{emessa.invio.destinatario}</strong>.
          </p>
        ) : (
          <p style={{ ...styles.riga, color: theme.danger }}>
            Invio per email a <strong>{emessa.invio.destinatario}</strong> non riuscito: {emessa.invio.errore}
            <br />
            <span style={styles.nota}>Puoi riprovare da Ricevute emesse.</span>
          </p>
        )
      )}
      <p style={styles.riga}>Vuoi scaricare il PDF?</p>
    </Modal>
  );
}

const styles: Record<string, CSSProperties> = {
  riga: { margin: '0 0 12px', fontSize: 14, color: '#374151', lineHeight: 1.5, overflowWrap: 'anywhere' },
  nota: { color: '#6b7280', fontSize: 13 },
};
