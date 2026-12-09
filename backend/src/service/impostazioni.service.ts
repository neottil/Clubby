/**
 * Parametri dell'associazione configurabili dall'admin (tabella impostazione).
 */

import { query, withTransaction } from '../db/client.js';
import { BadRequestError, ConflictError } from '../middleware/auth.js';
import { cifra, cifraturaDisponibile, decifra } from '../util/cifratura.js';
import { indirizzoValido, senzaTlsConsentito, type Casella, type Sicurezza } from './email/invio.js';

export interface Impostazioni {
  /** Quota proposta a ogni rinnovo del tesseramento. */
  quota_tesseramento: number;
  /**
   * Percentuale di valore aggiunto a una ricarica, usata solo dove
   * RECHARGE_MODE vale "percentage" (vedi util/ricariche.ts). 0 = nessun extra.
   */
  percentuale_ricarica: number;
  /**
   * Testo multiriga stampato in cima alle ricevute: denominazione, indirizzo,
   * codice fiscale, numero di registro.
   *
   * Sta qui e non in un file del repository perché cambia senza un rilascio —
   * un trasloco o un numero di registro nuovo si correggono dalla pagina
   * Impostazioni. Il **logo** invece arriva da `branding/` nell'immagine: è un
   * file versionato, e una seconda copia nel database finirebbe per divergere
   * da quella mostrata in testa a ogni pagina.
   */
  ricevuta_intestazione: string;
  /** Piè di pagina delle ricevute: tipicamente la clausola sul bollo. */
  ricevuta_pie_pagina: string;
}

/** Quanto può essere lungo un testo libero delle ricevute. */
const MAX_TESTO = 2000;

export async function leggiImpostazioni(): Promise<Impostazioni> {
  const result = await query(`SELECT chiave, valore FROM impostazione`, {});
  const valori = new Map(result.rows.map(r => [r.chiave as string, r.valore as string]));
  return {
    quota_tesseramento: Number(valori.get('quota_tesseramento') ?? 0),
    percentuale_ricarica: Number(valori.get('percentuale_ricarica') ?? 0),
    ricevuta_intestazione: valori.get('ricevuta_intestazione') ?? '',
    ricevuta_pie_pagina: valori.get('ricevuta_pie_pagina') ?? '',
  };
}

export async function aggiornaImpostazioni(input: Partial<Impostazioni>): Promise<Impostazioni> {
  if (input.quota_tesseramento !== undefined) {
    const quota = Number(input.quota_tesseramento);
    if (input.quota_tesseramento === null || !Number.isFinite(quota) || quota < 0) {
      throw new BadRequestError('quota_tesseramento deve essere un importo >= 0');
    }
    await query(
      `INSERT INTO impostazione (chiave, valore) VALUES ('quota_tesseramento', :valore)
       ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore, updated_at = NOW()`,
      { valore: quota.toFixed(2) }
    );
  }

  if (input.percentuale_ricarica !== undefined) {
    const percentuale = Number(input.percentuale_ricarica);
    // Limite superiore volutamente largo ma presente: oltre il 100% il club
    // regalerebbe più di quanto incassa, e quasi sempre è uno zero di troppo.
    if (input.percentuale_ricarica === null || !Number.isFinite(percentuale) || percentuale < 0 || percentuale > 100) {
      throw new BadRequestError('percentuale_ricarica deve essere un numero fra 0 e 100');
    }
    await query(
      `INSERT INTO impostazione (chiave, valore) VALUES ('percentuale_ricarica', :valore)
       ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore, updated_at = NOW()`,
      { valore: String(percentuale) }
    );
  }

  // I due testi delle ricevute: stesso schema delle chiavi numeriche, ma
  // l'unico vincolo è la lunghezza. Il contenuto lo decide il club, e non c'è
  // niente da validare in una denominazione o in un riferimento di legge.
  for (const chiave of ['ricevuta_intestazione', 'ricevuta_pie_pagina'] as const) {
    const valore = input[chiave];
    if (valore === undefined) continue;
    if (typeof valore !== 'string') {
      throw new BadRequestError(`${chiave} deve essere un testo`);
    }
    if (valore.length > MAX_TESTO) {
      throw new BadRequestError(`${chiave} non può superare ${MAX_TESTO} caratteri`);
    }
    await query(
      `INSERT INTO impostazione (chiave, valore) VALUES (:chiave, :valore)
       ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore, updated_at = NOW()`,
      { chiave, valore }
    );
  }

  return leggiImpostazioni();
}

