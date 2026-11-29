/**
 * Card "Anni" di Impostazioni (spec 015): l'elenco degli anni con il loro
 * stato e la procedura di chiusura.
 *
 * La procedura è in tre passi: verifica, poi, se resta qualcosa da fare,
 * l'elenco di ciò che manca (e ci si ferma lì); se non resta niente, la
 * conferma, e solo alla conferma la chiusura. Il backend rifà la verifica
 * alla chiusura: se fra i due passi qualcuno ha registrato un incontro,
 * risponde 409 e qui si torna a mostrare l'elenco aggiornato.
 *
 * Nessuna riapertura: un anno chiuso resta chiuso (decisione di Luca).
 */

import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import {
  createApiClient, nomeIstruttore, ApiError,
  type Istruttore, type VerificaChiusura, type IncontroDaRendicontare, type VoceDocumento,
} from '../api/client';
import CardCollassabile from './CardCollassabile';
import TableScroll from './TableScroll';
import Modal from './Modal';
import Avviso from './Avviso';
import BottoneIcona from './BottoneIcona';
import { Lock, X } from 'lucide-react';
import { useAnni, annoCorrente } from '../hooks/useAnni';
import { dataItaliana, euro } from '../utils/formato';
import { messaggioErrore } from '../utils/errori';
import { ui } from '../styles/ui';

interface Procedura {
  anno: number;
  verifica: VerificaChiusura | null;
  /** Errore della verifica o della chiusura, mostrato nella modale. */
  errore: string;
  inCorso: boolean;
}

/** Raggruppa le righe per chiave, mantenendo l'ordine di prima comparsa. */
function perGruppo<T>(righe: T[], chiave: (r: T) => string): [string, T[]][] {
  const gruppi = new Map<string, T[]>();
  for (const r of righe) {
    const k = chiave(r);
    gruppi.set(k, [...(gruppi.get(k) ?? []), r]);
  }
  return [...gruppi.entries()];
}

