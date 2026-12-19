/**
 * La finestra di uno slot (spec 023, R33–R34, R38): un <form> nel Modal per
 * crearlo o cambiarlo, o il dettaglio in sola lettura.
 *
 *   nuovo / modificabile   form: Data, Tutto il giorno, Inizio, Fine,
 *                          Attività, Soci; Salva (Invio) e Elimina slot
 *   oggi, proprio          dettaglio con "puoi solo eliminarlo" e Elimina slot
 *   passato o non proprio  dettaglio in sola lettura
 *
 * Un 409 per soci già impegnati (R10) arriva dalla pagina come `conflitto`:
 * la finestra lo mostra sotto il campo Soci, toglie quei soci dalla scelta e
 * resta aperta per salvare di nuovo.
 */

import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import Modal from '../Modal';
import Campo from '../Campo';
import SocioSelect from '../SocioSelect';
import BottoneIcona from '../BottoneIcona';
import Avviso from '../Avviso';
import { useControlloForm, inviatoDaBottoneDiInvio } from '../../hooks/useControlloForm';
import type { Attivita, SlotCalendario, SlotInput, SocioInConflitto } from '../../api/client';
import { giornoEsteso, nomeCompletoIstruttore, oraBreve, orario } from '../../utils/calendario';
import { ui } from '../../styles/ui';
import { theme } from '../../theme';

export interface SocioScelta {
  id: string;
  nome: string;
  cognome: string;
}

interface Props {
  /** Lo slot aperto; null per uno nuovo. */
  slot: SlotCalendario | null;
  /** I valori iniziali di uno slot nuovo (dalla selezione o da Nuovo slot). */
  proposta: SlotInput;
  oggi: string;
  attivita: Attivita[];
  soci: SocioScelta[];
  inCorso: boolean;
  errore: string;
  conflitto: SocioInConflitto[];
  onChiudiErrore: () => void;
  onSalva: (dati: SlotInput) => void;
  onElimina: () => void;
  onChiudi: () => void;
}

/** "Mario Rossi ha già un incontro dalle 9:30 alle 10:30" (R34). */
function frase(c: SocioInConflitto): string {
  const quando = c.tutto_il_giorno ? 'tutto il giorno' : `dalle ${oraBreve(c.ora_inizio)} alle ${oraBreve(c.ora_fine)}`;
  return `${c.nome} ${c.cognome} ha già un incontro ${quando}`;
}

const minuti = (ora: string) => { const [h, m] = ora.split(':').map(Number); return h * 60 + m; };

