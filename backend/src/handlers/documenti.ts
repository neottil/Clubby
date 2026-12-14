/**
 * Handler: /api/documenti — voci da registrare ed emissione delle ricevute.
 *
 * Tutto riservato all'admin, con **una sola eccezione**: il download di una
 * ricevuta, che spetta anche al socio intestatario. Serve alla colonna nei
 * suoi movimenti, che senza sarebbe un'icona che non apre niente.
 */

import {
  type RequestEvent,
  type ResponseResult,
  getAuthContext,
  requireAdmin,
  ForbiddenError,
  NotFoundError,
  BadRequestError,
} from '../middleware/auth.js';
import { ok, created, errorResponse } from '../middleware/response.js';
import {
  listVoci,
  type RiferimentoVoce,
  type TipoVoce,
} from '../service/documenti/voci.service.js';
import {
  anteprimaDocumento,
  emettiDocumento,
  listDocumenti,
  getDocumentoConPdf,
  type EmissioneInput,
} from '../service/documenti/documenti.service.js';
import {
  inviaRicevuta,
  inviaDopoEmissione,
  pianoPerEmissione,
  invioPossibile,
} from '../service/documenti/invio.service.js';
import {
  preparaArchivio,
  MAX_ARCHIVIO_IDS,
  type CriterioArchivio,
} from '../service/documenti/archivio.js';
import { getSocioByViewerId } from '../service/soci.service.js';
import { corpoJson } from '../util/corpo.js';
import { intParam } from '../util/paginazione.js';
import { leggiAnno } from '../util/anno.js';

const TIPI_VOCE: TipoVoce[] = ['ricarica', 'tesseramento', 'incontro'];

/** Risposta con un PDF allegato: base64 in uscita, byte sul filo. */
function pdfResponse(pdf: Buffer, nomeFile: string): ResponseResult {
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/pdf',
      // `inline`: il browser lo apre nel visualizzatore invece di scaricarlo
      // di nascosto. Il download esplicito lo fa il frontend, che ha già il
      // blob e può dargli il nome che vuole.
      'Content-Disposition': `inline; filename="${nomeFile}"`,
    },
    body: pdf.toString('base64'),
    isBase64Encoded: true,
  };
}

/** Valida e normalizza `voci: [{tipo, id}]` dal corpo della richiesta. */
function leggiVoci(body: Record<string, unknown>): RiferimentoVoce[] {
  const voci = body.voci;
  if (!Array.isArray(voci) || voci.length === 0) {
    throw new BadRequestError('voci è obbligatorio e deve contenerne almeno una');
  }
  // Il controllo è puntuale perché la coppia (tipo, id) è ciò che identifica
  // una voce: un tipo sbagliato non punterebbe a niente, e la riga scritta
  // resterebbe invisibile invece di dare errore.
  const valide = voci.every((v: unknown) => {
    const voce = v as Partial<RiferimentoVoce>;
    return !!voce && typeof voce.id === 'string' && voce.id.length > 0
      && typeof voce.tipo === 'string' && TIPI_VOCE.includes(voce.tipo as TipoVoce);
  });
  if (!valide) {
    throw new BadRequestError(`ogni voce deve avere un id e un tipo fra ${TIPI_VOCE.join(', ')}`);
  }
  return voci as RiferimentoVoce[];
}

/**
 * Il corpo di `POST /api/documenti/archivio` (spec 021): le ricevute indicate
 * (`ids`) oppure un periodo (`anno`, `mese` facoltativo, `socio_id`
 * facoltativo). Mescolare le due forme è un 400, come nell'emissione.
 */
function leggiCriterioArchivio(body: Record<string, unknown>): CriterioArchivio {
  const conIds = body.ids !== undefined;
  const conPeriodo = body.anno !== undefined || body.mese !== undefined || body.socio_id !== undefined;
  if (conIds && conPeriodo) {
    throw new BadRequestError('Indica le ricevute (ids) oppure un periodo (anno, mese, socio_id), non entrambi');
  }
  if (conIds) {
    const ids = body.ids;
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every(id => typeof id === 'string' && id.length > 0)) {
      throw new BadRequestError('ids deve essere un elenco non vuoto di id di ricevute');
    }
    if (ids.length > MAX_ARCHIVIO_IDS) {
      throw new BadRequestError(`Al massimo ${MAX_ARCHIVIO_IDS} ricevute per volta: per di più, scarica per periodo`);
    }
    return { ids: ids as string[] };
  }
  if (body.anno === undefined) {
    throw new BadRequestError('Indica le ricevute (ids) oppure un anno');
  }
  if (typeof body.anno !== 'number' || !Number.isInteger(body.anno)) {
    throw new BadRequestError('anno deve essere un numero intero');
  }
  const anno = leggiAnno(String(body.anno)) as number;
  let mese: number | undefined;
  if (body.mese !== undefined) {
    if (typeof body.mese !== 'number' || !Number.isInteger(body.mese) || body.mese < 1 || body.mese > 12) {
      throw new BadRequestError('mese deve essere un numero da 1 a 12');
    }
    mese = body.mese;
  }
  let socioId: string | undefined;
  if (body.socio_id !== undefined) {
    if (typeof body.socio_id !== 'string' || !body.socio_id) {
      throw new BadRequestError('socio_id deve essere l\'id di un socio');
    }
    socioId = body.socio_id;
  }
  return { anno, mese, socioId };
}