export default function CardAnni() {
  const { token } = useAuth();
  const api = createApiClient(token);
  const { anni, ricarica } = useAnni();
  const corrente = annoCorrente();

  const [istruttori, setIstruttori] = useState<Istruttore[]>([]);
  const [procedura, setProcedura]   = useState<Procedura | null>(null);
  const [esito, setEsito]           = useState('');

  const ultimoChiuso = anni.find(a => a.chiuso)?.anno;

  const verifica = async (anno: number, errore = '') => {
    setProcedura({ anno, verifica: null, errore, inCorso: true });
    try {
      const [v, ist] = await Promise.all([
        api.verificaChiusuraAnno(anno),
        istruttori.length > 0 ? Promise.resolve(istruttori) : api.getIstruttori(),
      ]);
      setIstruttori(ist);
      setProcedura({ anno, verifica: v, errore, inCorso: false });
    } catch (e) {
      setProcedura({ anno, verifica: null, errore: messaggioErrore(e), inCorso: false });
    }
  };

  const chiudi = async () => {
    if (!procedura) return;
    const { anno } = procedura;
    setProcedura({ ...procedura, inCorso: true, errore: '' });
    try {
      await api.chiudiAnno(anno);
      setProcedura(null);
      setEsito(`Il ${anno} è chiuso: i suoi dati restano consultabili ma non si modificano più.`);
      ricarica();
    } catch (e) {
      // 409 dopo la conferma: nel frattempo è comparso qualcosa da fare, o un
      // altro admin l'ha già chiuso. La verifica rifatta mostra quale dei due.
      if (e instanceof ApiError && e.status === 409) {
        await verifica(anno, messaggioErrore(e));
        ricarica();
      } else {
        setProcedura({ ...procedura, inCorso: false, errore: messaggioErrore(e) });
      }
    }
  };

  const nomeDi = (id: string) => {
    const i = istruttori.find(x => x.id === id);
    return i ? nomeIstruttore(i) : 'Istruttore';
  };

  const v = procedura?.verifica;
  const incontri = v?.incontri_da_rendicontare;
  const voci = v?.voci_da_registrare;

  return (
    <CardCollassabile
      titolo='Anni'
      riepilogo={ultimoChiuso ? `Ultimo chiuso: ${ultimoChiuso}` : 'Nessun anno chiuso'}
    >
      <p style={styles.hint}>
        Un anno passato si chiude quando è tutto in ordine: niente incontri da rendicontare
        {' '}e niente ricevute da registrare. Dopo la chiusura i suoi incontri, movimenti,
        {' '}tesseramenti e ricevute restano consultabili ma non si modificano più.
        {' '}<strong>La chiusura è definitiva: un anno chiuso non si riapre.</strong>
      </p>
      {esito && <Avviso tipo='successo' messaggio={esito} onChiudi={() => setEsito('')} />}

      <TableScroll>
        <table style={styles.table}>
          <thead>
            <tr>
              {['Anno', 'Stato', ''].map((h, i) => <th key={i} style={styles.th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {anni.map(a => (
              <tr key={a.anno} style={styles.tr}>
                <td style={styles.td}>{a.anno}</td>
                <td style={styles.td}>
                  {a.chiuso
                    ? `Chiuso il ${dataItaliana(a.chiuso_il)}`
                    : a.anno === corrente ? 'In corso' : 'Aperto'}
                </td>
                <td style={styles.td}>
                  {!a.chiuso && a.anno < corrente && (
                    <BottoneIcona icona={Lock} etichetta={`Chiudi l'anno ${a.anno}`} onClick={() => verifica(a.anno)} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>

      {procedura && (
        <Modal
          title={`Chiusura del ${procedura.anno}`}
          width={560}
          onClose={() => { if (!procedura.inCorso) setProcedura(null); }}
          // Senza niente da confermare la modale si legge e basta: si chiude
          // con la X in alto. Con la chiusura possibile, la X di Annulla sta
          // accanto al bottone che chiude l'anno, che resta a testo perché
          // l'operazione è definitiva.
          conChiudi={!v?.chiudibile}
          footer={
            v?.chiudibile ? (
              <>
                <BottoneIcona icona={X} etichetta='Annulla' onClick={() => setProcedura(null)} disabled={procedura.inCorso} />
                <button style={styles.btn} onClick={chiudi} disabled={procedura.inCorso}>
                  {procedura.inCorso ? 'Chiusura...' : `Chiudi il ${procedura.anno}`}
                </button>
              </>
            ) : undefined
          }
        >
          {procedura.errore && <p style={styles.errore} role='alert'>{procedura.errore}</p>}
          {procedura.inCorso && !v && <p style={styles.hint}>Verifica in corso...</p>}

          {v?.chiudibile && (
            <p style={styles.hint}>
              Nel {v.anno} non resta niente da rendicontare né da registrare. Confermando, i dati
              {' '}del {v.anno} non si potranno più modificare.{' '}
              <strong>Un anno chiuso non si riapre.</strong>
            </p>
          )}

          {v && !v.chiudibile && (
            <>
              <p style={styles.hint}>
                Il {v.anno} non si può ancora chiudere. Completa quanto elencato e riprova.
              </p>
              {incontri && incontri.totale > 0 && (
                <ElencoDaFare
                  titolo={`Incontri da rendicontare (${incontri.totale}), in Resoconti`}
                  mostrate={incontri.righe.length}
                  totale={incontri.totale}
                  gruppi={perGruppo(incontri.righe, r => nomeDi(r.istruttore_id))}
                  riga={(r: IncontroDaRendicontare) =>
                    `${dataItaliana(r.data_incontro)} · ${r.cognome} ${r.nome} · ${r.attivita} · ${euro(r.costo)}`}
                />
              )}
              {voci && voci.totale > 0 && (
                <ElencoDaFare
                  titolo={`Voci da registrare (${voci.totale}), in Ricevute`}
                  mostrate={voci.righe.length}
                  totale={voci.totale}
                  gruppi={perGruppo(voci.righe, r => `${r.cognome} ${r.nome}`)}
                  riga={(r: VoceDocumento) => `${dataItaliana(r.data)} · ${r.descrizione} · ${euro(r.importo)}`}
                />
              )}
            </>
          )}
        </Modal>
      )}
    </CardCollassabile>
  );
}

function ElencoDaFare<T extends { id: string }>({ titolo, gruppi, riga, mostrate, totale }: {
  titolo: string;
  gruppi: [string, T[]][];
  riga: (r: T) => string;
  mostrate: number;
  totale: number;
}) {
  return (
    <div style={styles.blocco}>
      <h4 style={styles.titoloBlocco}>{titolo}</h4>
      {gruppi.map(([nome, righe]) => (
        <div key={nome} style={styles.gruppo}>
          <strong>{nome}</strong>
          <ul style={styles.lista}>
            {righe.map(r => <li key={r.id}>{riga(r)}</li>)}
          </ul>
        </div>
      ))}
      {mostrate < totale && <p style={styles.hint}>Mostrate le prime {mostrate} di {totale}.</p>}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  ...ui,
  hint: { color: '#666', fontSize: 13, margin: '0 0 16px', lineHeight: 1.5 },
  errore: { color: '#b91c1c', fontSize: 13, margin: '0 0 12px' },
  blocco: { marginBottom: 16 },
  titoloBlocco: { margin: '0 0 8px', fontSize: 14 },
  gruppo: { fontSize: 13, marginBottom: 8 },
  lista: { margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.6 },
};
