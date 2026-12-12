/**
 * Un servizio push finto (spec 019), al posto di FCM, Apple e Mozilla.
 *
 * È un server http dentro il processo dei test: il backend gli manda le
 * notifiche come a un servizio vero (il suo indirizzo è ammesso con
 * PUSH_ORIGINI_AMMESSE, vedi ambiente.ts), e i test leggono ciò che il
 * dispositivo riceverebbe. Per controllarlo davvero:
 *
 *   - ogni dispositivo finto ha le sue chiavi (P-256 e segreto di 16 byte)
 *     come un browser, e il contenuto si DECIFRA con quelle (RFC 8291,
 *     aes128gcm): un backend che cifra male non passa;
 *   - la firma VAPID (RFC 8292) si verifica con la chiave pubblica che il
 *     backend dà ai dispositivi, e con l'audience e il subject attesi;
 *   - a ogni dispositivo si può far rispondere un altro stato (410 per un
 *     dispositivo che non esiste più, 500 per un servizio in difficoltà).
 */

import { createECDH, createHmac, createDecipheriv, createPublicKey, createVerify, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { api, atteso, type Sessione } from './helpers.ts';

export interface Ricevuta {
  /** L'id del dispositivo finto, dal percorso dell'endpoint. */
  dispositivo: string;
  headers: Record<string, string | string[] | undefined>;
  corpo: Buffer;
}

export interface DispositivoFinto {
  id: string;
  /** Quello che il browser darebbe a `POST /api/push/iscrizioni`. */
  iscrizione: { endpoint: string; keys: { p256dh: string; auth: string } };
  /** Il contenuto in chiaro di ogni notifica arrivata a questo dispositivo. */
  notifiche(): Promise<Record<string, unknown>[]>;
}

const b64u = (b: Buffer) => b.toString('base64url');

/** RFC 8291 §3.4: deriva chiave e nonce e decifra un singolo record aes128gcm. */
export function decifra(corpo: Buffer, privata: Buffer, pubblica: Buffer, segreto: Buffer): Buffer {
  const salt = corpo.subarray(0, 16);
  const lunghezzaId = corpo[20];
  const chiaveServer = corpo.subarray(21, 21 + lunghezzaId);
  const cifrato = corpo.subarray(21 + lunghezzaId);

  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(privata);
  const condiviso = ecdh.computeSecret(chiaveServer);

  const hmac = (k: Buffer, d: Buffer) => createHmac('sha256', k).update(d).digest();
  const prkChiave = hmac(segreto, condiviso);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), pubblica, chiaveServer]);
  const ikm = hmac(prkChiave, Buffer.concat([info, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);

  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cifrato.subarray(cifrato.length - 16));
  const chiaro = Buffer.concat([d.update(cifrato.subarray(0, cifrato.length - 16)), d.final()]);
  // Il record finisce con il delimitatore 0x02 seguito da eventuale padding.
  let fine = chiaro.length - 1;
  while (fine >= 0 && chiaro[fine] === 0) fine--;
  if (chiaro[fine] !== 2) throw new Error('delimitatore di fine record mancante');
  return chiaro.subarray(0, fine);
}

/**
 * Controlla l'header `Authorization: vapid t=<jwt>, k=<chiave>` (RFC 8292).
 * Restituisce il payload del token, o lancia con il motivo.
 */