/**
 * Il corpo di anteprima ed emissione, in uno dei due formati: di un socio
 * (`socio_id` + `voci`) o libero (`intestatario` + `righe`, spec 013).
 *
 * Mescolarli è un 400 e non una precedenza silenziosa: chi manda entrambi ha
 * sbagliato qualcosa, e scegliere per lui emetterebbe un documento che non si
 * annulla.
 */
function leggiEmissione(body: Record<string, unknown>): EmissioneInput {
  const causale = String(body.causale ?? '');
  const diSocio = body.socio_id !== undefined || body.voci !== undefined;
  const libera = body.intestatario !== undefined || body.righe !== undefined;

  if (diSocio && libera) {
    throw new BadRequestError(
      'Una ricevuta è di un socio (socio_id e voci) oppure libera (intestatario e righe), non entrambe'
    );
  }
  if (libera) {
    if (typeof body.intestatario !== 'string') {
      throw new BadRequestError('intestatario è obbligatorio');
    }
    if (!Array.isArray(body.righe)) {
      throw new BadRequestError('righe è obbligatorio e deve essere un elenco');
    }
    return { intestatario: body.intestatario, causale, righe: body.righe };
  }
  if (typeof body.socio_id !== 'string' || !body.socio_id) {
    throw new BadRequestError('socio_id è obbligatorio, oppure intestatario e righe per una ricevuta libera');
  }
  return { socioId: body.socio_id, causale, voci: leggiVoci(body) };
}

