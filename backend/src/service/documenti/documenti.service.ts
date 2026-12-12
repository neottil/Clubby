/**
 * Emissione e lettura delle ricevute.
 *
 * Questo file è l'unico dell'area che parla con il database **e** con il
 * generatore: numerazione, PDF e legame con le voci stanno in una transazione
 * sola, e o riescono tutti o non succede niente. È il motivo per cui l'area
 * non è un servizio a sé — spezzandola, quella garanzia andrebbe ricostruita
 * a mano proprio sulla parte che non può sbagliare.
 *
 * Non esistono bozze. Il numero si assegna alla **conferma**, non
 * all'anteprima: senza numeri prenotati non ci sono documenti a metà da
 * raccogliere, e la domanda "che fine fanno le bozze abbandonate" non si pone.
 */

import { query, withTransaction, type QueryFn } from '../../db/client.js';
import { limiteEOffset } from '../../util/paginazione.js';
import { dataValida } from '../../util/date.js';
import { arrotondaImporto } from '../../util/ricariche.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../middleware/auth.js';
import { getSocioById } from '../soci.service.js';
import { leggiImpostazioni } from '../impostazioni.service.js';
import {
  vociPerDocumento,
  segnaVociEmesse,
  type RiferimentoVoce,
  type RiferimentoVoceEmessa,
} from './voci.service.js';
import { prossimoNumero, numeroProvvisorio } from './numerazione.js';
import { generaDocumentoPdf, type DatiDocumento, type RigaDocumento } from './pdf.js';
import { percorsoLogo } from './logo.js';
import { anniAperti } from '../anni.service.js';
import { importoInLettere } from './lettere.js';

/** Riga dell'elenco: tutto tranne i byte, che pesano e non servono a una lista. */
export interface Documento {
  id: string;
  anno: number;
  numero: number;
  data_documento: string;
  /** Null per le ricevute libere (spec 013), intestate a chi non è socio. */
  socio_id: string | null;
  intestatario: string;
  causale: string;
  importo: number;
  importo_lettere: string;
  nome_file: string;
  emesso_da: string | null;
  created_at: string;
}

/** Ricevuta di un socio: le voci esistono già nel database, qui si indicano. */
export interface EmissioneSocio {
  socioId: string;
  causale: string;
  voci: RiferimentoVoce[];
}

/** Una riga di una ricevuta libera, come la scrive l'admin. */
export interface RigaLiberaInput {
  /** "YYYY-MM-DD"; omessa vale la data del documento. */
  data?: unknown;
  descrizione: unknown;
  importo: unknown;
}

/**
 * Ricevuta libera (spec 013): intestata a chi non è socio, con righe che non
 * esistono da nessuna parte prima dell'emissione — è l'admin a dichiararle.
 */
export interface EmissioneLibera {
  intestatario: string;
  causale: string;
  righe: RigaLiberaInput[];
}

export type EmissioneInput = EmissioneSocio | EmissioneLibera;

function eLibera(input: EmissioneInput): input is EmissioneLibera {
  return 'righe' in input;
}

export interface AnteprimaDocumento {
  pdf: Buffer;
  numeroProvvisorio: number;
  anno: number;
  importo: number;
  importoLettere: string;
  nomeFile: string;
}

/** Massimo di voci in un documento: oltre, la selezione è quasi certo un errore. */
const MAX_VOCI = 200;

/**
 * Massimo di righe in una ricevuta libera. Una ricevuta per un evento ne ha
 * poche: il limite c'è per non accettare un corpo arbitrario.
 */
const MAX_RIGHE_LIBERE = 50;

/**
 * Nome del file scaricato: anno prima del numero, così i file di un club
 * ordinati per nome escono nell'ordine in cui sono stati emessi. Solo cifre e
 * underscore, niente intestatario: il nome finisce sul disco di chi scarica, e
 * non c'è motivo di portarci dentro il nome di una persona.
 */
export function nomeFile(numero: number, anno: number): string {
  return `ricevuta_${anno}_${numero}.pdf`;
}

