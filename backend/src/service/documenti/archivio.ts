/**
 * Archivio zip delle ricevute emesse (spec 021, parte 2).
 *
 * Lo zip contiene i PDF **conservati** al momento dell'emissione
 * (`documento.contenuto`), non una nuova stampa: una ricevuta emessa non
 * cambia, nemmeno se nel frattempo è cambiata l'intestazione. Accanto ai PDF,
 * `elenco.csv` con i dati principali, da aprire con Excel.
 *
 * Lo zip si scrive **in streaming**: i PDF si leggono dal database a gruppi e
 * passano sulla risposta man mano, senza tenere l'archivio in memoria. Il
 * backend ha un limite di 384 MiB, e un anno di ricevute con il logo arriva a
 * decine di MB; passando dal corpo base64 dei PDF singoli peserebbe il doppio.
 *
 * Le voci sono **senza compressione** (ZipPassThrough): i PDF sono già
 * compressi, ricomprimerli costerebbe CPU senza guadagnare niente.
 */

import { PassThrough, type Readable } from 'node:stream';
import { Zip, ZipPassThrough } from 'fflate';
import { query } from '../../db/client.js';
import { NotFoundError } from '../../middleware/auth.js';
import { getSocioById } from '../soci.service.js';

/** Quante ricevute al più in una selezione: oltre, si usa il periodo. */
export const MAX_ARCHIVIO_IDS = 1000;

/** PDF letti dal database per volta: pochi MB, qualunque sia il totale. */
const GRUPPO = 20;

/** Le ricevute indicate una per una, o quelle di un periodo. */
export type CriterioArchivio =
  | { ids: string[] }
  | { anno: number; mese?: number; socioId?: string };

/** Una ricevuta dell'archivio, senza i suoi byte. */
interface RigaArchivio {
  id: string;
  anno: number;
  numero: number;
  data_documento: string;
  intestatario: string;
  causale: string;
  importo: number;
  nome_file: string;
  created_at: Date;
}

/** Ciò che serve per rispondere: il nome dello zip e i byte, da scrivere. */
export interface Archivio {
  nomeFile: string;
  contenuto: Readable;
}

const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

/**
 * Prepara l'archivio: verifica che le ricevute esistano (404 altrimenti) e
 * restituisce lo zip da scrivere. Gli errori arrivano tutti qui, prima del
 * primo byte: dopo, la risposta è già partita con 200.
 */
export async function preparaArchivio(criterio: CriterioArchivio): Promise<Archivio> {
  const righe = 'ids' in criterio
    ? await righePerIds(criterio.ids)
    : await righePerPeriodo(criterio);
  const nomeFile = 'ids' in criterio
    ? `ricevute_selezionate_${oggi()}.zip`
    : await nomePeriodo(criterio);
  return { nomeFile, contenuto: scriviZip(righe) };
}

const COLONNE = `id, anno, numero, data_documento, intestatario, causale,
                 importo, nome_file, created_at`;

async function righePerIds(ids: string[]): Promise<RigaArchivio[]> {
  // Un id ripetuto vale una volta sola; uno che non è un UUID non può
  // corrispondere a nessuna ricevuta, ed è un 404 come quelli inesistenti
  // (invece di un errore del CAST che diventerebbe un 500).
  const unici = [...new Set(ids)];
  if (unici.some(id => !UUID.test(id))) {
    throw new NotFoundError('Una delle ricevute indicate non esiste');
  }
  const result = await query(
    `SELECT ${COLONNE} FROM documento
      WHERE id = ANY(CAST(:ids AS uuid[]))
      ORDER BY anno, numero`,
    { ids: unici }
  );
  // Tutta la richiesta o niente: uno zip con una ricevuta in meno di quelle
  // scelte si scoprirebbe solo contando i file.
  if (result.rows.length !== unici.length) {
    throw new NotFoundError('Una delle ricevute indicate non esiste');
  }
  return result.rows.map(toRiga);
}

async function righePerPeriodo(
  { anno, mese, socioId }: { anno: number; mese?: number; socioId?: string }
): Promise<RigaArchivio[]> {
  // Anno sulla colonna `anno` (numerazione), come l'elenco delle ricevute
  // emesse; il mese sulla data della ricevuta, che è nello stesso anno.
  const where = ['anno = :anno'];
  const params: Record<string, unknown> = { anno };
  if (mese !== undefined) {
    where.push('EXTRACT(MONTH FROM data_documento) = :mese');
    params.mese = mese;
  }
  if (socioId !== undefined) {
    // Le libere hanno socio_id NULL: con un socio restano fuori.
    where.push('socio_id = :socioId');
    params.socioId = socioId;
  }
  const result = await query(
    `SELECT ${COLONNE} FROM documento
      WHERE ${where.join(' AND ')}
      ORDER BY anno, numero`,
    params
  );
  if (result.rows.length === 0) {
    throw new NotFoundError(`Nessuna ricevuta emessa in ${descriviPeriodo(anno, mese)}`);
  }
  return result.rows.map(toRiga);
}

function descriviPeriodo(anno: number, mese?: number): string {
  return mese === undefined ? `${anno}` : `${MESI[mese - 1]} ${anno}`;
}

