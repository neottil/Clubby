import { query, withTransaction } from '../db/client.js';
import { slotFuturiDelSocio, togliSocioDagliSlotPassati } from './calendario/slot.service.js';
import { NotFoundError, BadRequestError } from '../middleware/auth.js';
import { limiteEOffset, direzione } from '../util/paginazione.js';
import { condizioniRicerca } from '../util/ricerca.js';
import { normalizzaTelefono, telefonoDaRicerca } from '../util/telefono.js';

export interface Socio {
  id: string;
  nome: string;
  cognome: string;
  email: string | null;
  telefono: string | null;
  data_iscrizione: string;
  id_viewer: string | null;
  note: string | null;
  /** Come il socio vuole ricevere le ricevute (spec 019); default 'email'. */
  invio_ricevute?: 'email' | 'push';
  created_at: string;
  updated_at: string;
  /** Solo nell'elenco paginato dell'admin, a modulo tesseramento attivo. */
  numero_tessera?: string | null;
}

export interface CreateSocioInput {
  nome: string;
  cognome: string;
  email?: string;
  telefono?: string;
  data_iscrizione?: string;
  note?: string;
}

export interface UpdateSocioInput {
  nome?: string;
  cognome?: string;
  email?: string;
  telefono?: string;
  note?: string;
}

function toSocio(row: unknown): Socio {
  return row as Socio;
}

export async function listSoci(): Promise<Socio[]> {
  const result = await query(
    `SELECT * FROM socio ORDER BY cognome, nome`
  );
  return result.rows.map(toSocio);
}

/** Socio ridotto al minimo per nominarlo e sceglierlo in un menu. */
export interface SocioRidotto {
  id: string;
  nome: string;
  cognome: string;
}

/**
 * Elenco dei soci senza i dati personali: nominativo e nient'altro.
 *
 * È ciò che vede un istruttore, che ha bisogno di scegliere il socio quando
 * registra un incontro ma non di conoscerne recapiti, data di iscrizione o
 * note. La riduzione è fatta in SQL e non filtrando l'oggetto dopo: i campi
 * esclusi non escono nemmeno dal database.
 */
export async function listSociRidotto(): Promise<SocioRidotto[]> {
  const result = await query(
    `SELECT id, nome, cognome FROM socio ORDER BY cognome, nome`
  );
  return result.rows as unknown as SocioRidotto[];
}

export interface ListSociOptions {
  /** Ricerca parola per parola; sui soli nominativi se `ridotto`. */
  q?: string;
  sort?: string;
  dir?: string;
  limit?: number;
  offset?: number;
  /** Solo le schede non collegate ad alcun account. */
  senzaAccount?: boolean;
  /** Solo id e nominativo, per chi non deve vedere l'anagrafica (istruttore). */
  ridotto?: boolean;
  /**
   * Aggiunge il numero di tessera corrente, cercabile e ordinabile. Lo decide
   * il chiamante, a modulo tesseramento attivo: spento, il campo non compare.
   */
  conTessera?: boolean;
}

/**
 * Colonne ordinabili. Whitelist e non testo del client: ORDER BY non è
 * parametrizzabile e finisce concatenato nella query (vedi incontri.service).
 * L'id in coda rende l'ordine stabile fra una pagina e l'altra anche a
 * parità di valori.
 */
const ORDINAMENTO_SOCI: Record<string, string[]> = {
  cognome:         ['cognome', 'nome'],
  nome:            ['nome', 'cognome'],
  email:           ['email'],
  telefono:        ['telefono'],
  data_iscrizione: ['data_iscrizione'],
};

