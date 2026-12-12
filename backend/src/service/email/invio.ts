/**
 * Invio di un'email con la casella del club (spec 017).
 *
 * È l'UNICO file che importa Nodemailer: cambiare trasporto o fornitore
 * (l'SDK HTTP di un servizio transazionale, per esempio) tocca solo questo.
 * Chi chiama passa la casella già letta e decifrata e il messaggio già
 * composto; qui non si parla con il database.
 *
 * Niente connessioni tenute aperte né code: una connessione per invio, nella
 * richiesta HTTP che lo chiede, con tempi massimi stretti. Con qualche
 * ricevuta al giorno non serve altro, e l'admin vede subito l'esito.
 */

import { createTransport } from 'nodemailer';

/** Come ci si collega al server: vedi `opzioniSicurezza`. */
export type Sicurezza = 'starttls' | 'ssl' | 'nessuna';

export interface Casella {
  host: string;
  porta: number;
  sicurezza: Sicurezza;
  utente: string;
  password: string;
  mittenteNome: string;
  mittenteIndirizzo: string;
}

export interface Messaggio {
  a: string;
  oggetto: string;
  testo: string;
  allegato?: { nome: string; contenuto: Buffer };
}

/**
 * Il server di posta ha rifiutato il messaggio o non ha risposto. Il messaggio
 * è quello del server, ripulito: va mostrato all'admin e scritto nel registro.
 */
export class InvioFallitoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvioFallitoError';
  }
}

/** Quanto può essere lungo il motivo di un fallimento nel registro. */
export const MAX_ERRORE = 500;

/**
 * La connessione senza cifratura esiste solo per Mailpit in locale e nella
 * suite, che non hanno un certificato. In un ambiente vero la variabile non
 * c'è, e una casella "nessuna" viene rifiutata: la password viaggerebbe in
 * chiaro.
 */
export function senzaTlsConsentito(): boolean {
  return process.env.EMAIL_CONSENTI_SENZA_TLS === 'true';
}

/**
 * - `starttls` (porta 587): la connessione parte in chiaro e passa a TLS prima
 *   dell'autenticazione. `requireTLS` la fa fallire se il server non lo offre,
 *   invece di proseguire in chiaro.
 * - `ssl` (porta 465): TLS dal primo byte.
 * - `nessuna`: solo con EMAIL_CONSENTI_SENZA_TLS (vedi sopra).
 */
function opzioniSicurezza(sicurezza: Sicurezza) {
  switch (sicurezza) {
    case 'ssl': return { secure: true };
    case 'nessuna': return { secure: false, ignoreTLS: true };
    default: return { secure: false, requireTLS: true };
  }
}

export async function inviaEmail(casella: Casella, messaggio: Messaggio): Promise<void> {
  if (casella.sicurezza === 'nessuna' && !senzaTlsConsentito()) {
    throw new InvioFallitoError('Connessione senza cifratura non ammessa: scegli STARTTLS o SSL');
  }
  const trasporto = createTransport({
    host: casella.host,
    port: casella.porta,
    ...opzioniSicurezza(casella.sicurezza),
    auth: { user: casella.utente, pass: casella.password },
    // Tempi stretti: l'admin aspetta l'esito davanti alla finestra.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });

  try {
    await trasporto.sendMail({
      from: { name: casella.mittenteNome, address: casella.mittenteIndirizzo || casella.utente },
      to: messaggio.a,
      subject: messaggio.oggetto,
      text: messaggio.testo,
      attachments: messaggio.allegato
        ? [{ filename: messaggio.allegato.nome, content: messaggio.allegato.contenuto, contentType: 'application/pdf' }]
        : undefined,
    });
  } catch (e) {
    throw new InvioFallitoError(motivo(e, casella.password));
  } finally {
    trasporto.close();
  }
}

/**
 * Il motivo di un fallimento, da mostrare e da registrare. La password non ci
 * finisce mai: i server non la ripetono, ma un messaggio d'errore è testo che
 * non controlliamo, e il registro resta nel database.
 */
function motivo(e: unknown, password: string): string {
  const err = e as { message?: string; code?: string; response?: string };
  let testo = err.response || err.message || String(e);
  if (err.code === 'ETIMEDOUT' || err.code === 'ECONNECTION' || err.code === 'ESOCKET') {
    testo = `Server di posta non raggiungibile (${err.message ?? err.code})`;
  } else if (err.code === 'EAUTH') {
    testo = `Accesso rifiutato dal server di posta: controlla utente e password (${testo})`;
  }
  if (password) testo = testo.split(password).join('***');
  testo = testo.replace(/\s+/g, ' ').trim();
  return testo.length > MAX_ERRORE ? `${testo.slice(0, MAX_ERRORE - 1)}…` : testo;
}

/** Un solo indirizzo email: niente virgole, spazi o a capo che ne aggiungano altri. */
export function indirizzoValido(valore: unknown): valore is string {
  return typeof valore === 'string'
    && valore.length <= 254
    && /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"()]+$/.test(valore);
}
