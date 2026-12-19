/**
 * Date, titoli e colori del calendario (spec 023).
 *
 * Le date viaggiano come "AAAA-MM-GG" e le ore come "HH:MM", come le manda il
 * backend: sono orari "da muro" del club. Le funzioni qui lavorano sulla data
 * LOCALE del browser (getFullYear, getDate...), mai su toISOString, che è in
 * UTC e fra mezzanotte e le due darebbe il giorno prima.
 */

import type { SlotCalendario } from '../api/client';

const due = (n: number) => String(n).padStart(2, '0');

/** "AAAA-MM-GG" di una Date, nel fuso del browser. */
export function isoDi(d: Date): string {
  return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;
}

/** "HH:MM" di una Date, nel fuso del browser. */
export function oraDi(d: Date): string {
  return `${due(d.getHours())}:${due(d.getMinutes())}`;
}

/** La Date a mezzanotte locale di "AAAA-MM-GG". */
export function dataDa(iso: string): Date {
  const [a, m, g] = iso.split('-').map(Number);
  return new Date(a, m - 1, g);
}

export function piuGiorni(iso: string, giorni: number): string {
  const d = dataDa(iso);
  d.setDate(d.getDate() + giorni);
  return isoDi(d);
}

/** Il lunedì della settimana di `iso`: la settimana del club comincia di lunedì. */
export function lunediDi(iso: string): string {
  const d = dataDa(iso);
  return piuGiorni(iso, -((d.getDay() + 6) % 7));
}

/** Il primo giorno del mese di `iso`. */
export function primoDelMese(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** Lo stesso giorno spostato di `mesi` (il 31 diventa l'ultimo del mese se serve). */
export function piuMesi(iso: string, mesi: number): string {
  const d = dataDa(primoDelMese(iso));
  d.setMonth(d.getMonth() + mesi);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(Number(iso.slice(8, 10)), ultimo));
  return isoDi(d);
}

/**
 * Le settimane intere (da lunedì a domenica) che contengono il mese di
 * `iso`: da 4 a 6 righe da 7 giorni, come la griglia di un calendario da muro.
 */
export function settimaneDelMese(iso: string): string[][] {
  const mese = iso.slice(0, 7);
  const settimane: string[][] = [];
  // Il primo lunedì può cadere nel mese prima; ci si ferma al primo lunedì
  // del mese dopo. Il confronto fra stringhe "AAAA-MM" regge anche a capodanno.
  for (let lunedi = lunediDi(primoDelMese(iso)); lunedi.slice(0, 7) <= mese; lunedi = piuGiorni(lunedi, 7)) {
    settimane.push(Array.from({ length: 7 }, (_, i) => piuGiorni(lunedi, i)));
  }
  return settimane;
}

const formatoGiorno = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const formatoMese = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' });

/** "martedì 15 dicembre". */
export function giornoEsteso(iso: string): string {
  return formatoGiorno.format(dataDa(iso));
}

/** "Dicembre 2026". */
export function meseEsteso(iso: string): string {
  const t = formatoMese.format(dataDa(iso));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "9:00" da "09:00": l'ora come si scrive. */
export function oraBreve(ora: string | null): string {
  if (!ora) return '';
  const [h, m] = ora.split(':');
  return `${Number(h)}:${m}`;
}

/** "9:00–10:00", o "Tutto il giorno". */
export function orario(s: Pick<SlotCalendario, 'tutto_il_giorno' | 'ora_inizio' | 'ora_fine'>): string {
  return s.tutto_il_giorno ? 'Tutto il giorno' : `${oraBreve(s.ora_inizio)}–${oraBreve(s.ora_fine)}`;
}

/** Il cognome dell'istruttore, o la sua email se l'account non ha una scheda. */
export function cognomeIstruttore(s: SlotCalendario): string {
  return s.istruttore.cognome ?? s.istruttore.email ?? 'Istruttore';
}

/** Nome e cognome dell'istruttore, per il dettaglio e il nome accessibile. */
export function nomeCompletoIstruttore(s: SlotCalendario): string {
  const { nome, cognome, email } = s.istruttore;
  return nome || cognome ? `${nome ?? ''} ${cognome ?? ''}`.trim() : email ?? 'Istruttore';
}

/**
 * Il titolo del blocco (R36): l'istruttore sui propri slot legge la sola
 * attività, chi guarda gli slot di altri il cognome dell'istruttore e poi
 * l'attività ("Bruni · Agility").
 */
export function titoloSlot(s: SlotCalendario): string {
  return s.proprio ? s.attivita.nome : `${cognomeIstruttore(s)} · ${s.attivita.nome}`;
}

/** "Rossi, Bianchi": i cognomi dei soci, per il blocco. */
export function cognomiSoci(s: SlotCalendario): string {
  return (s.soci ?? []).map(p => p.cognome).join(', ');
}

/**
 * Il nome accessibile completo di un blocco (R37): "martedì 15 dicembre,
 * 9:00–10:00, Agility con Paolo Bruni, con Mario Rossi e Anna Bianchi".
 */
export function descrizioneSlot(s: SlotCalendario): string {
  const soci = (s.soci ?? []).map(p => `${p.nome} ${p.cognome}`);
  const conSoci = soci.length === 0 ? ''
    : `, con ${soci.length === 1 ? soci[0] : `${soci.slice(0, -1).join(', ')} e ${soci[soci.length - 1]}`}`;
  const istruttore = s.proprio ? '' : ` con ${nomeCompletoIstruttore(s)}`;
  return `${giornoEsteso(s.data)}, ${orario(s).toLowerCase()}, ${s.attivita.nome}${istruttore}${conSoci}`;
}

/**
 * La tinta chiara di un colore dell'istruttore, per lo sfondo dei blocchi:
 * il colore pieno al 14% sul bianco. Calcolata e non salvata: cambia il
 * colore, cambia la tinta.
 */
export function tinta(colore: string, quota = 0.14): string {
  const n = parseInt(colore.slice(1), 16);
  const mescola = (c: number) => Math.round(c * quota + 255 * (1 - quota));
  return `rgb(${mescola((n >> 16) & 255)}, ${mescola((n >> 8) & 255)}, ${mescola(n & 255)})`;
}

/**
 * Il grigio di chi non ha un colore suo: oltre i 12 colori della tavolozza
 * (spec 023, R36-bis). Lo stesso del backend (COLORE_SENZA).
 */
export const COLORE_SENZA = '#6b7280';