/** Elenco paginato dei soci, filtrato e ordinato dal database. */
export async function listSociPaginati(
  options: ListSociOptions = {}
): Promise<{ rows: (Socio | SocioRidotto)[]; total: number }> {
  const { limit, offset } = limiteEOffset(options);
  const params: Record<string, unknown> = { limit, offset };

  // L'istruttore cerca e ordina solo sul nominativo: sui campi che non vede
  // una ricerca rivelerebbe comunque qualcosa (chi ha quell'email).
  const conTessera = !!options.conTessera && !options.ridotto;
  const colonneRicerca = options.ridotto ? ['cognome', 'nome'] : ['cognome', 'nome', 'email', 'telefono'];
  if (conTessera) colonneRicerca.push('numero_tessera');
  const where = condizioniRicerca(options.q, colonneRicerca, params);
  // Una ricerca di sole cifre è (anche) un numero di telefono (spec 021):
  // senza spazi, come è salvato, e in qualunque punto, perché un numero non
  // ha parole e chi ricorda le ultime cifre deve trovarlo. In OR con la
  // ricerca per parole, che con le cifre trova ancora il numero di tessera.
  const telefono = options.ridotto ? null : telefonoDaRicerca(options.q);
  if (telefono && where.length > 0) {
    params.telefonoCercato = telefono;
    const perParole = where.splice(0).join(' AND ');
    where.push(`(strpos(telefono, :telefonoCercato) > 0 OR (${perParole}))`);
  }
  if (options.senzaAccount) where.push('id_viewer IS NULL');

  const chiave = options.ridotto && !['cognome', 'nome'].includes(options.sort ?? '') ? 'cognome' : options.sort ?? 'cognome';
  const colonne = (conTessera && chiave === 'numero_tessera' ? ['numero_tessera'] : ORDINAMENTO_SOCI[chiave]) ?? ORDINAMENTO_SOCI.cognome;
  const dir = direzione(options.dir);
  const orderBy = [...colonne.map(c => `${c} ${dir} NULLS LAST`), 'id'].join(', ');

  // Il numero corrente è quello del tesseramento più recente, anche se non ne
  // ha uno (spec 007): è l'unico su cui l'admin può ancora correggerlo.
  // Sottoquery e non giuntura diretta, così filtri e ordinamento restano
  // scritti sui nomi di colonna come per gli altri campi.
  const origine = conTessera
    ? `(SELECT s.*, ultimo.numero_tessera
          FROM socio s
          LEFT JOIN LATERAL (
            SELECT numero_tessera FROM tesseramento t
             WHERE t.socio_id = s.id
             ORDER BY scadenza DESC, created_at DESC
             LIMIT 1
          ) ultimo ON TRUE) socio`
    : 'socio';

  const result = await query(
    `SELECT ${options.ridotto ? 'id, nome, cognome' : '*'}, COUNT(*) OVER() AS total_count
     FROM ${origine}
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY ${orderBy}
     LIMIT :limit OFFSET :offset`,
    params
  );

  const total = result.rows.length > 0 ? Number(result.rows[0].total_count) : 0;
  const rows = result.rows.map(row => {
    const { total_count: _n, ...socio } = row as Record<string, unknown>;
    return socio as unknown as Socio | SocioRidotto;
  });
  return { rows, total };
}

export async function getSocioById(id: string): Promise<Socio> {
  const result = await query(
    `SELECT * FROM socio WHERE id = :id`,
    { id }
  );
  if (result.rows.length === 0) {
    throw new NotFoundError(`Socio con id ${id} non trovato`);
  }
  return toSocio(result.rows[0]);
}

export async function getSocioByViewerId(viewerId: string): Promise<Socio | null> {
  const result = await query(
    `SELECT * FROM socio WHERE id_viewer = :viewerId`,
    { viewerId }
  );
  return result.rows.length > 0 ? toSocio(result.rows[0]) : null;
}

/** L'account a cui collegare un socio: di suo possiede solo le credenziali. */
export interface Account {
  id: string;
  email: string;
}

/**
 * Collega un account a un socio, copiando sul socio l'email dell'account.
 *
 * L'email è l'unico dato anagrafico che l'authorizer possiede, ed è quello con
 * cui la persona accede: da qui in poi identifica il socio, e diventa non
 * modificabile finché il collegamento resta (vedi updateSocio). Nome, cognome
 * e telefono restano invece del socio, che ne è l'unica fonte, e continuano a
 * essere correggibili da un admin.
 */
export async function collegaSocioAdAccount(
  socioId: string,
  account: Account
): Promise<Socio> {
  const giaCollegato = await getSocioByViewerId(account.id);
  if (giaCollegato && giaCollegato.id !== socioId) {
    throw new BadRequestError(
      `L'account è già collegato al socio ${giaCollegato.cognome} ${giaCollegato.nome}. ` +
      `Rimuovi prima quell'associazione.`
    );
  }

  const result = await query(
    `UPDATE socio SET id_viewer = :viewerId, email = :email
     WHERE id = :id
     RETURNING *`,
    { id: socioId, viewerId: account.id, email: account.email }
  );

  if (result.rows.length === 0) {
    throw new NotFoundError(`Socio con id ${socioId} non trovato`);
  }

  return toSocio(result.rows[0]);
}

