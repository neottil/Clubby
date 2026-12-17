/**
 * Il calendario vero e proprio (spec 023): FullCalendar 7 con le viste
 * Giorno, Settimana e Mese, legato al tema dell'app.
 *
 * Niente dati qui: la pagina passa gli slot e riceve le azioni (selezione di
 * un intervallo, clic su uno slot, spostamento). Così la vista si prova anche
 * con dati finti, e la pagina resta l'unico posto che parla col backend.
 *
 * La barra dei comandi è nostra (headerToolbar: false), con gli stili di
 * ui.ts; vista e giorno sono decisi dalla pagina e portati qui con l'API
 * del calendario.
 */

import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import FullCalendar, { type CalendarRef, type EventInput, type EventDisplayInfo, type DateSelectInfo, type EventDropInfo } from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import classicThemePlugin from '@fullcalendar/react/themes/classic';
import itLocale from '@fullcalendar/react/locales/it';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import '@fullcalendar/react/themes/classic/palette.css';
import './calendario.css';
import type { SlotCalendario } from '../../api/client';
import { cognomiSoci, descrizioneSlot, isoDi, lunediDi, oraBreve, oraDi, piuGiorni, tinta, titoloSlot } from '../../utils/calendario';
import { theme } from '../../theme';

export type Vista = 'giorno' | 'settimana' | 'mese';

const TIPO: Record<Vista, string> = { giorno: 'timeGridDay', settimana: 'timeGridWeek', mese: 'dayGridMonth' };
const DA_TIPO: Record<string, Vista> = { timeGridDay: 'giorno', timeGridWeek: 'settimana', dayGridMonth: 'mese' };

export interface NuovoSlot {
  data: string;
  tutto_il_giorno: boolean;
  ora_inizio: string | null;
  ora_fine: string | null;
}

export interface Spostamento {
  data: string;
  ora_inizio: string | null;
  ora_fine: string | null;
}

interface Props {
  vista: Vista;
  /** Il giorno attorno a cui la vista è centrata. */
  data: string;
  oggi: string;
  slot: SlotCalendario[];
  /** Istruttore: può selezionare un intervallo libero per creare uno slot. */
  puoCreare: boolean;
  altezza: number;
  onIntervallo: (da: string, a: string) => void;
  onCambiaVista: (vista: Vista, data: string) => void;
  onNuovo: (proposta: NuovoSlot) => void;
  onApri: (slot: SlotCalendario) => void;
  /** Uno slot trascinato o allungato; `annulla` lo rimette dov'era (409). */
  onSposta: (slot: SlotCalendario, nuovo: Spostamento, annulla: () => void) => void;
}

/** Durata minima proposta per un clic su un orario (R31): un'ora. */
const DURATA_PROPOSTA_MIN = 60;

