/**
 * Anni chiusi (spec 015): un anno concluso, una volta chiuso dall'admin, resta
 * leggibile ma non si modifica più.
 *
 * Tutte le scritture datate (incontri, movimenti, tesseramenti, ricevute)
 * passano da `annoAperto`, l'unico punto in cui si decide se una data cade in
 * un anno chiuso. La chiusura è definitiva: non esiste una riapertura, perché
 * prima di chiudere si verifica che non resti niente da rendicontare o da
 * registrare (decisione di Luca, 2026-11-25).
 */

import { query, withTransaction, type QueryFn } from '../db/client.js';
import { ConflictError } from '../middleware/auth.js';
import { annoCorrente, annoDi, estremiAnno } from '../util/anno.js';
import { moduloAttivo } from '../util/moduli.js';
import { listVoci, type VoceDocumento } from './documenti/voci.service.js';

/**
 * Prima chiave dei lock advisory sugli anni: la seconda è l'anno. Il numero è
 * quello della spec, scelto solo per non collidere con altri lock futuri.
 */
const CHIAVE_LOCK_ANNO = 15;

/** Righe restituite al massimo per ciascun elenco della verifica. */
const MAX_RIGHE_VERIFICA = 200;

export interface Anno {
  anno: number;
  chiuso: boolean;
  /** Quando è stato chiuso; assente per un anno aperto. */
  chiuso_il?: string;
}

export interface IncontroDaRendicontare {
  id: string;
  data_incontro: string;
  istruttore_id: string;
  costo: number;
  nome: string;
  cognome: string;
  attivita: string;
}

/** Ciò che impedisce di chiudere un anno: vuoto, l'anno si può chiudere. */
export interface VerificaChiusura {
  anno: number;
  chiudibile: boolean;
  incontri_da_rendicontare: { totale: number; righe: IncontroDaRendicontare[] };
  /** Solo a modulo ricevute attivo: spento, le voci non si registrano. */
  voci_da_registrare?: { totale: number; righe: VoceDocumento[] };
}

export interface AnnoChiuso {
  anno: number;
  chiuso_il: string;
  chiuso_da: string | null;
}

function messaggioAnnoChiuso(anno: number): string {
  return `Il ${anno} è chiuso: i suoi dati non si modificano più`;
}

/**
 * Rifiuta con 409 una scrittura datata in un anno chiuso.
 *
 * Va chiamata **dentro la transazione** della scrittura, con la sua `q`: il
 * lock condiviso sull'anno resta preso fino al COMMIT, e una chiusura (che
 * prende lo stesso lock in esclusiva) aspetta che la scrittura finisca e poi
 * la vede. Senza, una scrittura iniziata prima della chiusura potrebbe
 * terminare dopo, dentro un anno già chiuso.
 *
 * Una data assente vale "oggi", che non è mai in un anno chiuso: si chiudono
 * solo gli anni precedenti a quello corrente. Una data senza un anno leggibile
 * non si controlla qui: la rifiuta il database, come prima di questa spec.
 */
export async function annoAperto(data: unknown, q: QueryFn = query): Promise<void> {
  const anno = annoDi(data);
  if (anno === undefined) return;
  await q(`SELECT pg_advisory_xact_lock_shared(${CHIAVE_LOCK_ANNO}, CAST(:anno AS INTEGER))`, { anno });
  const chiuso = await q(`SELECT 1 FROM anno_chiuso WHERE anno = :anno`, { anno });
  if (chiuso.rows.length > 0) throw new ConflictError(messaggioAnnoChiuso(anno));
}

/** `annoAperto` per più date insieme, un controllo per anno. */
export async function anniAperti(date: unknown[], q: QueryFn = query): Promise<void> {
  const anni = [...new Set(date.map(annoDi).filter((a): a is number => a !== undefined))].sort();
  for (const anno of anni) await annoAperto(`${anno}-01-01`, q);
}

/**
 * Gli anni dal primo con dati all'anno corrente, dal più recente, con lo stato
 * di chiusura. Serve al frontend per sapere quali righe sono in un anno chiuso
 * e a Impostazioni per l'elenco da cui si chiude.
 *
 * LEAST ignora i NULL: una tabella vuota non sposta il primo anno.
 */