/** Oggi in "YYYY-MM-DD" ora locale: la data del documento è sempre oggi. */
function oggi(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const gg = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${gg}`;
}

/**
 * Raccoglie tutto ciò che serve al PDF, ricalcolando gli importi dal database.
 *
 * Condivisa fra anteprima ed emissione, così i due documenti non possono
 * divergere per una svista: l'unica differenza fra ciò che si vede e ciò che
 * si conferma è il numero.
 */
async function preparaDati(
  input: EmissioneInput,
  numero: number,
  q: QueryFn
): Promise<{ dati: DatiDocumento; importo: number; vociValide: number }> {
  const esito = await raccogliDati(input, numero, q);
  // Una ricevuta non può comprendere voci o righe di un anno chiuso (spec
  // 015): quell'anno è già stato chiuso con tutto registrato, e una ricevuta
  // nuova cambierebbe i suoi conti. Vale per l'anteprima come per l'emissione,
  // così l'admin lo scopre prima di confermare.
  await anniAperti(esito.dati.righe.map(r => r.data), q);
  return esito;
}

async function raccogliDati(
  input: EmissioneInput,
  numero: number,
  q: QueryFn
): Promise<{ dati: DatiDocumento; importo: number; vociValide: number }> {
  const causale = input.causale?.trim();
  if (!causale) throw new BadRequestError('La causale è obbligatoria');
  if (eLibera(input)) return preparaDatiLibera(input, causale, numero);
  if (!Array.isArray(input.voci) || input.voci.length === 0) {
    throw new BadRequestError('Seleziona almeno una voce da documentare');
  }
  if (input.voci.length > MAX_VOCI) {
    throw new BadRequestError(`Non si possono documentare più di ${MAX_VOCI} voci in una ricevuta`);
  }

  const socio = await getSocioById(input.socioId);
  const voci = await vociPerDocumento(input.socioId, input.voci, q);
  if (voci.length === 0) {
    throw new ConflictError('Nessuna delle voci selezionate è ancora da registrare');
  }

  const intestatario = `${socio.nome} ${socio.cognome}`.trim();
  const data = oggi();

  const righe: RigaDocumento[] = voci.map(v => ({
    data: String(v.data).slice(0, 10),
    descrizione: v.descrizione,
    importo: Number(v.importo),
  }));

  return componiDati({ numero, data, intestatario, causale, righe }, voci.length);
}

/**
 * Valida le righe di una ricevuta libera e le porta nella forma del PDF.
 *
 * Qui gli importi arrivano dal client, ed è l'unico punto dell'area in cui
 * succede: le righe libere non esistono altrove da cui ricalcolarle (spec 013).
 * Il **totale** invece resta del backend, che somma le righe.
 */
function righeLibere(righe: unknown, oggiIso: string): RigaDocumento[] {
  if (!Array.isArray(righe) || righe.length === 0) {
    throw new BadRequestError('Serve almeno una riga');
  }
  if (righe.length > MAX_RIGHE_LIBERE) {
    throw new BadRequestError(`Una ricevuta libera ha al massimo ${MAX_RIGHE_LIBERE} righe`);
  }
  return righe.map((r: RigaLiberaInput, i) => {
    const n = i + 1;
    const descrizione = typeof r?.descrizione === 'string' ? r.descrizione.trim() : '';
    if (!descrizione) throw new BadRequestError(`Riga ${n}: la descrizione è obbligatoria`);

    const importo = Number(r.importo);
    if (r.importo === null || r.importo === '' || typeof r.importo === 'boolean'
        || !Number.isFinite(importo) || arrotondaImporto(importo) <= 0) {
      throw new BadRequestError(`Riga ${n}: l'importo deve essere positivo`);
    }

    let data = oggiIso;
    if (r.data !== undefined && r.data !== null && r.data !== '') {
      if (!dataValida(r.data)) {
        throw new BadRequestError(`Riga ${n}: la data deve essere valida, nel formato YYYY-MM-DD`);
      }
      // Confronto fra stringhe ISO: stesso formato, quindi stesso ordine.
      if (r.data > oggiIso) throw new BadRequestError(`Riga ${n}: la data non può essere futura`);
      data = r.data;
    }
    return { data, descrizione, importo: arrotondaImporto(importo) };
  });
}

function preparaDatiLibera(
  input: EmissioneLibera,
  causale: string,
  numero: number
): Promise<{ dati: DatiDocumento; importo: number; vociValide: number }> {
  const intestatario = typeof input.intestatario === 'string' ? input.intestatario.trim() : '';
  if (!intestatario) throw new BadRequestError('L\'intestatario è obbligatorio');

  const data = oggi();
  const righe = righeLibere(input.righe, data);
  return componiDati({ numero, data, intestatario, causale, righe }, righe.length);
}

/**
 * La parte comune ai due tipi di ricevuta: totale, importo in lettere e i
 * testi del club. Intestazione, piè di pagina e logo sono gli stessi per
 * tutte: è lo stesso documento dell'associazione (spec 013).
 */