export default function CalendarioVista({
  vista, data, oggi, slot, puoCreare, altezza, onIntervallo, onCambiaVista, onNuovo, onApri, onSposta,
}: Props) {
  const calendario = useRef<CalendarRef>(null);

  // Vista e giorno li decide la pagina: qui si porta il calendario dove serve.
  useEffect(() => {
    const api = calendario.current?.getApi();
    if (!api) return;
    if (api.view.type !== TIPO[vista]) api.changeView(TIPO[vista], data);
    else if (isoDi(api.getDate()) !== data) api.gotoDate(data);
  }, [vista, data]);

  // Giorno e settimana si aprono sul primo incontro visibile (mezz'ora prima),
  // non sempre sulle 8: sul telefono un incontro alle 16 starebbe fuori dallo
  // schermo. Una volta per giorno o settimana mostrati, non a ogni ricarica
  // degli slot: dopo un salvataggio la griglia non deve saltare.
  const scorsoPer = useRef('');
  useEffect(() => {
    const api = calendario.current?.getApi();
    if (!api || vista === 'mese') return;
    const da = vista === 'giorno' ? data : lunediDi(data);
    const a = vista === 'giorno' ? data : piuGiorni(da, 6);
    const chiave = `${vista}|${da}`;
    if (scorsoPer.current === chiave) return;
    const primi = slot
      .filter(s => !s.tutto_il_giorno && s.data >= da && s.data <= a && s.ora_inizio)
      .map(s => s.ora_inizio as string)
      .sort();
    if (primi.length === 0) return;
    scorsoPer.current = chiave;
    const [h, m] = primi[0].split(':').map(Number);
    const minuti = Math.max(0, h * 60 + m - 30);
    api.scrollToTime({ hours: Math.floor(minuti / 60), minutes: minuti % 60 });
  }, [vista, data, slot]);

  const perId = useMemo(() => new Map(slot.map(s => [s.id, s])), [slot]);
  const domani = piuGiorni(oggi, 1);

  const eventi: EventInput[] = useMemo(() => slot.map(s => ({
    id: s.id,
    title: titoloSlot(s),
    start: s.tutto_il_giorno ? s.data : `${s.data}T${s.ora_inizio}`,
    end: s.tutto_il_giorno ? piuGiorni(s.data, 1) : `${s.data}T${s.ora_fine}`,
    allDay: s.tutto_il_giorno,
    // Il blocco nell'orario ha una tinta chiara e il testo nel colore pieno;
    // la barra di tutto il giorno è piena col testo bianco (contrasto ≥ 4,5:1
    // per ogni colore della tavolozza).
    color: s.tutto_il_giorno ? s.istruttore.colore : tinta(s.istruttore.colore),
    contrastColor: s.tutto_il_giorno ? '#fff' : s.istruttore.colore,
    // Si sposta solo uno slot proprio, da domani in poi (R32): il giorno
    // stesso si elimina soltanto.
    editable: s.modificabile,
    durationEditable: s.modificabile && !s.tutto_il_giorno,
    class: s.data < oggi ? 'slot-passato' : undefined,
  })), [slot, oggi]);

  const contenuto = (info: EventDisplayInfo) => {
    const s = perId.get(info.event.id);
    if (!s) return null;
    const colore = s.istruttore.colore;
    if (info.view.type === 'dayGridMonth') {
      // Come il mese di Google Calendar: il pallino, la sola ora di inizio
      // in evidenza e il titolo; gli slot di tutto il giorno sono barre.
      return s.tutto_il_giorno
        ? <span className='slot-mese-barra'>{titoloSlot(s)}</span>
        : (
          <span className='slot-mese-riga'>
            <span className='slot-pallino' style={{ background: colore }} />
            <strong>{oraBreve(s.ora_inizio)}</strong>
            <span className='slot-mese-titolo'>{titoloSlot(s)}</span>
          </span>
        );
    }
    if (s.tutto_il_giorno) {
      return <span className='slot-barra'>{titoloSlot(s)}</span>;
    }
    const soci = cognomiSoci(s);
    if (info.isShort) {
      // Un quarto d'ora: una riga sola, ora di inizio e titolo.
      return (
        <div className='slot-blocco slot-corto' style={{ borderInlineStartColor: colore, color: colore }}>
          <span className='slot-orario'>{oraBreve(s.ora_inizio)}</span>
          <span className='slot-titolo'>{titoloSlot(s)}</span>
        </div>
      );
    }
    return (
      <div className='slot-blocco' style={{ borderInlineStartColor: colore, color: colore }}>
        <span className='slot-orario'>{oraBreve(s.ora_inizio)}–{oraBreve(s.ora_fine)}</span>
        <span className='slot-titolo'>{titoloSlot(s)}</span>
        {soci && <span className='slot-soci'>{soci}</span>}
      </div>
    );
  };

  /** R31: un clic propone un'ora, un trascinamento l'intervallo scelto. */
  const selezione = (info: DateSelectInfo) => {
    calendario.current?.getApi().unselect();
    if (info.allDay) {
      onNuovo({ data: isoDi(info.start), tutto_il_giorno: true, ora_inizio: null, ora_fine: null });
      return;
    }
    const minuti = (info.end.getTime() - info.start.getTime()) / 60_000;
    const fine = minuti < DURATA_PROPOSTA_MIN ? new Date(info.start.getTime() + DURATA_PROPOSTA_MIN * 60_000) : info.end;
    // Un'ora proposta che scavalca la mezzanotte si ferma a fine giornata.
    const oraFine = isoDi(fine) !== isoDi(info.start) ? '23:45' : oraDi(fine);
    onNuovo({ data: isoDi(info.start), tutto_il_giorno: false, ora_inizio: oraDi(info.start), ora_fine: oraFine });
  };

  const spostato = (info: EventDropInfo | { event: EventDropInfo['event']; revert: () => void }) => {
    const s = perId.get(info.event.id);
    const inizio = info.event.start;
    if (!s || !inizio) { info.revert(); return; }
    const fine = info.event.end;
    onSposta(s, {
      data: isoDi(inizio),
      ora_inizio: s.tutto_il_giorno ? null : oraDi(inizio),
      ora_fine: s.tutto_il_giorno ? null : fine ? oraDi(fine) : null,
    }, info.revert);
  };

  // Le variabili della palette di FullCalendar prese dal tema dell'app: così
  // il calendario cambia colore insieme al resto, club per club.
  const variabili = {
    '--fc-classic-primary': theme.primary,
    '--fc-classic-primary-foreground': theme.primaryText,
    '--fc-classic-today': tinta(theme.primary, 0.07),
    '--fc-classic-highlight': tinta(theme.primary, 0.18),
    '--fc-classic-now': theme.danger,
    '--fc-classic-border': '#e5e7eb',
  } as CSSProperties;

  return (
    <div className='calendario' style={variabili}>
      <FullCalendar
        ref={calendario}
        plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin, classicThemePlugin]}
        locale={itLocale}
        firstDay={1}
        headerToolbar={false}
        initialView={TIPO[vista]}
        initialDate={data}
        height={altezza}
        events={eventi}
        eventContent={contenuto}
        // Orari: tutta la giornata, aperta sulle 8; mezz'ore in griglia e
        // passi di 15 minuti per trascinare (R7).
        scrollTime='08:00:00'
        slotDuration='00:30:00'
        snapDuration='00:15:00'
        slotHeaderFormat={{ hour: 'numeric', minute: '2-digit' }}
        eventTimeFormat={{ hour: 'numeric', minute: '2-digit' }}
        // Su due righe: la colonna degli orari resta stretta anche sul telefono.
        allDayHeaderContent={() => <span className='calendario-tutto-il-giorno'>Tutto il<br />giorno</span>}
        // Blocchi da un'ora alti abbastanza per orario, titolo e soci; slot
        // sovrapposti di istruttori diversi affiancati, senza coprirsi (R36).
        slotMinHeight={32}
        slotEventOverlap={false}
        nowIndicator
        // Mese: al più tre righe, poi "+N" che apre il giorno (R30-bis).
        dayMaxEvents={3}
        moreLinkText={(n: number) => `+${n}`}
        moreLinkClick='timeGridDay'
        // Il pallino di FullCalendar prenderebbe la tinta chiara del blocco:
        // si nasconde, e il nostro (nel contenuto) ha il colore pieno.
        listItemEventBeforeClass='slot-nascosto'
        navLinks
        navLinkDayClick={(giorno: Date) => onCambiaVista('giorno', isoDi(giorno))}
        dateClick={info => { if (info.view.type === 'dayGridMonth') onCambiaVista('giorno', isoDi(info.date)); }}
        // Selezione e spostamento solo per l'istruttore, mai nel passato né nel mese.
        selectable={puoCreare}
        selectMirror
        selectAllow={info => isoDi(info.start) >= oggi}
        select={selezione}
        eventAllow={(dove, evento) =>
          !!evento && isoDi(dove.start) >= domani && dove.allDay === evento.allDay}
        eventDrop={spostato}
        eventResize={spostato}
        eventClick={info => { const s = perId.get(info.event.id); if (s) onApri(s); }}
        // Il nome accessibile completo sul blocco (R37), che è l'elemento
        // raggiungibile con Tab: giorno, orario, attività, istruttore e soci.
        eventDidMount={info => {
          const s = perId.get(info.event.id);
          if (s) info.el.setAttribute('aria-label', descrizioneSlot(s));
        }}
        views={{ dayGridMonth: { selectable: false, editable: false } }}
        datesSet={info => {
          const fine = new Date(info.end.getTime() - 1);
          onIntervallo(isoDi(info.start), isoDi(fine));
          // Le viste le cambia la pagina; FullCalendar ne cambia una da sé
          // solo col "+N" del mese, che apre il giorno: lo si riporta su.
          const v = DA_TIPO[info.view.type];
          if (v && v !== vista) onCambiaVista(v, isoDi(info.view.currentStart));
        }}
      />
    </div>
  );
}
