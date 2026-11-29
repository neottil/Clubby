-- 006 — Storico per anno (spec 015)
--
-- Una tabella nuova e un indice nuovo, più un DROP INDEX dichiarato nella
-- spec: un indice non è un contratto con il codice, e la release precedente
-- continua a funzionare identica usando quello nuovo al suo posto.

-- ============================================================
-- Anni chiusi
-- ============================================================
-- Una riga per anno chiuso dall'admin. Da quel momento le scritture datate in
-- quell'anno (incontri, movimenti, tesseramenti, ricevute) rispondono 409: il
-- controllo è nel backend (service/anni.service.ts), come quelli che già
-- proteggono un incontro rendicontato o una voce emessa.
--
-- Nessuna riapertura: prima di chiudere si verifica che non resti niente da
-- rendicontare o da registrare, quindi una riga qui non si cancella mai.
CREATE TABLE IF NOT EXISTS anno_chiuso (
  anno       INTEGER PRIMARY KEY,
  chiuso_il  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- `sub` dell'admin che ha chiuso, come documento.emesso_da.
  chiuso_da  VARCHAR(255)
);

COMMENT ON TABLE anno_chiuso IS
  'Anni chiusi (spec 015): i dati datati in questi anni si leggono ma non si modificano più.';

-- ============================================================
-- Ordinamento di default della lista globale degli incontri
-- ============================================================
-- listIncontri() ordina per data_incontro DESC, created_at DESC: con questo
-- indice e LIMIT, Postgres legge le prime righe nell'ordine giusto invece di
-- ordinare tutto il filtrato. Copre anche i filtri per anno e per intervallo.
CREATE INDEX IF NOT EXISTS idx_incontro_data_creato
  ON incontro(data_incontro DESC, created_at DESC);

-- Sostituito dal precedente, di cui è un prefisso.
DROP INDEX IF EXISTS idx_incontro_data;