export async function elencoAnni(): Promise<Anno[]> {
  const [prima, chiusi] = await Promise.all([
    query(
      `SELECT CAST(EXTRACT(YEAR FROM LEAST(
                (SELECT MIN(data_incontro)  FROM incontro),
                (SELECT MIN(data_movimento) FROM movimento_voucher),
                (SELECT MIN(data_rinnovo)   FROM tesseramento),
                (SELECT MIN(data_documento) FROM documento),
                (SELECT MIN(data)           FROM ricevuta_voce_libera),
                (SELECT MAKE_DATE(MIN(anno), 1, 1) FROM anno_chiuso)
              )) AS INTEGER) AS anno`
    ),
    query(`SELECT anno, chiuso_il FROM anno_chiuso`),
  ]);

  const corrente = annoCorrente();
  const primo = Math.min(Number(prima.rows[0].anno ?? corrente) || corrente, corrente);
  const chiusoIl = new Map(chiusi.rows.map(r => [Number(r.anno), r.chiuso_il as string]));

  const anni: Anno[] = [];
  for (let anno = corrente; anno >= primo; anno--) {
    const quando = chiusoIl.get(anno);
    anni.push(quando ? { anno, chiuso: true, chiuso_il: quando } : { anno, chiuso: false });
  }
  return anni;
}

/**
 * Ciò che resta da fare in un anno prima di poterlo chiudere.
 *
 * Gli incontri **senza istruttore** non contano: la rendicontazione passa
 * sempre da un istruttore (Resoconti si apre scegliendone uno), quindi
 * quegli incontri non diventano mai rendicontati e bloccherebbero l'anno per
 * sempre.
 */
export async function verificaChiusura(anno: number, q: QueryFn = query): Promise<VerificaChiusura> {
  const { da, a } = estremiAnno(anno);

  const incontri = await q(
    `SELECT i.id, i.data_incontro, i.istruttore_id, i.costo, s.nome, s.cognome, at.nome AS attivita,
            COUNT(*) OVER() AS total_count
       FROM incontro i
       JOIN socio s ON s.id = i.socio_id
       JOIN attivita at ON at.id = i.attivita_id
      WHERE i.rendicontato_il IS NULL
        AND i.istruttore_id IS NOT NULL
        AND i.data_incontro >= CAST(:da AS DATE)
        AND i.data_incontro <= CAST(:a AS DATE)
      ORDER BY i.istruttore_id, i.data_incontro, i.created_at
      LIMIT :limite`,
    { da, a, limite: MAX_RIGHE_VERIFICA }
  );
  const totaleIncontri = incontri.rows.length > 0 ? Number(incontri.rows[0].total_count) : 0;
  const righeIncontri = incontri.rows.map(r => {
    const { total_count: _n, ...riga } = r;
    return { ...riga, costo: Number(riga.costo) } as unknown as IncontroDaRendicontare;
  });

  const verifica: VerificaChiusura = {
    anno,
    chiudibile: totaleIncontri === 0,
    incontri_da_rendicontare: { totale: totaleIncontri, righe: righeIncontri },
  };

  if (moduloAttivo('ricevute')) {
    const voci = await listVoci({ da, a, limit: MAX_RIGHE_VERIFICA }, q);
    verifica.voci_da_registrare = { totale: voci.total, righe: voci.rows };
    verifica.chiudibile = verifica.chiudibile && voci.total === 0;
  }

  return verifica;
}

/**
 * Chiude un anno, se è precedente a quello corrente e non resta niente da
 * fare. La verifica si rifà qui, nella stessa transazione e sotto il lock
 * esclusivo dell'anno: fra la verifica mostrata all'admin e la sua conferma
 * qualcuno può aver registrato un incontro.
 */
export async function chiudiAnno(anno: number, chiusoDa: string): Promise<AnnoChiuso> {
  if (anno >= annoCorrente()) {
    throw new ConflictError('Si possono chiudere solo gli anni precedenti a quello in corso');
  }

  return withTransaction(async q => {
    await q(`SELECT pg_advisory_xact_lock(${CHIAVE_LOCK_ANNO}, CAST(:anno AS INTEGER))`, { anno });

    const gia = await q(`SELECT 1 FROM anno_chiuso WHERE anno = :anno`, { anno });
    if (gia.rows.length > 0) throw new ConflictError(`Il ${anno} è già chiuso`);

    const verifica = await verificaChiusura(anno, q);
    if (!verifica.chiudibile) {
      throw new ConflictError(
        `Il ${anno} non si può chiudere: restano incontri da rendicontare o voci da registrare`,
        verifica
      );
    }

    const result = await q(
      `INSERT INTO anno_chiuso (anno, chiuso_da) VALUES (:anno, :chiusoDa)
       RETURNING anno, chiuso_il, chiuso_da`,
      { anno, chiusoDa }
    );
    return result.rows[0] as unknown as AnnoChiuso;
  });
}
