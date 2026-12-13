import { useState, type CSSProperties } from 'react';
import type { createApiClient, DocumentoEmesso, EsitoInvio } from '../api/client';
import Modal from './Modal';
import { AzioniNotificaNonConsegnata, InvioPerEmail } from './InvioRicevute';
import { notificaNonConsegnata } from '../utils/invio';
import { euro } from '../utils/formato';
import { nomeFileRicevuta, scaricaBlob, pdfDaBase64 } from '../utils/ricevuta';
import { ui } from '../styles/ui';
import { theme } from '../theme';

interface RicevutaEmessaProps {
  emessa: DocumentoEmesso;
  /** "Ricevuta" o "Ricevuta libera": solo il titolo cambia. */
  tipo?: string;
  onChiudi: () => void;
  /** Per Riprova / Invia per email dopo una notifica non consegnata (spec 019). */
  api: ReturnType<typeof createApiClient>;
  emailConfigurata: boolean | null;
  /** L'email della scheda, proposta per l'invio per email. */
  emailProposta?: string;
}

/**
 * L'ultimo passo dell'emissione (spec 017, R22): com'è andata, e la domanda se
 * scaricare il PDF. Una notifica non consegnata (spec 019) si risolve qui, con
 * Riprova o Invia per email; una notifica partita lascia comunque l'invio per
 * email dietro un link, se il socio non la vede (spec 020).
 *
 * Prima il PDF si scaricava da solo alla conferma. Ora lo si chiede: il
 * download parte da un tocco, che sui telefoni è più affidabile, e chi ha
 * appena mandato la ricevuta per email non si ritrova un file che non voleva.
 * Il PDF è già nella risposta dell'emissione: Scarica non fa un'altra
 * richiesta. Chiudere non perde niente, la ricevuta si riapre dall'elenco.
 */
export default function RicevutaEmessa({ emessa, tipo = 'Ricevuta', onChiudi, api, emailConfigurata, emailProposta = '' }: RicevutaEmessaProps) {
  // L'esito può cambiare qui: dopo una notifica non consegnata l'admin
  // riprova o la manda per email senza uscire dal passo finale (spec 019).
  const [invio, setInvio] = useState<EsitoInvio | null>(emessa.invio);
  // La prima notifica non è stata consegnata: da lì in poi Riprova e l'email
  // le gestisce AzioniNotificaNonConsegnata, anche dopo una Riprova riuscita,
  // finché la ricevuta non parte per email (spec 020, R12).
  const [nonConsegnata] = useState(notificaNonConsegnata(emessa.invio));
  const partitaPerEmail = invio?.esito === 'inviato' && invio.canale === 'email';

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
      {invio && (
        partitaPerEmail ? (
          <p style={{ ...styles.riga, color: theme.success }}>
            Inviata per email a <strong>{invio.destinatario}</strong>.
          </p>
        ) : nonConsegnata ? (
          <>
            {notificaNonConsegnata(invio) && <p style={{ ...styles.riga, color: theme.danger }}>{invio.errore}</p>}
            <AzioniNotificaNonConsegnata
              api={api}
              documento={{ id: emessa.id, canale_invio: 'push' }}
              emailProposta={emailProposta}
              emailConfigurata={emailConfigurata}
              onInviata={setInvio}
            />
            <div style={{ height: 12 }} />
          </>
        ) : invio.esito === 'inviato' ? (
          <>
            <p style={{ ...styles.riga, color: theme.success }}>Inviata al socio come notifica nell'app.</p>
            {/* Partita non vuol dire vista: l'email resta a portata (spec 020, R13). */}
            <div style={{ marginBottom: 12 }}>
              {/* Solo l'email partita cambia il messaggio: un errore lo mostra
                  il campo stesso, che resta aperto per riprovare. */}
              <InvioPerEmail
                api={api}
                documento={{ id: emessa.id, canale_invio: 'push' }}
                emailProposta={emailProposta}
                emailConfigurata={emailConfigurata}
                onInviata={i => { if (i.esito === 'inviato') setInvio(i); }}
              />
            </div>
          </>
        ) : (
          <p style={{ ...styles.riga, color: theme.danger }}>
            Invio per email a <strong>{invio.destinatario}</strong> non riuscito: {invio.errore}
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