/**
 * Soci collegati a un account, indicizzati per id dell'account.
 *
 * È il ponte fra i due database: gli account stanno nell'authorizer e non
 * hanno un nominativo, che vive qui. Chi deve mostrare "chi è" un account
 * passa da qui invece di chiederlo all'authorizer, che non lo saprebbe.
 *
 * Legge tutti i soci collegati in una volta: sono tanti quanti gli account
 * registrati — decine, in un'associazione — e una query per riga
 * trasformerebbe un elenco in una raffica di interrogazioni.
 */
export async function sociPerAccount(): Promise<Map<string, Socio>> {
  const result = await query(`SELECT * FROM socio WHERE id_viewer IS NOT NULL`);
  const perAccount = new Map<string, Socio>();
  for (const row of result.rows) {
    const socio = toSocio(row);
    if (socio.id_viewer) perAccount.set(socio.id_viewer, socio);
  }
  return perAccount;
}

export async function createSocio(input: CreateSocioInput): Promise<Socio> {
  if (!input.nome?.trim() || !input.cognome?.trim()) {
    throw new BadRequestError('Nome e cognome sono obbligatori');
  }
  // Prima dell'INSERT: un telefono non valido è un 400 e nessuna scheda.
  const telefono = normalizzaTelefono(input.telefono) ?? null;

  const result = await query(
    `INSERT INTO socio (nome, cognome, email, telefono, data_iscrizione, note)
     VALUES (:nome, :cognome, :email, :telefono, :data_iscrizione, :note)
     RETURNING *`,
    {
      nome: input.nome.trim(),
      cognome: input.cognome.trim(),
      email: input.email ?? null,
      telefono,
      data_iscrizione: input.data_iscrizione ?? new Date().toISOString().split('T')[0],
      note: input.note ?? null,
    }
  );

  return toSocio(result.rows[0]);
}

export async function updateSocio(id: string, input: UpdateSocioInput): Promise<Socio> {
  const attuale = await getSocioById(id);

  // L'email di un socio collegato è quella con cui la persona accede, e
  // appartiene al suo account: cambiarla qui creerebbe una seconda verità e
  // romperebbe l'aggancio automatico, che si basa proprio su quel confronto.
  // Per cambiarla serve un altro account, che un admin collega dopo aver
  // scollegato il precedente.
  if (
    attuale.id_viewer &&
    input.email !== undefined &&
    (input.email ?? '').trim().toLowerCase() !== (attuale.email ?? '').toLowerCase()
  ) {
    throw new BadRequestError(
      'L\'email di un socio collegato a un account non è modificabile: è quella con cui accede. ' +
      'Per cambiarla, scollega l\'account e collegane uno registrato con la nuova email.'
    );
  }

  const setClauses: string[] = [];
  const params: Record<string, unknown> = { id };

  if (input.nome !== undefined) {
    setClauses.push('nome = :nome');
    params.nome = input.nome.trim();
  }
  if (input.cognome !== undefined) {
    setClauses.push('cognome = :cognome');
    params.cognome = input.cognome.trim();
  }
  if (input.email !== undefined) {
    setClauses.push('email = :email');
    params.email = input.email;
  }
  if (input.telefono !== undefined) {
    setClauses.push('telefono = :telefono');
    params.telefono = normalizzaTelefono(input.telefono);
  }
  if (input.note !== undefined) {
    setClauses.push('note = :note');
    params.note = input.note;
  }

  if (setClauses.length === 0) {
    throw new BadRequestError('Nessun campo da aggiornare');
  }

  const result = await query(
    `UPDATE socio SET ${setClauses.join(', ')} WHERE id = :id RETURNING *`,
    params
  );

  return toSocio(result.rows[0]);
}