export const handler = async (
  event: RequestEvent
): Promise<ResponseResult> => {
  try {
    const auth = getAuthContext(event);
    const metodo = event.requestContext.http.method;
    const percorso = event.requestContext.http.path;
    const id = event.pathParameters?.id;

    // -----------------------------------------------------------
    // GET /api/documenti/:id — il PDF conservato
    //
    // L'UNICA rotta dell'area aperta oltre l'admin. Il controllo non è "sei un
    // socio" ma "sei IL socio": si confronta documento.socio_id con la scheda
    // di chi chiama. Un socio che prova l'id della ricevuta di un altro
    // riceve 403. Una ricevuta libera ha socio_id NULL, che non coincide con
    // nessuna scheda: la riapre solo l'admin (spec 013).
    // -----------------------------------------------------------
    if (metodo === 'GET' && id) {
      const { documento, pdf } = await getDocumentoConPdf(id);
      if (!auth.isAdmin) {
        const socio = await getSocioByViewerId(auth.userId);
        if (!socio || socio.id !== documento.socio_id) {
          throw new ForbiddenError('Questa ricevuta non è intestata a te');
        }
      }
      return pdfResponse(pdf, documento.nome_file);
    }

    // Da qui in giù è tutto riservato agli amministratori.
    requireAdmin(auth);

    // -----------------------------------------------------------
    // GET /api/documenti/voci — le voci ancora da documentare
    // -----------------------------------------------------------
    if (metodo === 'GET' && percorso.endsWith('/voci')) {
      const qs = event.queryStringParameters;
      const options = {
        socioId: qs?.socio_id,
        da: qs?.da,
        a: qs?.a,
        anno: leggiAnno(qs?.anno),
        // Solo il valore esatto "1", come per gli altri interruttori di
        // elenco: un parametro scritto in altro modo non deve cambiare ciò
        // che si vede senza che nessuno l'abbia chiesto.
        includiEmesse: qs?.includi_emesse === '1',
        // Sospesi degli anni precedenti in testa (spec 015, R7-bis).
        sospesiInTesta: qs?.sospesi_in_testa === '1',
        limit: intParam(qs?.limit),
        offset: intParam(qs?.offset),
      };
      const { rows, total, totaleImporto } = await listVoci(options);
      return ok({
        data: rows,
        total,
        totale_importo: totaleImporto,
        limit: options.limit ?? rows.length,
        offset: options.offset ?? 0,
      });
    }

    // -----------------------------------------------------------
    // POST /api/documenti/archivio — zip delle ricevute (spec 021)
    //
    // Body: { ids } oppure { anno, mese?, socio_id? }. Risponde con lo zip,
    // scritto man mano: i PDF conservati più elenco.csv. Tutti i controlli
    // (400, 404) avvengono prima del primo byte.
    // -----------------------------------------------------------
    if (percorso.endsWith('/archivio')) {
      if (metodo !== 'POST') throw new NotFoundError('Route non trovata');
      const { nomeFile, contenuto } = await preparaArchivio(leggiCriterioArchivio(corpoJson(event)));
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${nomeFile}"`,
          // Il frontend legge il nome del file da qui: in CORS l'header si
          // vede solo se è esposto.
          'Access-Control-Expose-Headers': 'Content-Disposition',
        },
        stream: contenuto,
      };
    }

    // -----------------------------------------------------------
    // POST /api/documenti/:id/invio — manda la ricevuta (spec 017, 019)
    //
    // Body: { destinatario?, canale? }. Il canale lo decide la scelta del
    // socio: notifica ai suoi dispositivi o email. `canale: "email"` è la
    // scelta dell'admin dopo una notifica non consegnata (spec 019, S3).
    // Per email, senza destinatario, l'email della scheda socio o, per una
    // libera, l'ultimo indirizzo usato. 409 se la casella non è pronta, 502
    // se il server di posta o i servizi push rifiutano (e il tentativo resta
    // registrato).
    // -----------------------------------------------------------
    if (metodo === 'POST' && id && percorso.endsWith('/invio')) {
      const body = corpoJson(event);
      return ok(await inviaRicevuta(id, body.destinatario, auth.userId, body.canale));
    }

    // -----------------------------------------------------------
    // POST /api/documenti/anteprima — genera il PDF senza scrivere niente
    // -----------------------------------------------------------
    if (metodo === 'POST' && percorso.endsWith('/anteprima')) {
      const input = leggiEmissione(corpoJson(event));
      const anteprima = await anteprimaDocumento(input);
      // Se offrire "Crea e invia" e se chiedere l'indirizzo (spec 019, R19):
      // senza il canale, che all'admin non serve.
      const invio = await invioPossibile('socioId' in input ? input.socioId : null);
      // JSON e non il PDF grezzo: all'anteprima servono anche il numero
      // provvisorio e l'importo in lettere, che il frontend mostra accanto
      // al documento prima della conferma.
      return ok({
        pdf_base64: anteprima.pdf.toString('base64'),
        numero_provvisorio: anteprima.numeroProvvisorio,
        anno: anteprima.anno,
        importo: anteprima.importo,
        importo_lettere: anteprima.importoLettere,
        nome_file: anteprima.nomeFile,
        invio,
      });
    }

    // -----------------------------------------------------------
    // GET /api/documenti — elenco delle ricevute emesse
    // -----------------------------------------------------------
    if (metodo === 'GET') {
      const qs = event.queryStringParameters;
      const options = {
        socioId: qs?.socio_id,
        da: qs?.da,
        a: qs?.a,
        anno: leggiAnno(qs?.anno),
        limit: intParam(qs?.limit),
        offset: intParam(qs?.offset),
      };
      const { rows, total } = await listDocumenti(options);
      return ok({
        data: rows,
        total,
        limit: options.limit ?? rows.length,
        offset: options.offset ?? 0,
      });
    }

    // -----------------------------------------------------------
    // POST /api/documenti — emissione definitiva
    // -----------------------------------------------------------
    // Con `invia_email: true` ("Crea e invia", spec 017) la ricevuta parte
    // subito dopo l'emissione: come notifica se è la scelta del socio (spec
    // 019), altrimenti per email all'indirizzo `email` o a quello della
    // scheda socio. L'indirizzo si risolve PRIMA di emettere: senza, 400 e
    // nessuna ricevuta. Un invio non riuscito invece non tocca l'emissione,
    // e torna come esito in `invio`.
    if (metodo === 'POST') {
      const body = corpoJson(event);
      const input = leggiEmissione(body);
      const daInviare = body.invia_email === true;
      const piano = daInviare
        ? await pianoPerEmissione('socioId' in input ? input.socioId : null, body.email)
        : null;
      const { documento, pdf } = await emettiDocumento(input, auth.userId);
      const invio = piano ? await inviaDopoEmissione(documento, pdf, piano, auth.userId) : null;
      return created({
        invio,
        id: documento.id,
        anno: documento.anno,
        numero: documento.numero,
        data_documento: documento.data_documento,
        importo: documento.importo,
        importo_lettere: documento.importo_lettere,
        nome_file: documento.nome_file,
        pdf_base64: pdf.toString('base64'),
      });
    }

    return errorResponse(new NotFoundError('Route non trovata'));
  } catch (error) {
    return errorResponse(error);
  }
};