async function componiDati(
  base: { numero: number; data: string; intestatario: string; causale: string; righe: RigaDocumento[] },
  vociValide: number
): Promise<{ dati: DatiDocumento; importo: number; vociValide: number }> {
  const impostazioni = await leggiImpostazioni();
  // Arrotondato al centesimo: la somma di più NUMERIC letti come float
  // potrebbe altrimenti dare 160.00000000000003, che finirebbe in lettere.
  const importo = Math.round(base.righe.reduce((t, r) => t + r.importo, 0) * 100) / 100;

  return {
    importo,
    vociValide,
    dati: {
      ...base,
      anno: Number(base.data.slice(0, 4)),
      importo,
      importoLettere: importoInLettere(importo),
      intestazione: impostazioni.ricevuta_intestazione,
      piePagina: impostazioni.ricevuta_pie_pagina,
      logo: percorsoLogo(),
    },
  };
}

/**
 * Genera il PDF che l'admin vede prima di confermare. **Non scrive niente.**
 *
 * Il numero mostrato è provvisorio: fra l'anteprima e la conferma un altro
 * admin può emettere. Per questo il documento definitivo viene rigenerato, e
 * non si conservano questi byte.
 */
export async function anteprimaDocumento(input: EmissioneInput): Promise<AnteprimaDocumento> {
  const anno = Number(oggi().slice(0, 4));
  const numero = await numeroProvvisorio(anno, query);
  const { dati, importo } = await preparaDati(input, numero, query);

  return {
    pdf: await generaDocumentoPdf(dati),
    numeroProvvisorio: numero,
    anno: dati.anno,
    importo,
    importoLettere: dati.importoLettere,
    nomeFile: nomeFile(numero, dati.anno),
  };
}

/**
 * Emette il documento: numero definitivo, PDF, riga e legame con le voci, in
 * un'unica transazione.
 *
 * Il PDF si genera **dentro** la transazione perché contiene il numero. Le
 * emissioni simultanee si mettono quindi in fila per qualche decina di
 * millisecondi sul lock del contatore: con qualche ricevuta al giorno non è
 * misurabile, e in cambio la numerazione è corretta per costruzione.
 */
export async function emettiDocumento(
  input: EmissioneInput,
  emessoDa: string
): Promise<{ documento: Documento; pdf: Buffer }> {
  return withTransaction(async q => {
    const anno = Number(oggi().slice(0, 4));
    const numero = await prossimoNumero(anno, q);
    const { dati, importo, vociValide } = await preparaDati(input, numero, q);

    // Se fra l'anteprima e la conferma qualcuno ha registrato una delle voci,
    // l'importo non è più quello visto a schermo: si annulla tutto e si
    // chiede di rifare la selezione, invece di emettere un documento diverso
    // da quello approvato. Le righe libere nascono qui: non c'è niente che
    // possa essere cambiato nel frattempo.
    if (!eLibera(input) && vociValide !== input.voci.length) {
      throw new ConflictError(
        'Alcune delle voci selezionate sono già finite in una ricevuta nel frattempo. Ricarica l\'elenco e rifai la selezione.'
      );
    }

    const pdf = await generaDocumentoPdf(dati);
    const file = nomeFile(numero, anno);

    const inserito = await q(
      `INSERT INTO documento
         (anno, numero, data_documento, socio_id, intestatario, causale,
          importo, importo_lettere, nome_file, contenuto, emesso_da)
       VALUES
         (:anno, :numero, CAST(:data AS DATE), :socioId, :intestatario, :causale,
          :importo, :importoLettere, :nomeFile, :contenuto, :emessoDa)
       RETURNING id, anno, numero, data_documento, socio_id, intestatario,
                 causale, importo, importo_lettere, nome_file, emesso_da, created_at`,
      {
        anno,
        numero,
        data: dati.data,
        socioId: eLibera(input) ? null : input.socioId,
        intestatario: dati.intestatario,
        causale: dati.causale,
        importo,
        importoLettere: dati.importoLettere,
        nomeFile: file,
        contenuto: pdf,
        emessoDa,
      }
    );

    const documento = toDocumento(inserito.rows[0]);

    // Le righe libere si scrivono adesso, e si legano alla ricevuta come ogni
    // altra voce: un solo percorso documento → documento_emesso_voce → origine.
    const voci = eLibera(input)
      ? await scriviVociLibere(dati.righe, q)
      : input.voci;

    const esito = await segnaVociEmesse(voci, documento.id, q);
    // Seconda rete: fra il controllo sopra e questa INSERT un'altra
    // transazione potrebbe aver marcato le stesse voci. L'indice unico la
    // ferma, e qui ce ne accorgiamo prima di confermare.
    if (esito.emesse !== esito.richieste) {
      throw new ConflictError(
        'Alcune delle voci selezionate sono già finite in una ricevuta nel frattempo. Ricarica l\'elenco e rifai la selezione.'
      );
    }

    return { documento, pdf };
  });
}

