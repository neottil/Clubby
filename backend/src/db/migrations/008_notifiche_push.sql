-- 008 — Ricevute come notifica push (spec 019)
--
-- Solo aggiunte: una colonna su `socio`, una tabella nuova e due colonne sul
-- registro degli invii della 017. La release precedente non le legge, quindi
-- il database può arrivare prima del codice senza conseguenze.

-- ============================================================
-- La scelta del socio
-- ============================================================
-- Come preferisce ricevere le ricevute: 'email' per tutti finché il socio non
-- sceglie la notifica dall'app installata (Impostazioni › Le tue ricevute).
-- Sta sulla scheda perché la ricevuta è intestata alla scheda.
ALTER TABLE socio ADD COLUMN IF NOT EXISTS invio_ricevute VARCHAR(10)
  NOT NULL DEFAULT 'email' CHECK (invio_ricevute IN ('email', 'push'));

-- ============================================================
-- Dispositivi iscritti alle notifiche
-- ============================================================
-- Un dispositivo (un'app installata, su un telefono o un computer) che ha dato
-- il permesso alle notifiche. Legato all'ACCOUNT e non alla scheda: il
-- dispositivo è di chi è entrato, e scollegando l'account dalla scheda i suoi
-- dispositivi non ricevono più le ricevute di quel socio.
--
-- endpoint e chiavi li dà il browser (pushManager.subscribe): l'endpoint è un
-- URL del servizio push del produttore, le chiavi servono a cifrare il
-- contenuto in modo che solo quel dispositivo lo legga.
CREATE TABLE IF NOT EXISTS push_iscrizione (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- `sub` dell'account, come socio.id_viewer.
  id_viewer      VARCHAR(255) NOT NULL,
  endpoint       TEXT NOT NULL UNIQUE,
  chiave_p256dh  TEXT NOT NULL,
  chiave_auth    TEXT NOT NULL,
  -- "iPhone", "Android", "Mac"...: solo per riconoscerlo nell'elenco.
  descrizione    VARCHAR(100),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- L'ultima volta che il servizio push ha accettato un messaggio per lui.
  ultimo_uso     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_push_iscrizione_viewer ON push_iscrizione(id_viewer);

-- ============================================================
-- Registro degli invii
-- ============================================================
-- Il canale di ogni tentativo. Le righe scritte dalla 017 sono tutte email.
-- Per una notifica `destinatario` vale 'app' e `dispositivi` dice quanti
-- dispositivi il servizio push ha accettato.
ALTER TABLE documento_invio ADD COLUMN IF NOT EXISTS canale VARCHAR(10)
  NOT NULL DEFAULT 'email' CHECK (canale IN ('email', 'push'));
ALTER TABLE documento_invio ADD COLUMN IF NOT EXISTS dispositivi INTEGER;
