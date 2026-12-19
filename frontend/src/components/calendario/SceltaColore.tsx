/**
 * La scelta del colore di un istruttore nel calendario (spec 023, R36-bis):
 * i 12 colori della tavolozza, con spenti quelli già presi da un altro
 * istruttore e il nome di chi li ha. Il colore è unico nel club, quindi uno
 * preso si libera solo cambiando colore a chi lo ha (o togliendogli il ruolo).
 *
 * Un tocco su un colore libero lo salva e chiude: non c'è nulla da compilare,
 * e un bottone Salva in più sarebbe solo un passo in più.
 */

import { useEffect, useState, type CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { nomeIstruttore, type ColoreTavolozza, type createApiClient, type Istruttore } from '../../api/client';
import Modal from '../Modal';
import Avviso from '../Avviso';
import { messaggioErrore } from '../../utils/errori';

type Api = ReturnType<typeof createApiClient>;

interface Props {
  api: Api;
  istruttore: Istruttore;
  /** Tutti gli istruttori, per dire di chi è un colore preso. */
  istruttori: Istruttore[];
  onChiudi: () => void;
  /** Dopo il salvataggio, con il nome del colore scelto. */
  onScelto: (nomeColore: string) => void;
}

export default function SceltaColore({ api, istruttore, istruttori, onChiudi, onScelto }: Props) {
  const [tavolozza, setTavolozza] = useState<ColoreTavolozza[] | null>(null);
  const [errore, setErrore] = useState('');
  const [salvataggio, setSalvataggio] = useState(false);

  useEffect(() => {
    api.getTavolozza().then(setTavolozza).catch(e => setErrore(messaggioErrore(e)));
    // Una volta all'apertura: la modale si rimonta per ogni istruttore.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nomeDi = (id: string) => {
    const i = istruttori.find(x => x.id === id);
    return i ? nomeIstruttore(i) : 'un altro istruttore';
  };

  const scegli = async (c: ColoreTavolozza) => {
    setSalvataggio(true);
    setErrore('');
    try {
      await api.impostaColore(istruttore.id, c.colore);
      onScelto(c.nome);
    } catch (e) {
      setErrore(messaggioErrore(e));
      setSalvataggio(false);
    }
  };

  return (
    <Modal title={`Colore di ${nomeIstruttore(istruttore)}`} width={460} onClose={onChiudi} conChiudi>
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      <p style={styles.testo}>
        Gli incontri di {nomeIstruttore(istruttore)} avranno questo colore nel calendario, per tutti.
        Un colore già preso va prima cambiato a chi lo ha.
      </p>
      {!tavolozza ? (
        !errore && <p style={styles.testo}>Caricamento…</p>
      ) : (
        <ul style={styles.griglia}>
          {tavolozza.map(c => {
            const suo = c.istruttore_id === istruttore.id;
            const preso = c.istruttore_id !== null && !suo;
            return (
              <li key={c.colore} style={styles.voce}>
                <button
                  type='button'
                  style={{ ...styles.colore, ...(suo ? styles.attuale : {}), ...(preso ? styles.preso : {}) }}
                  aria-pressed={suo}
                  disabled={preso || salvataggio}
                  onClick={() => { if (!suo) void scegli(c); else onChiudi(); }}
                >
                  <span aria-hidden='true' style={{ ...styles.campione, background: c.colore }}>
                    {suo && <Check size={16} color='#fff' strokeWidth={3} />}
                  </span>
                  <span style={styles.nome}>
                    {c.nome}
                    {preso && c.istruttore_id && <span style={styles.chi}>{nomeDi(c.istruttore_id)}</span>}
                    {suo && <span style={styles.chi}>attuale</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

const styles: Record<string, CSSProperties> = {
  testo: { margin: '0 0 14px', fontSize: 14, color: '#374151', lineHeight: 1.5 },
  griglia: {
    listStyle: 'none', margin: 0, padding: 0,
    display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 8,
  },
  voce: { margin: 0 },
  colore: {
    width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', gap: 10,
    padding: '6px 10px', border: '1px solid #d1d5db', borderRadius: 8, background: '#fff',
    cursor: 'pointer', textAlign: 'left', fontSize: 14, color: '#111827',
  },
  attuale: { borderColor: '#111827', boxShadow: 'inset 0 0 0 1px #111827' },
  preso: { cursor: 'not-allowed', background: '#f9fafb', color: '#6b7280' },
  campione: {
    flex: '0 0 auto', width: 26, height: 26, borderRadius: '50%',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  },
  nome: { display: 'flex', flexDirection: 'column', lineHeight: 1.25, minWidth: 0 },
  chi: { fontSize: 12, color: '#6b7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
};
