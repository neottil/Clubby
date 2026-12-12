-- 007 — Invio delle ricevute per email (spec 017)
--
-- Solo aggiunte: una tabella nuova e chiavi nuove in `impostazione`. La
-- release precedente non le legge, quindi il database può arrivare prima del
-- codice senza conseguenze.

-- ============================================================
-- Registro degli invii
-- ============================================================
-- Un tentativo di invio di una ricevuta per email, riuscito o no. È ciò che
-- risponde a "a chi l'ho mandata, e quando?": l'elenco delle ricevute mostra
-- l'ultimo tentativo di ognuna.
--
-- Nessuna colonna su `documento`: l'indirizzo di una ricevuta libera, che non
-- ha una scheda socio, vive qui, ed è qui che il reinvio lo ritrova.
CREATE TABLE IF NOT EXISTS documento_invio (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id  UUID NOT NULL REFERENCES documento(id),
  -- L'indirizzo usato davvero: la scheda socio può cambiare dopo, e l'admin
  -- può averne scritto un altro per quel solo invio.
  destinatario  TEXT NOT NULL,
  esito         VARCHAR(10) NOT NULL CHECK (esito IN ('inviato', 'errore')),
  -- Il messaggio del server di posta, accorciato: serve a capire cosa fare.
  errore        TEXT,
  -- `sub` dell'admin, come documento.emesso_da.
  inviato_da    VARCHAR(255),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- L'elenco legge l'ultimo tentativo di ogni ricevuta.
CREATE INDEX IF NOT EXISTS idx_documento_invio_documento
  ON documento_invio(documento_id, created_at DESC);

-- ============================================================
-- La casella del club e il testo dell'email
-- ============================================================
-- Le configura l'admin da Impostazioni (spec 017, S2). Vuote: l'invio non è
-- configurato finché qualcuno non le compila.
--
-- smtp_password NON è mai in chiaro: il backend la cifra con la chiave del
-- Secret SECRETS_ENCRYPTION_KEY prima di scriverla (v1:iv:tag:testo, in
-- base64), e nessuna API la restituisce.
INSERT INTO impostazione (chiave, valore) VALUES
  ('smtp_host', ''),
  ('smtp_porta', '587'),
  ('smtp_sicurezza', 'starttls'),
  ('smtp_utente', ''),
  ('smtp_password', ''),
  ('email_mittente_nome', ''),
  ('email_mittente_indirizzo', ''),
  ('ricevuta_email_testo', E'Buongiorno,\nin allegato la ricevuta.\n\nCordiali saluti')
  ON CONFLICT (chiave) DO NOTHING;