/**
 * Eliminare un socio porta via con sé, in cascata, i suoi incontri, il voucher
 * con tutti i movimenti e i tesseramenti. Per questo si elimina solo una
 * scheda **senza storico** (spec 015): nessun incontro, nessun movimento sul
 * voucher, nessun tesseramento, di qualsiasi anno. Un voucher vuoto non conta:
 * non dice niente di accaduto.
 *
 * Prima della spec 015 bastava che nessuna riga fosse rendicontata o già in una
 * ricevuta; il resto spariva in cascata. È anche il modo in cui un anno chiuso
 * perderebbe i propri dati senza che nessuna scrittura datata passi dal
 * controllo dell'anno.
 */
export async function deleteSocio(id: string): Promise<void> {
  await getSocioById(id);

  const vincoli = await query(
    `SELECT
       (SELECT COUNT(*) FROM incontro WHERE socio_id = :id) AS incontri,
       (SELECT COUNT(*) FROM movimento_voucher m
          JOIN voucher v ON v.id = m.voucher_id
         WHERE v.socio_id = :id) AS movimenti,
       (SELECT COUNT(*) FROM tesseramento WHERE socio_id = :id) AS tesseramenti,
       (SELECT COUNT(*) FROM documento_emesso_voce d
         WHERE (d.tipo = 'incontro'
                AND d.riferimento_id IN (SELECT i.id FROM incontro i WHERE i.socio_id = :id))
            OR (d.tipo = 'tesseramento'
                AND d.riferimento_id IN (SELECT t.id FROM tesseramento t WHERE t.socio_id = :id))
            OR (d.tipo = 'ricarica'
                AND d.riferimento_id IN (SELECT m.id FROM movimento_voucher m
                                           JOIN voucher v ON v.id = m.voucher_id
                                          WHERE v.socio_id = :id))) AS documentate`,
    { id }
  );

  const riga = vincoli.rows[0];
  const incontri     = Number(riga.incontri);
  const movimenti    = Number(riga.movimenti);
  const tesseramenti = Number(riga.tesseramenti);
  const registrate   = Number(riga.documentate);
  if (incontri > 0 || movimenti > 0 || tesseramenti > 0) {
    const storico = [
      incontri > 0 ? `${incontri} ${incontri === 1 ? 'incontro' : 'incontri'}` : null,
      movimenti > 0 ? `${movimenti} ${movimenti === 1 ? 'movimento' : 'movimenti'} sul voucher` : null,
      tesseramenti > 0 ? `${tesseramenti} ${tesseramenti === 1 ? 'tesseramento' : 'tesseramenti'}` : null,
    ].filter(Boolean).join(', ');
    const documentate = registrate > 0
      ? ` (${registrate} ${registrate === 1 ? 'voce' : 'voci'} con un documento già emesso)`
      : '';
    throw new BadRequestError(
      `Questo socio non può essere eliminato: ha ${storico}${documentate}, e cancellarlo li porterebbe via con sé. ` +
      'Se non frequenta più, lascia la scheda al suo posto: lo storico deve restare ricostruibile.'
    );
  }

  // Calendario (spec 023, R18): un socio atteso a un incontro di oggi o futuro
  // non sparisce in silenzio dal programma dell'istruttore. Gli slot passati
  // non sono storico contabile e non lo trattengono.
  const futuri = await slotFuturiDelSocio(id);
  if (futuri > 0) {
    throw new BadRequestError(
      `Questo socio non può essere eliminato: è in ${futuri} slot del calendario di oggi o dei prossimi giorni. ` +
      "Chiedi all'istruttore di toglierlo, poi riprova."
    );
  }

  await withTransaction(async q => {
    await togliSocioDagliSlotPassati(id, q);
    await q(`DELETE FROM socio WHERE id = :id`, { id });
  });
}

// Il collegamento account ↔ socio si fa con collegaSocioAdAccount (più sopra),
// che oltre a scrivere id_viewer allinea l'anagrafica del socio a quella
// dell'account. Non esiste più una versione che scriva il solo id_viewer:
// averne due sarebbe stato un invito a usare quella che lascia il socio con
// nome ed email vecchi.

export async function disassociaViewer(socioId: string): Promise<Socio> {
  const result = await query(
    `UPDATE socio SET id_viewer = NULL WHERE id = :id RETURNING *`,
    { id: socioId }
  );

  if (result.rows.length === 0) {
    throw new NotFoundError(`Socio con id ${socioId} non trovato`);
  }

  return toSocio(result.rows[0]);
}
