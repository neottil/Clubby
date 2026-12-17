# Slot del calendario degli incontri (spec 023)
#
# Parte di scripts/seed-demo-data.sh, che lo carica con "source": non si
# esegue da solo e non ha shebang di proposito.

# ------------------------------------------------------------
# Slot a date relative a OGGI nel fuso del club, così il calendario ha
# sempre qualcosa da mostrare nella settimana in cui si apre:
#
#   - un giorno passato (sola lettura) e uno di oggi (si può solo eliminare);
#   - domani alle 16:00 Bianchi e Ferrari insieme, con colori diversi: il caso
#     di due istruttori nello stesso orario (simulazione del 15/12);
#   - fra tre giorni uno stage di tutto il giorno, che nel mese è una barra;
#   - la settimana prossima uno slot di Vitali, così anche lei ne ha uno.
#
# Nessun socio è in due slot sovrapposti: l'API non lo permetterebbe (R11).
# Le preferenze: Bianchi col riepilogo del mattino, Moretti col promemoria il
# giorno prima. I colori degli istruttori non si scrivono: li assegna il
# backend alla prima lettura, nell'ordine della tavolozza.
#
# Le tabelle nascono con la migrazione 010: senza (backend vecchio) il passo
# si salta.
# ------------------------------------------------------------
echo "▶ Creo gli slot del calendario..."

if [ "$(psql_scalar "SELECT to_regclass('public.calendario_slot') IS NOT NULL;")" != "t" ]; then
  echo "  Saltato: manca la tabella calendario_slot (migrazione 010 non applicata)."
else
  FUSO_SEED="${CLUB_TIMEZONE:-Europe/Rome}"
  psql_exec "
    WITH oggi AS (SELECT (NOW() AT TIME ZONE '$FUSO_SEED')::date AS d),
    att AS (SELECT nome, id FROM attivita),
    slot(chiave, istruttore, attivita, giorni, inizio, fine) AS (VALUES
      ('passato',   '$ID_ISTR2', 'Educazione',        -3, TIME '18:00', TIME '19:00'),
      ('oggi',      '$ID_ISTR2', 'Mantrailing',        0, TIME '17:00', TIME '18:00'),
      ('b-domani',  '$ID_ISTR1', 'Mantrailing',        1, TIME '16:00', TIME '17:00'),
      ('f-domani',  '$ID_ISTR2', 'Dog Dance',          1, TIME '16:00', TIME '17:00'),
      ('b-mattina', '$ID_ISTR1', 'Educazione',         2, TIME '09:00', TIME '10:30'),
      ('f-sera',    '$ID_ISTR2', 'Educazione',         2, TIME '18:30', TIME '19:30'),
      ('stage',     '$ID_ISTR1', 'K9 Cross Training',  3, NULL,         NULL),
      ('vitali',    '$ID_ISTR1', 'Dog Dance',          7, TIME '18:00', TIME '19:00')
    ),
    nuovi AS (
      INSERT INTO calendario_slot (istruttore_id, attivita_id, data, tutto_il_giorno, ora_inizio, ora_fine)
      SELECT s.istruttore, a.id, o.d + s.giorni, s.inizio IS NULL, s.inizio, s.fine
        FROM slot s JOIN att a ON a.nome = s.attivita CROSS JOIN oggi o
      RETURNING id, istruttore_id, data, ora_inizio
    ),
    chiavi AS (
      SELECT n.id, s.chiave
        FROM nuovi n CROSS JOIN oggi o
        JOIN slot s ON s.istruttore = n.istruttore_id AND o.d + s.giorni = n.data
                   AND s.inizio IS NOT DISTINCT FROM n.ora_inizio
    ),
    partecipanti(chiave, socio) AS (VALUES
      ('passato',   '$SOCIO_2'),
      ('oggi',      '$SOCIO_2'),
      ('b-domani',  '$SOCIO_1'), ('b-domani', '$SOCIO_3'),
      ('f-domani',  '$SOCIO_2'),
      ('b-mattina', '$SOCIO_3'), ('b-mattina', '$SOCIO_ISTR2'),
      ('f-sera',    '$SOCIO_2'),
      ('stage',     '$SOCIO_1'), ('stage', '$SOCIO_3'), ('stage', '$SOCIO_4'),
      ('vitali',    '$SOCIO_4')
    )
    INSERT INTO calendario_slot_socio (slot_id, socio_id)
    SELECT c.id, CAST(p.socio AS uuid) FROM partecipanti p JOIN chiavi c ON c.chiave = p.chiave;

    INSERT INTO calendario_preferenza (id_viewer, riepilogo, giorni_promemoria) VALUES
      ('$ID_ISTR1', TRUE, NULL),
      ('$ID_SOCIO1', FALSE, 1);"
  echo "  $(psql_scalar "SELECT COUNT(*) FROM calendario_slot;") slot creati (uno passato, uno oggi, uno di tutto il giorno)."
fi
