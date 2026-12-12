-- Azzera i dati di Clubby tenendo le impostazioni (database dell'app, NON quello degli account).
--
-- RESTANO: impostazione (quote, ricariche, intestazione e piè di pagina delle
-- ricevute, casella "Invio email" con la sua password cifrata), attivita
-- (listino), ricarica_taglio, istruttore_attivita (abilitazioni), migrazione,
-- e tutti gli account (stanno nell'altro database, che qui non si tocca).
--
-- SPARISCONO: soci, voucher e movimenti, incontri, tesseramenti, ricevute
-- emesse con i loro PDF e invii, anni chiusi. La numerazione delle ricevute
-- riparte da 1.
--
-- Gli account restano ma perdono la scheda socio: vanno ricollegati da
-- Impostazioni › Utenti - Soci dopo aver ricreato i soci.
--
-- Niente CASCADE di proposito: se un giorno una tabella nuova punterà a
-- queste, il TRUNCATE si ferma con un errore invece di svuotarla in silenzio.
-- NON REVERSIBILE: prima fai un dump.

BEGIN;

TRUNCATE TABLE
  documento_invio,
  documento_emesso_voce,
  ricevuta_voce_libera,
  documento,
  documento_numerazione,
  movimento_voucher,
  voucher,
  incontro,
  tesseramento,
  anno_chiuso,   -- togli questa riga per tenere chiusi gli anni già chiusi
  socio
RESTART IDENTITY;

COMMIT;

-- Controllo: tutte a 0 tranne le ultime due.
SELECT 'soci' AS tabella, COUNT(*) FROM socio
UNION ALL SELECT 'ricevute', COUNT(*) FROM documento
UNION ALL SELECT 'numerazione', COUNT(*) FROM documento_numerazione
UNION ALL SELECT 'impostazioni (restano)', COUNT(*) FROM impostazione
UNION ALL SELECT 'attività (restano)', COUNT(*) FROM attivita;
