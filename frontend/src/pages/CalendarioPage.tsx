/**
 * Calendario degli incontri (spec 023).
 *
 *   istruttore  programma i propri slot: selezione di un orario libero,
 *               trascinamento, Nuovo slot; li cambia fino al giorno prima
 *               e li elimina fino al giorno stesso
 *   socio       vede gli slot a cui partecipa, senza gli altri partecipanti
 *   admin       vede tutti gli slot, con filtro e legenda degli istruttori;
 *               se è anche istruttore, i suoi si comportano come sopra
 *
 * Chi vede che cosa e chi può cambiare che cosa lo decide il backend: qui si
 * leggono `proprio`, `modificabile` ed `eliminabile` di ogni slot.
 *
 * Su computer le viste Giorno, Settimana e Mese; sul telefono il Giorno con
 * sopra la striscia dei giorni, che si apre sul mese (R30, R30-ter).
 */

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import {
  ApiError, createApiClient, nomeIstruttore,
  type Attivita, type Istruttore, type SlotCalendario, type SlotInput, type SocioInConflitto,
} from '../api/client';
import CalendarioVista, { type NuovoSlot, type Spostamento, type Vista } from '../components/calendario/CalendarioVista';
import StrisciaGiorni from '../components/calendario/StrisciaGiorni';
import FinestraSlot, { type SocioScelta } from '../components/calendario/FinestraSlot';
import BottoneIcona from '../components/BottoneIcona';
import Avviso from '../components/Avviso';
import Conferma from '../components/Conferma';
import { useConferma } from '../hooks/useConferma';
import { useIsMobile } from '../hooks/useIsMobile';
import { messaggioErrore } from '../utils/errori';
import {
  dataDa, giornoEsteso, isoDi, lunediDi, meseEsteso, orario, piuGiorni, piuMesi, settimaneDelMese,
} from '../utils/calendario';
import { ui } from '../styles/ui';
import { theme } from '../theme';

const VISTE: Array<[Vista, string]> = [['giorno', 'Giorno'], ['settimana', 'Settimana'], ['mese', 'Mese']];

/** La finestra aperta: uno slot esistente, o uno nuovo con i suoi valori iniziali. */
interface Aperta {
  slot: SlotCalendario | null;
  proposta: SlotInput;
}

const maiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "14 – 20 dicembre 2026", o a cavallo di due mesi "28 dicembre – 3 gennaio 2027". */
function titoloSettimana(data: string): string {
  const lun = dataDa(lunediDi(data));
  const dom = dataDa(piuGiorni(lunediDi(data), 6));
  const mese = (d: Date) => d.toLocaleDateString('it-IT', { month: 'long' });
  const anno = dom.getFullYear();
  if (lun.getMonth() === dom.getMonth()) return `${lun.getDate()} – ${dom.getDate()} ${mese(dom)} ${anno}`;
  return `${lun.getDate()} ${mese(lun)} – ${dom.getDate()} ${mese(dom)} ${anno}`;
}

/** La prossima mezz'ora da adesso, per Nuovo slot (un'ora proposta). */
function prossimaMezzora(oggi: string): NuovoSlot {
  const d = new Date();
  const minuti = d.getHours() * 60 + d.getMinutes();
  const inizio = Math.ceil((minuti + 1) / 30) * 30;
  // Troppo tardi per oggi: domattina alle 9.
  if (inizio + 60 > 23 * 60 + 45) return { data: piuGiorni(oggi, 1), tutto_il_giorno: false, ora_inizio: '09:00', ora_fine: '10:00' };
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { data: oggi, tutto_il_giorno: false, ora_inizio: hhmm(inizio), ora_fine: hhmm(inizio + 60) };
}