/**
 * Scrive le righe di una ricevuta libera e ne restituisce i riferimenti, nello
 * stesso ordine. `WITH ORDINALITY` numera le righe come arrivano: è la
 * `posizione`, che il PDF ripete.
 */
async function scriviVociLibere(
  righe: RigaDocumento[],
  q: QueryFn
): Promise<RiferimentoVoceEmessa[]> {
  const result = await q(
    `INSERT INTO ricevuta_voce_libera (posizione, data, descrizione, importo)
     SELECT r.posizione, CAST(r.data AS DATE), r.descrizione, CAST(r.importo AS NUMERIC)
       FROM UNNEST(CAST(:date AS TEXT[]), CAST(:descrizioni AS TEXT[]), CAST(:importi AS TEXT[]))
            WITH ORDINALITY AS r(data, descrizione, importo, posizione)
     RETURNING id, posizione`,
    {
      date: righe.map(r => r.data),
      descrizioni: righe.map(r => r.descrizione),
      importi: righe.map(r => String(r.importo)),
    }
  );
  return result.rows
    .sort((a, b) => Number(a.posizione) - Number(b.posizione))
    .map(r => ({ tipo: 'libera' as const, id: r.id as string }));
}

export interface ListDocumentiOptions {
  socioId?: string;
  /** Estremi inclusi, "YYYY-MM-DD". */
  da?: string;
  a?: string;
  /**
   * Anno di numerazione (spec 015). Sulla colonna `anno` e non sulla data: usa
   * l'indice unico (anno, numero), nello stesso ordine dell'elenco.
   */
  anno?: number;
  limit?: number;
  offset?: number;
}

/** L'ultimo tentativo di invio per email di una ricevuta (spec 017). */
export interface UltimoInvio {
  inviato_il: string;
  destinatario: string;
  esito: 'inviato' | 'errore';
  errore: string | null;
  /** `email` o `push` (spec 019). */
  canale: 'email' | 'push';
  /** Per una notifica: i dispositivi che l'hanno accettata. */
  dispositivi: number | null;
}

export interface RigaElencoDocumenti extends Documento {
  /** `nome` e `cognome` del socio; null per le ricevute libere. */
  nome: string | null;
  cognome: string | null;
  /** Null se la ricevuta non è mai stata inviata. */
  ultimo_invio: UltimoInvio | null;
  /**
   * L'indirizzo che un invio senza destinatario userebbe: l'email ATTUALE
   * della scheda socio, o per una libera l'ultimo usato. Null se non ce n'è
   * uno: l'invio multiplo salta queste ricevute, quello singolo lo chiede.
   */
  email_proposta: string | null;
  /**
   * Il canale che un invio senza `canale` userebbe adesso (spec 019): `push`
   * per un socio che ha scelto la notifica e ha un account collegato. Al
   * frontend serve solo a non chiedere un indirizzo dove non serve.
   */
  canale_invio: 'email' | 'push';
}

export interface PaginaDocumenti {
  rows: RigaElencoDocumenti[];
  total: number;
}