// =====================================================================
// La casella di posta delle ricevute (spec 017)
// =====================================================================
//
// La configura l'admin dalla card "Invio email" (S2); il testo dell'email
// delle ricevute dalla card "Ricevute", con la stessa PATCH. Le chiavi
// stanno nella stessa tabella degli altri testi delle ricevute; la password è
// l'unica sensibile, e per questo:
//   - si scrive cifrata (service/email/cifratura.ts), mai in chiaro;
//   - nessuna lettura la restituisce: le API dicono solo se è impostata.
//
// Sono funzioni a parte da leggiImpostazioni()/aggiornaImpostazioni() perché
// esistono solo col modulo Ricevute attivo: a modulo spento l'handler non le
// chiama, e le chiavi non si leggono né si scrivono (R1).

/** La vista della casella per l'admin: tutto tranne la password. */
export interface ImpostazioniEmail {
  smtp_host: string;
  smtp_porta: number;
  smtp_sicurezza: Sicurezza;
  smtp_utente: string;
  smtp_password_impostata: boolean;
  email_mittente_nome: string;
  email_mittente_indirizzo: string;
  ricevuta_email_testo: string;
  /** Si può inviare: server, utente e password ci sono, e la chiave pure. */
  email_configurata: boolean;
  /** C'è una chiave di cifratura valida: senza, la password non si salva. */
  email_cifratura_disponibile: boolean;
  /** Solo in locale e nella suite: si può scegliere "nessuna" sicurezza. */
  email_senza_tls_consentito: boolean;
}

const CHIAVI_EMAIL = [
  'smtp_host', 'smtp_porta', 'smtp_sicurezza', 'smtp_utente', 'smtp_password',
  'email_mittente_nome', 'email_mittente_indirizzo', 'ricevuta_email_testo',
] as const;

type ChiaveEmail = typeof CHIAVI_EMAIL[number];

async function valoriEmail(): Promise<Record<ChiaveEmail, string>> {
  const result = await query(
    `SELECT chiave, valore FROM impostazione WHERE chiave = ANY(CAST(:chiavi AS TEXT[]))`,
    { chiavi: [...CHIAVI_EMAIL] }
  );
  const valori = new Map(result.rows.map(r => [r.chiave as string, r.valore as string]));
  return Object.fromEntries(CHIAVI_EMAIL.map(c => [c, valori.get(c) ?? ''])) as Record<ChiaveEmail, string>;
}

function sicurezza(valore: string): Sicurezza {
  return valore === 'ssl' || valore === 'nessuna' ? valore : 'starttls';
}

export async function leggiImpostazioniEmail(): Promise<ImpostazioniEmail> {
  const v = await valoriEmail();
  const passwordImpostata = v.smtp_password !== '';
  const cifratura = cifraturaDisponibile();
  return {
    smtp_host: v.smtp_host,
    smtp_porta: Number(v.smtp_porta) || 587,
    smtp_sicurezza: sicurezza(v.smtp_sicurezza),
    smtp_utente: v.smtp_utente,
    smtp_password_impostata: passwordImpostata,
    email_mittente_nome: v.email_mittente_nome,
    email_mittente_indirizzo: v.email_mittente_indirizzo,
    ricevuta_email_testo: v.ricevuta_email_testo,
    email_configurata: v.smtp_host !== '' && v.smtp_utente !== '' && passwordImpostata && cifratura,
    email_cifratura_disponibile: cifratura,
    email_senza_tls_consentito: senzaTlsConsentito(),
  };
}

/** I campi che PATCH accetta; `smtp_password` null o "" la cancella. */
export type AggiornamentoEmail = Partial<Record<ChiaveEmail, unknown>>;

/** Testo su una riga sola, di lunghezza limitata: va in un'intestazione SMTP. */
function riga(chiave: string, valore: unknown, massimo: number): string {
  if (typeof valore !== 'string') throw new BadRequestError(`${chiave} deve essere un testo`);
  const pulito = valore.trim();
  if (/[\r\n]/.test(pulito)) throw new BadRequestError(`${chiave} deve stare su una riga`);
  if (pulito.length > massimo) throw new BadRequestError(`${chiave} non può superare ${massimo} caratteri`);
  return pulito;
}

function indirizzoFacoltativo(chiave: string, valore: unknown): string {
  const pulito = riga(chiave, valore, 254);
  if (pulito !== '' && !indirizzoValido(pulito)) {
    throw new BadRequestError(`${chiave} deve essere un indirizzo email valido`);
  }
  return pulito;
}

/**
 * Valida TUTTO prima di scrivere, e scrive in una transazione: una casella
 * salvata a metà (il server nuovo con la porta vecchia) sarebbe peggio di
 * nessun salvataggio.
 */