export function verificaVapid(
  autorizzazione: string | undefined,
  chiaveAttesa: string,
  audience: string
): { aud: string; sub: string; exp: number } {
  const m = /^vapid t=([^,\s]+),\s*k=([^,\s]+)$/.exec(autorizzazione ?? '');
  if (!m) throw new Error(`Authorization non VAPID: ${autorizzazione}`);
  const [, token, k] = m;
  if (k !== chiaveAttesa) throw new Error('la chiave VAPID non è quella pubblicata da /api/push/chiave');
  const [h, p, firma] = token.split('.');
  const grezza = Buffer.from(k, 'base64url');
  const chiave = createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: b64u(grezza.subarray(1, 33)), y: b64u(grezza.subarray(33, 65)) },
    format: 'jwk',
  });
  const v = createVerify('SHA256');
  v.update(`${h}.${p}`);
  if (!v.verify({ key: chiave, dsaEncoding: 'ieee-p1363' }, Buffer.from(firma, 'base64url'))) {
    throw new Error('firma VAPID non valida');
  }
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (payload.aud !== audience) throw new Error(`aud ${payload.aud}, atteso ${audience}`);
  if (payload.exp * 1000 <= Date.now()) throw new Error('token VAPID scaduto');
  return payload;
}

export interface PushFinto {
  /** L'origine con cui il backend lo raggiunge (da mettere in PUSH_ORIGINI_AMMESSE). */
  origine: string;
  porta: number;
  /** Un dispositivo nuovo, con chiavi sue. */
  dispositivo(): DispositivoFinto;
  /** Lo stato con cui rispondere a un dispositivo (201 di default). */
  rispondi(dispositivo: string, stato: number): void;
  /** Tutte le richieste arrivate dall'ultimo `azzera()`. */
  ricevute(): Ricevuta[];
  azzera(): void;
  ferma(): Promise<void>;
}

/**
 * Avvia il servizio. `origine` è come lo vede il backend: dai sorgenti
 * l'indirizzo locale, da un container `host.testcontainers.internal`.
 */
export async function avviaPushFinto(origineDalBackend: (porta: number) => string): Promise<PushFinto> {
  const arrivate: Ricevuta[] = [];
  const stati = new Map<string, number>();
  const chiavi = new Map<string, { privata: Buffer; pubblica: Buffer; segreto: Buffer }>();
  let contatore = 0;

  const server: Server = createServer((req, res) => {
    const parti: Buffer[] = [];
    req.on('data', (c: Buffer) => parti.push(c));
    req.on('end', () => {
      const dispositivo = decodeURIComponent((req.url ?? '').replace(/^\/push\//, ''));
      if (req.method !== 'POST' || !(req.url ?? '').startsWith('/push/')) {
        res.writeHead(405).end();
        return;
      }
      arrivate.push({ dispositivo, headers: req.headers, corpo: Buffer.concat(parti) });
      res.writeHead(stati.get(dispositivo) ?? 201).end();
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const porta = (server.address() as { port: number }).port;
  const origine = origineDalBackend(porta);

  return {
    origine,
    porta,
    dispositivo() {
      const id = `d${++contatore}_${randomBytes(4).toString('hex')}`;
      const ecdh = createECDH('prime256v1');
      ecdh.generateKeys();
      const k = { privata: ecdh.getPrivateKey(), pubblica: ecdh.getPublicKey(), segreto: randomBytes(16) };
      chiavi.set(id, k);
      return {
        id,
        iscrizione: { endpoint: `${origine}/push/${id}`, keys: { p256dh: b64u(k.pubblica), auth: b64u(k.segreto) } },
        notifiche: async () => arrivate
          .filter(r => r.dispositivo === id)
          .map(r => JSON.parse(decifra(r.corpo, k.privata, k.pubblica, k.segreto).toString('utf8'))),
      };
    },
    rispondi(dispositivo, stato) { stati.set(dispositivo, stato); },
    ricevute: () => [...arrivate],
    azzera() { arrivate.length = 0; stati.clear(); },
    ferma: () => new Promise<void>(resolve => server.close(() => resolve())),
  };
}

/** Iscrive un dispositivo finto per l'account della sessione; restituisce l'id. */
export async function iscrivi(s: Sessione, d: DispositivoFinto, descrizione = 'Telefono di prova'): Promise<string> {
  return atteso(await api(s, 'POST', '/api/push/iscrizioni', { ...d.iscrizione, descrizione }), 201, `iscrizione di ${d.id}`).id;
}