export default function FinestraSlot({
  slot, proposta, oggi, attivita, soci, inCorso, errore, conflitto, onChiudiErrore, onSalva, onElimina, onChiudi,
}: Props) {
  const modulo = slot === null || slot.modificabile;
  const [dati, setDati] = useState<SlotInput>(proposta);
  const [scelta, setScelta] = useState('');

  // R34: i soci in conflitto escono dalla scelta, la finestra resta aperta.
  useEffect(() => {
    if (conflitto.length === 0) return;
    const fuori = new Set(conflitto.map(c => c.id));
    setDati(d => ({ ...d, soci: d.soci.filter(id => !fuori.has(id)) }));
  }, [conflitto]);

  const controllo = useControlloForm<'data' | 'ora_inizio' | 'ora_fine' | 'attivita' | 'soci'>({
    data: !dati.data ? 'Scegli il giorno'
      : slot === null && dati.data < oggi ? 'Il giorno è passato'
      : slot !== null && dati.data <= oggi ? 'Uno slot si sposta solo a un giorno da domani in poi'
      : null,
    ora_inizio: !dati.tutto_il_giorno && !dati.ora_inizio ? "Scegli l'ora di inizio"
      : !dati.tutto_il_giorno && dati.ora_inizio && minuti(dati.ora_inizio) % 15 !== 0 ? 'Usa i quarti d\'ora (:00, :15, :30, :45)'
      : null,
    ora_fine: !dati.tutto_il_giorno && !dati.ora_fine ? "Scegli l'ora di fine"
      : !dati.tutto_il_giorno && dati.ora_fine && minuti(dati.ora_fine) % 15 !== 0 ? 'Usa i quarti d\'ora (:00, :15, :30, :45)'
      : !dati.tutto_il_giorno && dati.ora_inizio && dati.ora_fine && minuti(dati.ora_fine) <= minuti(dati.ora_inizio) ? "La fine deve venire dopo l'inizio"
      : null,
    attivita: !dati.attivita_id ? "Scegli l'attività" : null,
    soci: dati.soci.length === 0 ? 'Aggiungi almeno un socio' : null,
  });

  const invia = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviatoDaBottoneDiInvio(e) || inCorso) return;
    if (!controllo.valido()) return;
    onSalva({
      ...dati,
      ora_inizio: dati.tutto_il_giorno ? null : dati.ora_inizio,
      ora_fine: dati.tutto_il_giorno ? null : dati.ora_fine,
    });
  };

  const scelti = dati.soci.map(id => soci.find(s => s.id === id)).filter((s): s is SocioScelta => !!s);
  const liberi = soci.filter(s => !dati.soci.includes(s.id));
  const elimina = slot?.eliminabile
    ? <button type='button' style={{ ...ui.btnSecondary, ...stili.elimina }} onClick={onElimina} disabled={inCorso}>
        <Trash2 size={16} aria-hidden='true' style={stili.iconaTesto} />Elimina slot
      </button>
    : null;

  // ------------------------------------------------------------
  // Dettaglio in sola lettura
  // ------------------------------------------------------------
  if (!modulo && slot) {
    return (
      <Modal title={slot.attivita.nome} width={420} onClose={onChiudi} conChiudi footer={elimina}>
        {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={onChiudiErrore} />}
        <dl style={stili.dettaglio}>
          <dt style={stili.dt}>Quando</dt>
          <dd style={stili.dd}>{giornoEsteso(slot.data)}, {orario(slot).toLowerCase()}</dd>
          {!slot.proprio && (<>
            <dt style={stili.dt}>Istruttore</dt>
            <dd style={stili.dd}>
              <span style={{ ...stili.colore, background: slot.istruttore.colore }} aria-hidden='true' />
              {nomeCompletoIstruttore(slot)}
            </dd>
          </>)}
          {slot.soci && (<>
            <dt style={stili.dt}>Soci</dt>
            <dd style={stili.dd}>{slot.soci.map(s => `${s.cognome} ${s.nome}`).join(', ')}</dd>
          </>)}
        </dl>
        {slot.proprio && slot.data === oggi && (
          <p style={stili.nota}>Oggi lo slot non si modifica più: puoi solo eliminarlo.</p>
        )}
        {slot.data < oggi && <p style={stili.nota}>Lo slot è passato: resta in sola lettura.</p>}
      </Modal>
    );
  }

  // ------------------------------------------------------------
  // Form: nuovo o da modificare
  // ------------------------------------------------------------
  return (
    <Modal
      title={slot ? 'Modifica slot' : 'Nuovo slot'}
      width={460}
      onClose={onChiudi}
      onSubmit={invia}
      footer={
        <>
          {elimina && <span style={stili.sinistra}>{elimina}</span>}
          <BottoneIcona icona={X} etichetta='Annulla' onClick={onChiudi} disabled={inCorso} />
          <button type='submit' style={{ ...ui.btn, ...(inCorso ? ui.btnDisabilitato : {}) }} disabled={inCorso}>
            <Check size={16} aria-hidden='true' style={stili.iconaTesto} />{inCorso ? 'Salvo…' : 'Salva'}
          </button>
        </>
      }
    >
      {errore && conflitto.length === 0 && <Avviso tipo='errore' messaggio={errore} onChiudi={onChiudiErrore} />}

      <Campo controllo={controllo} nome='data' etichetta='Giorno' obbligatorio>
        {a => (
          <input
            {...a}
            type='date'
            style={ui.input}
            value={dati.data}
            min={slot ? undefined : oggi}
            onChange={e => setDati({ ...dati, data: e.target.value })}
          />
        )}
      </Campo>

      <label style={stili.spunta}>
        <input
          type='checkbox'
          checked={dati.tutto_il_giorno}
          onChange={e => setDati({ ...dati, tutto_il_giorno: e.target.checked })}
        />
        Tutto il giorno
      </label>

      {!dati.tutto_il_giorno && (
        <div style={stili.orari}>
          <Campo controllo={controllo} nome='ora_inizio' etichetta='Inizio' obbligatorio style={stili.campoOra}>
            {a => (
              // step 900: il selettore del browser propone i quarti d'ora (R7).
              <input {...a} type='time' step={900} style={ui.input} value={dati.ora_inizio ?? ''}
                onChange={e => setDati({ ...dati, ora_inizio: e.target.value })} />
            )}
          </Campo>
          <Campo controllo={controllo} nome='ora_fine' etichetta='Fine' obbligatorio style={stili.campoOra}>
            {a => (
              <input {...a} type='time' step={900} style={ui.input} value={dati.ora_fine ?? ''}
                onChange={e => setDati({ ...dati, ora_fine: e.target.value })} />
            )}
          </Campo>
        </div>
      )}

      <Campo controllo={controllo} nome='attivita' etichetta='Attività' obbligatorio>
        {a => (
          <select {...a} style={ui.selectPieno} value={dati.attivita_id}
            onChange={e => setDati({ ...dati, attivita_id: e.target.value })}>
            <option value=''>Scegli…</option>
            {attivita.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        )}
      </Campo>

      <Campo
        controllo={controllo}
        nome='soci'
        etichetta='Soci'
        obbligatorio
        sotto={
          <>
            {scelti.length > 0 && (
              <ul style={stili.etichette} aria-label='Soci scelti'>
                {scelti.map(s => (
                  <li key={s.id} style={stili.etichetta}>
                    {s.cognome} {s.nome}
                    <button
                      type='button'
                      style={stili.togli}
                      aria-label={`Togli ${s.cognome} ${s.nome}`}
                      onClick={() => setDati({ ...dati, soci: dati.soci.filter(id => id !== s.id) })}
                    >
                      <X size={14} aria-hidden='true' />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {conflitto.length > 0 && (
              <div role='alert' style={stili.conflitto}>
                {conflitto.map(c => <p key={c.id} style={stili.rigaConflitto}>{frase(c)}.</p>)}
                <p style={stili.rigaConflitto}>
                  {conflitto.length === 1 ? 'È stato tolto' : 'Sono stati tolti'} dalla scelta: salva di nuovo per creare lo slot con gli altri soci.
                </p>
              </div>
            )}
          </>
        }
      >
        {a => (
          <SocioSelect
            {...a}
            soci={liberi}
            value={scelta}
            onChange={id => {
              if (id) setDati({ ...dati, soci: [...dati.soci, id] });
              setScelta('');
            }}
            placeholder='Cerca un socio da aggiungere…'
          />
        )}
      </Campo>
    </Modal>
  );
}

const stili: Record<string, CSSProperties> = {
  orari: { display: 'flex', gap: 12 },
  campoOra: { ...ui.field, flex: 1 },
  spunta: { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 14px', fontSize: 14, cursor: 'pointer', minHeight: 32 },
  etichette: { listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 6, margin: '8px 0 0', padding: 0 },
  etichetta: {
    display: 'inline-flex', alignItems: 'center', gap: 2, padding: '2px 2px 2px 10px',
    background: '#eef2f7', borderRadius: 999, fontSize: 14,
  },
  togli: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32,
    border: 'none', background: 'transparent', borderRadius: '50%', cursor: 'pointer', color: '#4b5563',
  },
  conflitto: { margin: '8px 0 0', padding: '8px 12px', borderRadius: 8, background: '#fef2f2', color: theme.danger, fontSize: 14 },
  rigaConflitto: { margin: '2px 0' },
  sinistra: { marginRight: 'auto' },
  elimina: { color: theme.danger, display: 'inline-flex', alignItems: 'center' },
  iconaTesto: { marginRight: 6, verticalAlign: '-3px' },
  dettaglio: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', margin: 0, fontSize: 14 },
  dt: { color: '#6b7280' },
  dd: { margin: 0, display: 'flex', alignItems: 'center', gap: 6 },
  colore: { width: 10, height: 10, borderRadius: '50%', flex: '0 0 auto' },
  nota: { margin: '14px 0 0', fontSize: 14, color: '#4b5563' },
};
