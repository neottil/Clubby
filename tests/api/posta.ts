/**
 * La posta arrivata al Mailpit della suite (spec 017), riletta dalla sua API
 * HTTP: è il "client di posta" dei test, che verificano destinatario, oggetto,
 * testo e allegato come li vedrebbe chi riceve la ricevuta.
 *
 * Mailpit è uno per esecuzione e lo condividono tutti i file: ogni test manda
 * a indirizzi suoi, fatti da `indirizzo()`, e cerca solo quelli.
 */

const API = process.env.TEST_MAILPIT_API ?? '';

let contatore = 0;

/** Un indirizzo che nessun altro test di questa esecuzione usa. */
export function indirizzo(nome: string): string {
  contatore += 1;
  return `${nome}_t${process.pid}_${contatore}@clubby.test`.toLowerCase();
}

export interface Allegato {
  PartID: string;
  FileName: string;
  ContentType: string;
  Size: number;
}

export interface Messaggio {
  ID: string;
  From: { Address: string; Name: string };
  To: Array<{ Address: string }>;
  ReplyTo: Array<{ Address: string }>;
  Subject: string;
  Text: string;
  Attachments: Allegato[];
}

async function json(percorso: string): Promise<any> {
  const r = await fetch(`${API}${percorso}`);
  if (!r.ok) throw new Error(`Mailpit ${percorso}: ${r.status}`);
  return r.json();
}

/** I messaggi arrivati a un indirizzo, il più recente per primo. */
export async function arrivatiA(a: string): Promise<Messaggio[]> {
  const elenco = await json(`/api/v1/search?query=${encodeURIComponent(`to:"${a}"`)}`);
  const messaggi: Messaggio[] = [];
  for (const m of elenco.messages as Array<{ ID: string }>) {
    messaggi.push(await json(`/api/v1/message/${m.ID}`));
  }
  return messaggi;
}

/**
 * Attende che a un indirizzo arrivino `quanti` messaggi. Il backend risponde
 * dopo che il server di posta ha accettato il messaggio, quindi di solito ci
 * sono già: l'attesa copre l'indicizzazione di Mailpit.
 */
export async function attendi(a: string, quanti = 1): Promise<Messaggio[]> {
  const fine = Date.now() + 5_000;
  for (;;) {
    const messaggi = await arrivatiA(a);
    if (messaggi.length >= quanti || Date.now() > fine) return messaggi;
    await new Promise(r => setTimeout(r, 100));
  }
}

/** I byte di un allegato, come li salverebbe chi riceve l'email. */
export async function byteAllegato(m: Messaggio, a: Allegato): Promise<Buffer> {
  const r = await fetch(`${API}/api/v1/message/${m.ID}/part/${a.PartID}`);
  if (!r.ok) throw new Error(`Mailpit allegato: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
