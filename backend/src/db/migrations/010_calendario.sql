-- 010 — Calendario degli incontri (spec 023)
--
-- Solo aggiunte: cinque tabelle nuove, che la release precedente non legge.
-- Il database può quindi arrivare prima del codice senza conseguenze.

-- ============================================================
-- Gli slot
-- ============================================================
-- Un incontro programmato da un istruttore: un giorno, un orario da/a (oppure
-- tutto il giorno), una sola attività e i soci che partecipano. NON è un
-- `incontro`: non addebita il voucher e non finisce nei Resoconti né nelle
-- ricevute (spec 023, "Slot e incontro").
--
-- Data e ore sono "da muro", senza fuso, come le date di schema.sql: uno slot
-- del martedì alle 9 resta alle 9 anche al cambio dell'ora legale. Il fuso del
-- club (CLUB_TIMEZONE) serve solo a decidere "oggi" e l'ora delle notifiche.
CREATE TABLE IF NOT EXISTS calendario_slot (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- `sub` dell'istruttore titolare, come incontro.istruttore_id: non è una FK,
  -- gli account stanno nel database dell'authorizer.
  istruttore_id    VARCHAR(255) NOT NULL,
  -- Nessun ON DELETE: un'attività con slot non sparisce, si disattiva.
  attivita_id      UUID NOT NULL REFERENCES attivita(id),
  data             DATE NOT NULL,
  -- Uno slot di tutto il giorno non ha orari.
  tutto_il_giorno  BOOLEAN NOT NULL DEFAULT FALSE,
  ora_inizio       TIME,
  ora_fine         TIME,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- L'ultima volta che giorno o orari sono cambiati (alla creazione, la
  -- creazione). Il promemoria del socio parte solo per gli slot programmati
  -- prima del batch del giorno: chi è stato avvisato da poco con la notifica
  -- immediata non lo riceve di nuovo (R27).
  spostato_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT calendario_slot_orari CHECK (
    tutto_il_giorno = (ora_inizio IS NULL) AND tutto_il_giorno = (ora_fine IS NULL)
  ),
  CONSTRAINT calendario_slot_ordine CHECK (ora_fine > ora_inizio),
  CONSTRAINT calendario_slot_quarti CHECK (
    EXTRACT(MINUTE FROM ora_inizio)::int % 15 = 0 AND EXTRACT(SECOND FROM ora_inizio) = 0
    AND EXTRACT(MINUTE FROM ora_fine)::int % 15 = 0 AND EXTRACT(SECOND FROM ora_fine) = 0
  )
);

-- Elenco per intervallo e controllo delle sovrapposizioni dell'istruttore.
CREATE INDEX IF NOT EXISTS idx_slot_istruttore_data ON calendario_slot(istruttore_id, data);
-- Elenco dell'admin (tutti gli istruttori) e batch delle 9:00.
CREATE INDEX IF NOT EXISTS idx_slot_data ON calendario_slot(data);

-- I partecipanti. Nessun ON DELETE sul socio: un socio con slot di oggi o
-- futuri non si elimina; quelli passati li toglie il service prima.
CREATE TABLE IF NOT EXISTS calendario_slot_socio (
  slot_id   UUID NOT NULL REFERENCES calendario_slot(id) ON DELETE CASCADE,
  socio_id  UUID NOT NULL REFERENCES socio(id),
  -- Quando il socio è entrato nello slot: come spostato_at, per il promemoria.
  aggiunto_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (slot_id, socio_id)
);

-- Gli slot di un socio: vista del socio e controllo dei conflitti.
CREATE INDEX IF NOT EXISTS idx_slot_socio ON calendario_slot_socio(socio_id);

-- ============================================================
-- Il colore di ogni istruttore
-- ============================================================
-- Unico nel club (R36-bis), da una tavolozza fissa (service/calendario/colori.ts).
-- La riga nasce col primo colore libero la prima volta che serve; l'admin lo
-- cambia da Impostazioni. Il vincolo UNIQUE è ciò che garantisce l'unicità
-- anche con due assegnazioni contemporanee.
CREATE TABLE IF NOT EXISTS istruttore_colore (
  istruttore_id  VARCHAR(255) PRIMARY KEY,
  colore         VARCHAR(7) NOT NULL UNIQUE,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- Le preferenze delle notifiche programmate
-- ============================================================
-- Per ACCOUNT e non per scheda: un istruttore può non avere una scheda, e il
-- riepilogo è suo come istruttore.
CREATE TABLE IF NOT EXISTS calendario_preferenza (
  id_viewer          VARCHAR(255) PRIMARY KEY,
  riepilogo          BOOLEAN NOT NULL DEFAULT FALSE,
  -- NULL = nessun promemoria.
  giorni_promemoria  SMALLINT CHECK (giorni_promemoria BETWEEN 1 AND 7),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- Il batch delle 9:00
-- ============================================================
-- Una riga per giorno in cui il batch è partito: il timer del backend la
-- inserisce prima di lavorare, quindi con più repliche o due avvii nello
-- stesso giorno il batch gira una volta sola.
CREATE TABLE IF NOT EXISTS calendario_batch (
  giorno         DATE PRIMARY KEY,
  iniziato_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- NULL finché il giro è in corso (o se si è interrotto: resta nel log).
  completato_at  TIMESTAMPTZ
);

-- Le notifiche programmate mandate: la chiave impedisce di mandare due volte
-- lo stesso riepilogo o promemoria allo stesso account nello stesso giorno.
CREATE TABLE IF NOT EXISTS calendario_notifica_inviata (
  tipo        VARCHAR(12) NOT NULL CHECK (tipo IN ('riepilogo', 'promemoria')),
  id_viewer   VARCHAR(255) NOT NULL,
  giorno      DATE NOT NULL,
  inviata_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tipo, id_viewer, giorno)
);
