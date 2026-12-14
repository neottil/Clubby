-- ============================================================
-- 009 — Telefono dei soci senza spazi né separatori (spec 021)
-- ============================================================
-- Da questa release il backend salva il telefono in una forma sola: senza
-- spazi, punti, trattini, barre e parentesi, con il `+` solo in testa e il
-- prefisso `0039` scritto `+39` (normalizzaTelefono, backend/src/util/telefono.ts).
-- Il formato di lettura, `333 123 4567`, lo dà il frontend.
--
-- Questa migrazione porta alla stessa forma i telefoni già salvati. È una
-- modifica di DATI, non di schema: il codice della release precedente legge
-- un telefono senza spazi come qualsiasi altra stringa. È però irreversibile:
-- la forma originale si perde. Non cambia nessuna cifra.
--
-- Un telefono con caratteri non ammessi (lettere, un `+` in mezzo) resta com'è:
-- la migrazione non indovina, e l'admin lo corregge a mano (dal prossimo
-- salvataggio quel valore darebbe 400). La query di anteprima per vederli è
-- nella spec 021, sezione "Test dell'utente".
--
-- Il trigger trg_socio_updated_at aggiorna updated_at delle righe toccate: è
-- corretto, la riga è cambiata. Rilanciarla non cambia niente: la seconda
-- volta ogni valore è già nella forma nuova.

-- Vuoto o di soli spazi: nessun telefono.
UPDATE socio SET telefono = NULL WHERE btrim(telefono) = '';

UPDATE socio
   SET telefono = n.nuovo
  FROM (
    SELECT id,
           -- Come in normalizzaTelefono: via i separatori, poi 0039 → +39.
           -- Un valore di soli separatori non lascia niente: NULL, come il vuoto.
           NULLIF(
             regexp_replace(
               regexp_replace(btrim(telefono), '[[:space:].()/-]', '', 'g'),
               '^0039', '+39'),
             '') AS nuovo
      FROM socio
     WHERE telefono IS NOT NULL
       AND btrim(telefono) ~ '^\+?[0-9[:space:].()/-]*$'
  ) n
 WHERE socio.id = n.id
   AND socio.telefono IS DISTINCT FROM n.nuovo;