export async function aggiornaImpostazioniEmail(input: AggiornamentoEmail): Promise<void> {
  const scritture: Array<[ChiaveEmail, string]> = [];

  if (input.smtp_host !== undefined) {
    const host = riga('smtp_host', input.smtp_host, 255);
    if (/\s/.test(host)) throw new BadRequestError('smtp_host non può contenere spazi');
    scritture.push(['smtp_host', host]);
  }
  if (input.smtp_porta !== undefined) {
    const porta = Number(input.smtp_porta);
    if (input.smtp_porta === null || typeof input.smtp_porta === 'boolean'
        || !Number.isInteger(porta) || porta < 1 || porta > 65535) {
      throw new BadRequestError('smtp_porta deve essere un intero fra 1 e 65535');
    }
    scritture.push(['smtp_porta', String(porta)]);
  }
  if (input.smtp_sicurezza !== undefined) {
    const ammesse = senzaTlsConsentito() ? ['starttls', 'ssl', 'nessuna'] : ['starttls', 'ssl'];
    if (typeof input.smtp_sicurezza !== 'string' || !ammesse.includes(input.smtp_sicurezza)) {
      throw new BadRequestError(`smtp_sicurezza deve essere uno fra ${ammesse.join(', ')}`);
    }
    scritture.push(['smtp_sicurezza', input.smtp_sicurezza]);
  }
  if (input.smtp_utente !== undefined) {
    scritture.push(['smtp_utente', riga('smtp_utente', input.smtp_utente, 255)]);
  }
  if (input.email_mittente_nome !== undefined) {
    scritture.push(['email_mittente_nome', riga('email_mittente_nome', input.email_mittente_nome, 200)]);
  }
  if (input.email_mittente_indirizzo !== undefined) {
    scritture.push(['email_mittente_indirizzo', indirizzoFacoltativo('email_mittente_indirizzo', input.email_mittente_indirizzo)]);
  }
  if (input.ricevuta_email_testo !== undefined) {
    if (typeof input.ricevuta_email_testo !== 'string') {
      throw new BadRequestError('ricevuta_email_testo deve essere un testo');
    }
    if (input.ricevuta_email_testo.length > MAX_TESTO) {
      throw new BadRequestError(`ricevuta_email_testo non può superare ${MAX_TESTO} caratteri`);
    }
    scritture.push(['ricevuta_email_testo', input.ricevuta_email_testo]);
  }
  // La password per ultima: è l'unica che può fallire per un motivo che non è
  // un errore di chi scrive (la chiave che manca), e quel 409 deve arrivare
  // prima di qualunque scrittura.
  if (input.smtp_password !== undefined) {
    if (input.smtp_password === null || input.smtp_password === '') {
      scritture.push(['smtp_password', '']);
    } else {
      if (typeof input.smtp_password !== 'string' || input.smtp_password.length > 500) {
        throw new BadRequestError('smtp_password deve essere un testo di al più 500 caratteri');
      }
      if (!cifraturaDisponibile()) {
        throw new ConflictError(MANCA_CHIAVE);
      }
      scritture.push(['smtp_password', cifra(input.smtp_password)]);
    }
  }

  if (scritture.length === 0) return;
  await withTransaction(async q => {
    for (const [chiave, valore] of scritture) {
      await q(
        `INSERT INTO impostazione (chiave, valore) VALUES (:chiave, :valore)
         ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore, updated_at = NOW()`,
        { chiave, valore }
      );
    }
  });
}

const MANCA_CHIAVE =
  'Manca la chiave di cifratura (SECRETS_ENCRYPTION_KEY): senza, la password della casella non si salva. ' +
  'Chi gestisce l\'installazione deve impostarla.';

const NON_CONFIGURATO =
  'Invio email non configurato: compila la casella in Impostazioni › Invio email.';

/**
 * La casella pronta per l'invio, con la password decifrata. Se manca qualcosa
 * risponde 409 con il motivo e con cosa fare: è un passo dell'admin, non un
 * errore della richiesta.
 */
export async function leggiCasella(): Promise<{ casella: Casella; testo: string }> {
  const v = await valoriEmail();
  if (!v.smtp_host || !v.smtp_utente || !v.smtp_password) throw new ConflictError(NON_CONFIGURATO);
  if (!cifraturaDisponibile()) throw new ConflictError(MANCA_CHIAVE);
  const password = decifra(v.smtp_password);
  if (password === null) {
    throw new ConflictError(
      'La password salvata non si legge con la chiave di cifratura attuale: reinseriscila in Impostazioni › Invio email.'
    );
  }
  const s = sicurezza(v.smtp_sicurezza);
  if (s === 'nessuna' && !senzaTlsConsentito()) {
    throw new ConflictError('La casella è impostata senza cifratura, che qui non è ammessa: scegli STARTTLS o SSL in Impostazioni.');
  }
  return {
    casella: {
      host: v.smtp_host,
      porta: Number(v.smtp_porta) || 587,
      sicurezza: s,
      utente: v.smtp_utente,
      password,
      mittenteNome: v.email_mittente_nome,
      mittenteIndirizzo: v.email_mittente_indirizzo,
    },
    testo: v.ricevuta_email_testo,
  };
}
