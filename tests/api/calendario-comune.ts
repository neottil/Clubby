/**
 * Quello che i file del calendario (spec 023) hanno in comune: le date nel
 * fuso del club e un club piccolo con un istruttore, un'attività e due soci.
 */

import { api, atteso, type Sessione } from './helpers.ts';
import { db } from './ambiente.ts';
import { creaAccount, creaAdmin, creaAttivita, creaIstruttore, creaSocio, type Utente } from './fabbrica.ts';

/** Il fuso del backend dei test: quello predefinito, CLUB_TIMEZONE non è impostata. */
const FUSO = 'Europe/Rome';

/** Oggi nel fuso del club, spostato di `giorni`. */
export function giorno(giorni = 0): string {
  const [a, m, g] = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date()).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, g + giorni)).toISOString().slice(0, 10);
}

/** "Martedì 15 dicembre", come lo scrivono le notifiche. */
export function giornoEsteso(data: string): string {
  const [a, m, g] = data.split('-').map(Number);
  const t = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date(Date.UTC(a, m - 1, g)));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export interface SocioConAccount {
  utente: Utente;
  id: string;
}

export interface Club {
  admin: Utente;
  istruttore: Utente;
  attivita: string;
  socio1: SocioConAccount;
  socio2: SocioConAccount;
}

/**
 * L'admin (istruttore anche lui, come in un club piccolo), un istruttore
 * abilitato ad Agility con la sua scheda socio (per il nome nelle
 * notifiche) e due soci con account e scheda.
 */
export async function preparaClub(): Promise<Club> {
  const admin = await creaAdmin();
  const attivita = await creaAttivita(admin, 'agility');
  const istruttore = await creaIstruttore(admin, 'istr1', [attivita]);
  await creaSocio(admin, 'istr1', { account: istruttore, nome: 'Paolo', cognome: 'Bruni' });
  const socio = async (nome: string, cognome: string): Promise<SocioConAccount> => {
    const utente = await creaAccount(admin, nome);
    const { id } = await creaSocio(admin, nome, { account: utente, nome, cognome });
    return { utente, id };
  };
  return { admin, istruttore, attivita, socio1: await socio('mario', 'rossi'), socio2: await socio('anna', 'bianchi') };
}

/** Il corpo di uno slot, con i valori di prova sovrascrivibili. */
export function corpoSlot(club: Club, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { data: giorno(3), ora_inizio: '09:00', ora_fine: '10:00', attivita_id: club.attivita, soci: [club.socio1.id], ...extra };
}

export async function creaSlot(s: Sessione, corpo: Record<string, unknown>): Promise<any> {
  return atteso(await api(s, 'POST', '/api/calendario', corpo), 201, 'creazione dello slot');
}

/** Uno slot nel passato: dalle API non si crea, quindi passa dal database. */
export async function slotPassato(istruttoreId: string, attivitaId: string, data: string, socioId: string): Promise<string> {
  const { rows } = await db.app.query(
    `INSERT INTO calendario_slot (istruttore_id, attivita_id, data, ora_inizio, ora_fine)
     VALUES ($1, $2, $3, '09:00', '10:00') RETURNING id`,
    [istruttoreId, attivitaId, data]
  );
  await db.app.query('INSERT INTO calendario_slot_socio (slot_id, socio_id) VALUES ($1, $2)', [rows[0].id, socioId]);
  return rows[0].id;
}
