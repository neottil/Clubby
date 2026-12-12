/**
 * Cifratura dei segreti che l'applicazione deve conservare nel proprio
 * database: la password della casella di posta (spec 017, S10), e in futuro
 * altri valori dello stesso genere. Uno strumento comune, non dell'area email,
 * perché due sistemi di cifratura con due chiavi sarebbero due cose da
 * custodire invece di una.
 *
 * Il valore sta in una tabella, quindi in ogni backup del database. Cifrarlo
 * con una chiave che sta FUORI dal database — il Secret SECRETS_ENCRYPTION_KEY,
 * scritto nel Secret k8s del backend dal deploy — fa sì che un backup o un
 * accesso al database, da soli, non bastino a leggerlo.
 *
 * AES-256-GCM da node:crypto, nessuna dipendenza. GCM autentica oltre a
 * cifrare: un valore manomesso o cifrato con un'altra chiave non si decifra in
 * qualcosa di sbagliato, fallisce.
 *
 * Formato salvato: "v1:<iv>:<tag>:<testo cifrato>", ciascuno in base64. Il
 * prefisso di versione permette di cambiare algoritmo in futuro riconoscendo
 * i valori vecchi.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSIONE = 'v1';
const ALGORITMO = 'aes-256-gcm';

/**
 * La chiave dal Secret, o null se manca o non è di 32 byte. Letta a ogni
 * chiamata, come i moduli: i test la cambiano fra un avvio e l'altro.
 */
function chiave(): Buffer | null {
  const valore = process.env.SECRETS_ENCRYPTION_KEY?.trim();
  if (!valore) return null;
  const byte = Buffer.from(valore, 'base64');
  return byte.length === 32 ? byte : null;
}

/** True se c'è una chiave valida con cui cifrare e decifrare. */
export function cifraturaDisponibile(): boolean {
  return chiave() !== null;
}

/** Cifra un testo. Chi chiama controlla prima `cifraturaDisponibile()`. */
export function cifra(testo: string): string {
  const k = chiave();
  if (!k) throw new Error('SECRETS_ENCRYPTION_KEY mancante o non valida');
  // IV nuovo a ogni cifratura: con GCM riusarlo con la stessa chiave
  // romperebbe la segretezza.
  const iv = randomBytes(12);
  const cifrario = createCipheriv(ALGORITMO, k, iv);
  const cifrato = Buffer.concat([cifrario.update(testo, 'utf8'), cifrario.final()]);
  const tag = cifrario.getAuthTag();
  return [VERSIONE, iv.toString('base64'), tag.toString('base64'), cifrato.toString('base64')].join(':');
}

/**
 * Decifra un valore scritto da `cifra`. Null se manca la chiave, se il formato
 * non è riconosciuto o se la chiave non è quella usata per cifrarlo: per chi
 * chiama i tre casi vogliono dire la stessa cosa, la password va reinserita.
 */
export function decifra(valore: string): string | null {
  const k = chiave();
  if (!k) return null;
  const parti = valore.split(':');
  if (parti.length !== 4 || parti[0] !== VERSIONE) return null;
  try {
    const [, iv, tag, cifrato] = parti.map(p => Buffer.from(p, 'base64'));
    const decifratore = createDecipheriv(ALGORITMO, k, iv);
    decifratore.setAuthTag(tag);
    return Buffer.concat([decifratore.update(cifrato), decifratore.final()]).toString('utf8');
  } catch {
    return null;
  }
}