/** `ricevute_2026.zip`, `ricevute_2026_03.zip`, `…_rossi_mario.zip` con un socio. */
async function nomePeriodo(
  { anno, mese, socioId }: { anno: number; mese?: number; socioId?: string }
): Promise<string> {
  const parti = ['ricevute', String(anno)];
  if (mese !== undefined) parti.push(String(mese).padStart(2, '0'));
  if (socioId !== undefined) {
    const socio = await getSocioById(socioId);
    parti.push(perNomeFile(socio.cognome), perNomeFile(socio.nome));
  }
  return `${parti.join('_')}.zip`;
}

/** "De Santis" → "de-santis", "Niccolò" → "niccolo": un nome file senza sorprese. */
function perNomeFile(testo: string): string {
  return testo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'socio';
}

/**
 * Lo zip, scritto man mano: prima `elenco.csv`, poi i PDF a gruppi di
 * GRUPPO, aspettando che il client abbia ricevuto i precedenti prima di
 * leggerne altri dal database.
 */
function scriviZip(righe: RigaArchivio[]): Readable {
  const uscita = new PassThrough();
  const zip = new Zip((errore, dati, fine) => {
    if (errore) {
      uscita.destroy(errore);
      return;
    }
    uscita.write(Buffer.from(dati.buffer, dati.byteOffset, dati.byteLength));
    if (fine) uscita.end();
  });

  const aggiungi = (nome: string, dati: Uint8Array, data: Date) => {
    const voce = new ZipPassThrough(nome);
    voce.mtime = data;
    zip.add(voce);
    voce.push(dati, true);
  };

  void (async () => {
    try {
      aggiungi('elenco.csv', Buffer.from(elencoCsv(righe), 'utf8'), new Date());
      for (let i = 0; i < righe.length; i += GRUPPO) {
        if (uscita.destroyed) return; // il client ha chiuso: inutile continuare
        const gruppo = righe.slice(i, i + GRUPPO);
        const result = await query(
          `SELECT id, contenuto FROM documento WHERE id = ANY(CAST(:ids AS uuid[]))`,
          { ids: gruppo.map(r => r.id) }
        );
        const pdf = new Map(result.rows.map(r => [r.id as string, r.contenuto as Buffer]));
        for (const riga of gruppo) {
          const byte = pdf.get(riga.id);
          // Una ricevuta non si cancella: se manca qui, il database è cambiato
          // sotto i piedi, e uno zip incompleto non va consegnato come buono.
          if (!byte) throw new Error(`Ricevuta ${riga.anno}_${riga.numero} sparita durante l'archivio`);
          aggiungi(riga.nome_file, byte, riga.created_at);
        }
        if (uscita.writableNeedDrain) {
          await new Promise<void>(resolve => {
            uscita.once('drain', resolve);
            uscita.once('close', resolve);
          });
        }
      }
      zip.end();
    } catch (errore) {
      console.error('[archivio] Zip interrotto:', errore);
      uscita.destroy(errore instanceof Error ? errore : new Error(String(errore)));
    }
  })();

  return uscita;
}

// ---------------------------------------------------------------------------
// elenco.csv
// ---------------------------------------------------------------------------

/**
 * L'elenco per Excel in italiano, che lo apre con un doppio clic solo così:
 * separatore `;` (con la virgola metterebbe tutto in una colonna), virgola
 * decimale, UTF-8 con BOM (senza, sbaglierebbe gli accenti), righe CRLF.
 */
export function elencoCsv(righe: RigaArchivio[]): string {
  const intestazione = ['Numero', 'Data', 'Intestatario', 'Causale', 'Importo', 'File'];
  const linee = righe.map(r => [
    `${r.numero}/${r.anno}`,
    dataItaliana(r.data_documento),
    r.intestatario,
    r.causale,
    r.importo.toFixed(2).replace('.', ','),
    r.nome_file,
  ]);
  return '﻿' + [intestazione, ...linee].map(c => c.map(cellaCsv).join(';')).join('\r\n') + '\r\n';
}

/**
 * Una cella: fra virgolette se contiene `;`, virgolette o a capo. Un testo che
 * comincia con `=`, `+`, `-`, `@` (o tab, a capo) Excel lo eseguirebbe come
 * formula: un apostrofo davanti lo lascia testo. Vale per i campi scritti a
 * mano (intestatario di una libera, causale), non per numeri e date.
 */
function cellaCsv(valore: string): string {
  let testo = valore ?? '';
  if (/^[=+\-@\t\r]/.test(testo)) testo = `'${testo}`;
  return /[;"\r\n]/.test(testo) ? `"${testo.replace(/"/g, '""')}"` : testo;
}

function dataItaliana(iso: string): string {
  const [a, m, g] = iso.slice(0, 10).split('-');
  return `${g}/${m}/${a}`;
}

function toRiga(row: Record<string, unknown>): RigaArchivio {
  const dataDocumento = row.data_documento instanceof Date
    ? isoLocale(row.data_documento)
    : String(row.data_documento).slice(0, 10);
  return {
    id: row.id as string,
    anno: Number(row.anno),
    numero: Number(row.numero),
    data_documento: dataDocumento,
    intestatario: row.intestatario as string,
    causale: (row.causale as string) ?? '',
    // NUMERIC arriva come stringa dal driver.
    importo: Number(row.importo),
    nome_file: row.nome_file as string,
    created_at: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
  };
}

/** Una DATE di Postgres arriva come Date a mezzanotte locale: la si rilegge così. */
function isoLocale(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const gg = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${gg}`;
}

function oggi(): string {
  return isoLocale(new Date());
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