export default function CalendarioPage() {
  const { token, user } = useAuth();
  const api = useMemo(() => createApiClient(token), [token]);
  const mobile = useIsMobile();
  const [parametri] = useSearchParams();
  const oggi = isoDi(new Date());
  const istruttore = !!user?.isIstruttore;
  const admin = !!user?.isAdmin;

  const dataDaUrl = parametri.get('data');
  const [data, setData] = useState(dataDaUrl && /^\d{4}-\d{2}-\d{2}$/.test(dataDaUrl) ? dataDaUrl : oggi);
  const [vista, setVista] = useState<Vista>('settimana');
  const [strisciaAperta, setStrisciaAperta] = useState(false);
  const [intervallo, setIntervallo] = useState<[string, string] | null>(null);
  const [filtro, setFiltro] = useState('');

  const [slot, setSlot] = useState<SlotCalendario[]>([]);
  const [caricato, setCaricato] = useState(false);
  const [istruttori, setIstruttori] = useState<Istruttore[]>([]);
  const [attivita, setAttivita] = useState<Attivita[]>([]);
  const [soci, setSoci] = useState<SocioScelta[]>([]);

  const [aperta, setAperta] = useState<Aperta | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const [erroreFinestra, setErroreFinestra] = useState('');
  const [conflitto, setConflitto] = useState<SocioInConflitto[]>([]);
  const [errore, setErrore] = useState('');
  const [successo, setSuccesso] = useState('');
  const conferma = useConferma();

  // Un tocco su una notifica con la pagina già aperta cambia solo ?data=.
  useEffect(() => {
    if (dataDaUrl && /^\d{4}-\d{2}-\d{2}$/.test(dataDaUrl)) setData(dataDaUrl);
  }, [dataDaUrl]);

  const vistaEffettiva: Vista = mobile ? 'giorno' : vista;

  // Sul telefono l'intervallo da leggere è quello della striscia (la
  // settimana o il mese aperto), che contiene sempre il giorno mostrato.
  const intervalloTelefono = useMemo<[string, string]>(() => {
    if (!strisciaAperta) return [lunediDi(data), piuGiorni(lunediDi(data), 6)];
    const settimane = settimaneDelMese(data);
    return [settimane[0][0], settimane[settimane.length - 1][6]];
  }, [data, strisciaAperta]);
  const [da, a] = mobile ? intervalloTelefono : intervallo ?? [data, data];

  const carica = useCallback(async () => {
    try {
      setSlot(await api.getCalendario(da, a, admin && filtro ? filtro : undefined));
      setCaricato(true);
    } catch (e) {
      setErrore(messaggioErrore(e));
    }
  }, [api, da, a, admin, filtro]);
  useEffect(() => { if (mobile || intervallo) void carica(); }, [carica, mobile, intervallo]);

  // Una volta: gli istruttori (legenda e filtro dell'admin; le abilitazioni di
  // un admin istruttore), le attività e i soci per la finestra.
  useEffect(() => {
    void (async () => {
      try {
        const [elenco, listino] = await Promise.all([api.getIstruttori(), istruttore ? api.getAttivita() : Promise.resolve([])]);
        setIstruttori(elenco);
        if (istruttore) {
          // GET /api/attivita dà a un istruttore le sue abilitate; a un admin
          // tutte le attive, da restringere alle sue abilitazioni.
          const mie = elenco.find(i => i.id === user?.sub)?.attivita_ids;
          setAttivita(admin && mie ? listino.filter(x => mie.includes(x.id)) : listino);
          setSoci(await api.getSoci());
        }
      } catch (e) {
        setErrore(messaggioErrore(e));
      }
    })();
  }, [api, istruttore, admin, user?.sub]);

  // ------------------------------------------------------------
  // Navigazione
  // ------------------------------------------------------------
  const sposta = (verso: 1 | -1) => {
    if (vistaEffettiva === 'giorno') setData(piuGiorni(data, verso));
    else if (vistaEffettiva === 'settimana') setData(piuGiorni(data, 7 * verso));
    else setData(piuMesi(data, verso));
  };
  const titolo = vistaEffettiva === 'giorno' ? maiuscola(giornoEsteso(data))
    : vistaEffettiva === 'settimana' ? titoloSettimana(data)
    : meseEsteso(data);

  // ------------------------------------------------------------
  // Finestra
  // ------------------------------------------------------------
  const apriNuovo = (p: NuovoSlot) => {
    setErroreFinestra('');
    setConflitto([]);
    setAperta({ slot: null, proposta: { ...p, attivita_id: attivita.length === 1 ? attivita[0].id : '', soci: [] } });
  };
  const apriSlot = (s: SlotCalendario) => {
    setErroreFinestra('');
    setConflitto([]);
    setAperta({
      slot: s,
      proposta: {
        data: s.data, tutto_il_giorno: s.tutto_il_giorno, ora_inizio: s.ora_inizio, ora_fine: s.ora_fine,
        attivita_id: s.attivita.id, soci: (s.soci ?? []).map(p => p.id),
      },
    });
  };

  const salva = async (dati: SlotInput) => {
    if (!aperta) return;
    setInCorso(true);
    setErroreFinestra('');
    setConflitto([]);
    try {
      if (aperta.slot) await api.modificaSlot(aperta.slot.id, dati);
      else await api.creaSlot(dati);
      setSuccesso(aperta.slot ? 'Slot salvato' : 'Slot creato');
      setAperta(null);
      if (dati.data < da || dati.data > a) setData(dati.data);
      await carica();
    } catch (e) {
      // R34: i soci già impegnati restano nella finestra, sotto il campo Soci.
      const d = e instanceof ApiError ? e.dettagli as { conflitto?: string; soci?: SocioInConflitto[] } | undefined : undefined;
      if (d?.conflitto === 'soci' && d.soci) setConflitto(d.soci);
      setErroreFinestra(messaggioErrore(e));
    } finally {
      setInCorso(false);
    }
  };

  const elimina = () => {
    const s = aperta?.slot;
    if (!s) return;
    conferma.chiedi({
      titolo: 'Elimina slot',
      testo: [
        `Elimini lo slot di ${giornoEsteso(s.data)}, ${orario(s).toLowerCase()}, ${s.attivita.nome}?`,
        'I soci ricevono la notifica che l\'incontro è annullato.',
      ],
      etichetta: 'Elimina slot',
      esegui: async () => {
        try {
          await api.eliminaSlot(s.id);
          setAperta(null);
          setSuccesso('Slot eliminato');
          await carica();
        } catch (e) {
          setErroreFinestra(messaggioErrore(e));
        }
      },
    });
  };

  /** R32: spostato trascinando; un rifiuto lo rimette dov'era, col motivo. */
  const spostaSlot = async (s: SlotCalendario, nuovo: Spostamento, annulla: () => void) => {
    setErrore('');
    try {
      await api.modificaSlot(s.id, nuovo.ora_inizio ? nuovo : { data: nuovo.data });
      setSuccesso('Slot spostato');
      await carica();
    } catch (e) {
      annulla();
      setErrore(messaggioErrore(e));
    }
  };

  // ------------------------------------------------------------
  // Vista
  // ------------------------------------------------------------
  const punti = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of slot) m.set(s.data, [...(m.get(s.data) ?? []), s.istruttore.colore]);
    return m;
  }, [slot]);

  // Vuoto: il testo cambia col ruolo (spec 023, Testi) e con la vista.
  const periodo = vistaEffettiva === 'giorno' ? 'in questo giorno' : vistaEffettiva === 'settimana' ? 'in questa settimana' : 'in questo mese';
  const visibili = mobile ? slot.filter(s => s.data === data) : slot;
  const vuoto = !caricato || visibili.length > 0 ? null
    : istruttore ? `Nessuno slot ${periodo}. Seleziona un orario libero o usa Nuovo slot.`
    : admin ? `Nessuno slot ${periodo}.`
    : `Nessun incontro in programma ${periodo}.`;

  const istruttoriConColore = istruttori.filter(i => i.colore);

  return (
    <div style={{ ...stili.pagina, ...(mobile ? stili.paginaTelefono : {}) }}>
      <div style={stili.testa}>
        <h1 style={stili.titolo}>Calendario</h1>
        {istruttore && (
          <button type='button' style={stili.nuovo} onClick={() => apriNuovo(prossimaMezzora(oggi))}>
            <Plus size={16} aria-hidden='true' style={stili.iconaTesto} />Nuovo slot
          </button>
        )}
      </div>

      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      {successo && <Avviso tipo='successo' messaggio={successo} onChiudi={() => setSuccesso('')} />}

      {mobile ? (
        <StrisciaGiorni
          giorno={data}
          oggi={oggi}
          punti={punti}
          aperta={strisciaAperta}
          onScegli={setData}
          onApri={setStrisciaAperta}
        />
      ) : (
        <div style={stili.comandi} role='toolbar' aria-label='Comandi del calendario'>
          <div style={stili.gruppo}>
            <BottoneIcona icona={ChevronLeft} etichetta='Precedente' onClick={() => sposta(-1)} />
            <button type='button' style={ui.btnSmall} onClick={() => setData(oggi)}>Oggi</button>
            <BottoneIcona icona={ChevronRight} etichetta='Successivo' onClick={() => sposta(1)} />
            <h2 style={stili.periodo} aria-live='polite'>{titolo}</h2>
          </div>
          <div style={stili.gruppo}>
            {admin && istruttoriConColore.length > 0 && (
              <select
                style={ui.select}
                value={filtro}
                onChange={e => setFiltro(e.target.value)}
                aria-label='Istruttore'
              >
                <option value=''>Tutti gli istruttori</option>
                {istruttoriConColore.map(i => <option key={i.id} value={i.id}>{nomeIstruttore(i)}</option>)}
              </select>
            )}
            <div style={stili.viste} role='group' aria-label='Vista'>
              {VISTE.map(([v, etichetta]) => (
                <button
                  key={v}
                  type='button'
                  aria-pressed={vista === v}
                  onClick={() => setVista(v)}
                  style={{ ...stili.vista, ...(vista === v ? stili.vistaScelta : {}) }}
                >
                  {etichetta}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {admin && istruttoriConColore.length > 1 && !filtro && (
        <ul style={stili.legenda} aria-label='Colori degli istruttori'>
          {istruttoriConColore.map(i => (
            <li key={i.id} style={stili.voceLegenda}>
              <span style={{ ...stili.pallino, background: i.colore }} aria-hidden='true' />
              {nomeIstruttore(i)}
            </li>
          ))}
        </ul>
      )}

      {vuoto && <p style={stili.vuoto} role='status'>{vuoto}</p>}

      <CalendarioVista
        vista={vistaEffettiva}
        data={data}
        oggi={oggi}
        slot={slot}
        puoCreare={istruttore}
        altezza={mobile ? 620 : 720}
        onIntervallo={(inizio, fine) => {
          if (!intervallo || intervallo[0] !== inizio || intervallo[1] !== fine) setIntervallo([inizio, fine]);
        }}
        onCambiaVista={(v, d) => { if (!mobile) setVista(v); setData(d); }}
        onNuovo={apriNuovo}
        onApri={apriSlot}
        onSposta={(s, nuovo, annulla) => void spostaSlot(s, nuovo, annulla)}
      />

      {aperta && (
        <FinestraSlot
          slot={aperta.slot}
          proposta={aperta.proposta}
          oggi={oggi}
          attivita={attivita}
          soci={soci}
          inCorso={inCorso}
          errore={erroreFinestra}
          conflitto={conflitto}
          onChiudiErrore={() => setErroreFinestra('')}
          onSalva={d => void salva(d)}
          onElimina={elimina}
          onChiudi={() => { if (!inCorso) setAperta(null); }}
        />
      )}
      <Conferma stato={conferma} />
    </div>
  );
}

const stili: Record<string, CSSProperties> = {
  pagina: { ...ui.page },
  paginaTelefono: { padding: '16px 12px' },
  testa: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 },
  titolo: { margin: 0, fontSize: 22, fontWeight: 700 },
  nuovo: { ...ui.btn, display: 'inline-flex', alignItems: 'center' },
  iconaTesto: { marginRight: 6 },
  comandi: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 },
  gruppo: { display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  periodo: { margin: '0 0 0 8px', fontSize: 17, fontWeight: 700, fontVariantNumeric: 'tabular-nums' },
  viste: { display: 'inline-flex', background: '#e5e7eb', borderRadius: 8, padding: 3, marginLeft: 8 },
  vista: { border: 'none', background: 'transparent', borderRadius: 6, padding: '6px 14px', minHeight: 34, cursor: 'pointer', fontWeight: 600, color: '#374151' },
  vistaScelta: { background: '#fff', color: theme.primary, boxShadow: '0 1px 3px rgba(0,0,0,0.12)' },
  legenda: { listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '6px 16px', margin: '0 0 12px', padding: 0, fontSize: 14, color: '#374151' },
  voceLegenda: { display: 'inline-flex', alignItems: 'center', gap: 6 },
  pallino: { width: 10, height: 10, borderRadius: '50%' },
  vuoto: { margin: '0 0 12px', color: '#6b7280', fontSize: 14 },
};