export async function listDocumenti(options: ListDocumentiOptions = {}): Promise<PaginaDocumenti> {
  const { limit, offset } = limiteEOffset(options);

  const where: string[] = [];
  const params: Record<string, unknown> = { limit, offset };
  if (options.socioId) {
    where.push('d.socio_id = :socioId');
    params.socioId = options.socioId;
  }
  if (options.da) {
    where.push('d.data_documento >= CAST(:da AS DATE)');
    params.da = options.da;
  }
  if (options.a) {
    where.push('d.data_documento <= CAST(:a AS DATE)');
    params.a = options.a;
  }
  if (options.anno !== undefined) {
    where.push('d.anno = :anno');
    params.anno = options.anno;
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  // `contenuto` volutamente fuori dalla SELECT: un elenco di venticinque righe
  // trascinerebbe altrettanti PDF per mostrare cinque colonne di testo.
  const result = await query(
    `SELECT d.id, d.anno, d.numero, d.data_documento, d.socio_id, d.intestatario,
            d.causale, d.importo, d.importo_lettere, d.nome_file, d.emesso_da,
            d.created_at, s.nome, s.cognome, s.email AS email_socio,
            CASE WHEN s.invio_ricevute = 'push' AND s.id_viewer IS NOT NULL
                 THEN 'push' ELSE 'email' END AS canale_invio,
            ui.created_at AS invio_il, ui.destinatario AS invio_destinatario,
            ui.esito AS invio_esito, ui.errore AS invio_errore,
            ui.canale AS invio_canale, ui.dispositivi AS invio_dispositivi,
            COUNT(*) OVER() AS total_count
       FROM documento d
       -- LEFT: le ricevute libere (spec 013) non hanno un socio, e con una
       -- JOIN semplice sparirebbero dall'elenco. Il filtro per socio le
       -- esclude comunque, perché NULL non è uguale a nessun id.
       LEFT JOIN socio s ON s.id = d.socio_id
       -- L'ultimo tentativo di invio (spec 017): conta quello, non "almeno
       -- uno riuscito", perché un invio fallito dopo uno andato a buon fine è
       -- ciò su cui l'admin deve agire. Una riga per ricevuta, dall'indice
       -- (documento_id, created_at DESC).
       LEFT JOIN LATERAL (
         SELECT di.created_at, di.destinatario, di.esito, di.errore, di.canale, di.dispositivi
           FROM documento_invio di
          WHERE di.documento_id = d.id
          ORDER BY di.created_at DESC
          LIMIT 1
       ) ui ON true
       ${whereSql}
      ORDER BY d.anno DESC, d.numero DESC
      LIMIT :limit OFFSET :offset`,
    params
  );

  const total = result.rows.length > 0 ? Number(result.rows[0].total_count) : 0;
  const rows = result.rows.map((row): RigaElencoDocumenti => {
    const {
      total_count: _n, nome, cognome, email_socio, canale_invio,
      invio_il, invio_destinatario, invio_esito, invio_errore,
      invio_canale, invio_dispositivi,
      ...documento
    } = row as Record<string, unknown>;
    const ultimoInvio: UltimoInvio | null = invio_il
      ? {
          inviato_il: invio_il as string,
          destinatario: invio_destinatario as string,
          esito: invio_esito as UltimoInvio['esito'],
          errore: (invio_errore as string) ?? null,
          canale: (invio_canale as UltimoInvio['canale']) ?? 'email',
          dispositivi: invio_dispositivi === null || invio_dispositivi === undefined ? null : Number(invio_dispositivi),
        }
      : null;
    const emailSocio = typeof email_socio === 'string' && email_socio.trim() ? email_socio.trim() : null;
    return {
      ...toDocumento(documento),
      nome: (nome as string) ?? null,
      cognome: (cognome as string) ?? null,
      ultimo_invio: ultimoInvio,
      email_proposta: documento.socio_id
        ? emailSocio
        : (ultimoInvio?.canale === 'email' ? ultimoInvio.destinatario : null),
      canale_invio: canale_invio as RigaElencoDocumenti['canale_invio'],
    };
  });

  return { rows, total };
}

/** Il documento con i suoi byte: è la sola lettura che li carica. */
export async function getDocumentoConPdf(
  id: string
): Promise<{ documento: Documento; pdf: Buffer }> {
  const result = await query(`SELECT * FROM documento WHERE id = :id`, { id });
  if (result.rows.length === 0) {
    throw new NotFoundError('Ricevuta non trovata');
  }
  const { contenuto, ...resto } = result.rows[0] as Record<string, unknown>;
  return { documento: toDocumento(resto), pdf: contenuto as Buffer };
}

function toDocumento(row: Record<string, unknown>): Documento {
  return {
    id: row.id as string,
    anno: Number(row.anno),
    numero: Number(row.numero),
    // NUMERIC arriva come stringa dal driver: senza Number, il frontend
    // riceverebbe "160.00" e lo stamperebbe come testo.
    importo: Number(row.importo),
    data_documento: String(row.data_documento).slice(0, 10),
    socio_id: (row.socio_id as string) ?? null,
    intestatario: row.intestatario as string,
    causale: row.causale as string,
    importo_lettere: row.importo_lettere as string,
    nome_file: row.nome_file as string,
    emesso_da: (row.emesso_da as string) ?? null,
    created_at: row.created_at as string,
  };
}
