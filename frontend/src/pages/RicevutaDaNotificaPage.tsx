import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { createApiClient } from '../api/client';
import Avviso from '../components/Avviso';
import { messaggioErrore } from '../utils/errori';
import { scaricaBlob } from '../utils/ricevuta';
import { ui } from '../styles/ui';

/**
 * Dove porta il tocco sulla notifica di una ricevuta (spec 019, R28):
 * `/ricevuta/:id`, per ogni ruolo. Senza sessione si passa prima dall'accesso,
 * che poi riporta qui (App.tsx).
 *
 * Il PDF si scarica subito, ma si apre con un tocco su "Apri la ricevuta":
 * nell'app installata su iPhone il PDF passa dal foglio di condivisione
 * (utils/ricevuta.ts), che Safari apre solo dentro un gesto dell'utente, e
 * l'apertura dalla notifica non lo è.
 */
export default function RicevutaDaNotificaPage() {
  const { id = '' } = useParams();
  const { token } = useAuth();
  const [pdf, setPdf] = useState<{ blob: Blob; nomeFile: string } | null>(null);
  const [errore, setErrore] = useState('');

  useEffect(() => {
    createApiClient(token).getDocumentoPdfConNome(id)
      .then(setPdf)
      .catch(e => setErrore(messaggioErrore(e, 'Ricevuta non disponibile')));
  }, [id, token]);

  return (
    <div style={styles.pagina}>
      <h2 style={styles.titolo}>La tua ricevuta</h2>
      {errore ? (
        <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />
      ) : !pdf ? (
        <p style={styles.testo}>Caricamento…</p>
      ) : (
        <>
          <p style={styles.testo}>La ricevuta è pronta.</p>
          <button type='button' style={ui.btn} onClick={() => scaricaBlob(pdf.blob, pdf.nomeFile)}>
            Apri la ricevuta
          </button>
        </>
      )}
      <p style={styles.testo}>
        <Link to='/'>Torna alla home</Link>
      </p>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  pagina: { maxWidth: 480, margin: '0 auto', padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: 16 },
  titolo: { margin: 0, fontSize: 22, fontWeight: 700 },
  testo: { margin: 0, fontSize: 14, color: '#374151', lineHeight: 1.5 },
};
