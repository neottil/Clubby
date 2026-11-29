# Storico per anno: dati di due anni passati, uno chiuso (spec 015)
#
# Parte di scripts/seed-demo-data.sh, che lo carica con "source": non si
# esegue da solo e non ha shebang di proposito.
#
# Gli altri passi datano tutto "N giorni fa", quindi a seconda del giorno in
# cui gira il seed i dati stanno quasi tutti nell'anno in corso. Qui le date
# sono ASSOLUTE, relative all'anno in cui si lancia il seed:
#
#   anno in corso (A)    i dati degli altri passi
#   anno precedente (P)  aperto, con poche cose ancora da fare a dicembre:
#                        è l'anno su cui provare la procedura di chiusura
#   due anni fa (C)      chiuso, con i suoi dati già tutti in ordine
#
# Ciò che serve a provare R6, R7, R17 e R19 della spec 015 è scritto nel
# riepilogo in fondo, letto dal database.

echo "▶ Preparo lo storico per anno (spec 015)..."

ANNO_A=$(date +%Y)
ANNO_P=$((ANNO_A - 1))
ANNO_C=$((ANNO_A - 2))

# Incontro con addebito sul voucher (se c'è), a una data assoluta. Stesse
# regole di crea_incontro in lib-dominio.sh: le note non devono contenere
# apostrofi. Restituisce l'id dell'incontro.
incontro_il() {
  local socio_id="$1" voucher_id="$2" data="$3" attivita="$4" costo="$5" istruttore_id="$6" note="${7:-}"
  local id
  id=$(psql_scalar "
    INSERT INTO incontro (socio_id, data_incontro, attivita_id, istruttore_id, costo, note)
    VALUES ('$socio_id', '$data', (SELECT id FROM attivita WHERE nome = '$attivita'),
            '$istruttore_id', $costo, $([ -n "$note" ] && echo "'$note'" || echo NULL))
    RETURNING id;")
  if [ -n "$voucher_id" ]; then
    psql_exec "
      INSERT INTO movimento_voucher (voucher_id, tipo, incontro_id, data_movimento, importo, descrizione)
      VALUES ('$voucher_id', 'addebito', '$id', '$data', -$costo, 'Incontro: $attivita');"
  fi
  printf '%s\n' "$id"
}

# Ricarica a una data assoluta; restituisce l'id del movimento.
ricarica_il() {
  psql_scalar "
    INSERT INTO movimento_voucher (voucher_id, tipo, data_movimento, importo, descrizione)
    VALUES ('$1', 'ricarica', '$2', $3, '$4')
    RETURNING id;"
}

# ------------------------------------------------------------
# Due soci nuovi, con storico su tre anni
# ------------------------------------------------------------
# Soci a sé, senza account, invece di spostare indietro quelli degli altri
# passi: i casi che quelli mostrano (saldo negativo, tanti movimenti, socio
# senza voucher) restano identici.
#
# Anna Conti ha un voucher dal C, Marta Galli paga gli incontri a parte.
SOCIO_CONTI=$(psql_scalar "
  INSERT INTO socio (nome, cognome, email, telefono, data_iscrizione)
  VALUES ('Anna', 'Conti', 'anna.conti@clubby.dev', '+39 333 1000008', '$ANNO_C-01-20')
  RETURNING id;")
SOCIO_GALLI=$(psql_scalar "
  INSERT INTO socio (nome, cognome, email, telefono, data_iscrizione)
  VALUES ('Marta', 'Galli', 'marta.galli@clubby.dev', '+39 333 1000009', '$ANNO_C-03-01')
  RETURNING id;")
VOUCHER_CONTI=$(psql_scalar "
  INSERT INTO voucher (socio_id, saldo_iniziale, data_creazione)
  VALUES ('$SOCIO_CONTI', 0, '$ANNO_C-02-01') RETURNING id;")

# --- Anno C (sarà chiuso) -------------------------------------
ricarica_il "$VOUCHER_CONTI" "$ANNO_C-02-01" 150.00 'Acquisto voucher' > /dev/null
for mese in 03 05 07 09 11; do
  incontro_il "$SOCIO_CONTI" "$VOUCHER_CONTI" "$ANNO_C-$mese-12" 'Educazione' 30.00 "$ID_ISTR1" > /dev/null
done
# Il rinnovo di Conti è del C ma la tessera è ancora in corso: in
# Tesseramenti, storico di Conti, non deve comparire Correggi.
psql_exec "
  INSERT INTO tesseramento (socio_id, data_rinnovo, scadenza, importo, numero_tessera)
  VALUES ('$SOCIO_CONTI', '$ANNO_C-12-15', '$ANNO_A-12-31', 15.00, 'CL-0101');"
for mese in 04 06 08; do
  incontro_il "$SOCIO_GALLI" "" "$ANNO_C-$mese-20" 'Dog Dance' 20.00 "$ID_ISTR2" > /dev/null
done
# Un incontro del C rimasto SENZA ricevuta. Con il modulo ricevute attivo la
# chiusura non lo permetterebbe: succede solo se l'anno è stato chiuso a modulo
# spento e il modulo è stato acceso dopo. Serve a vedere in Crea ricevuta una
# voce di un anno chiuso, con la casella spenta.
ECC_GALLI_C=$(incontro_il "$SOCIO_GALLI" "" "$ANNO_C-10-10" 'Dog Dance' 20.00 "$ID_ISTR2" \
  'Rimasto senza ricevuta: anno chiuso a modulo ricevute spento')

# --- Anno P (aperto, da chiudere nella prova) ------------------
ricarica_il "$VOUCHER_CONTI" "$ANNO_P-01-10" 150.00 'Ricarica voucher' > /dev/null
for mese in 02 04 06 08 10; do
  incontro_il "$SOCIO_CONTI" "$VOUCHER_CONTI" "$ANNO_P-$mese-15" 'Mantrailing' 25.00 "$ID_ISTR1" > /dev/null
done
for mese in 03 07 11; do
  incontro_il "$SOCIO_GALLI" "" "$ANNO_P-$mese-05" 'Educazione' 30.00 "$ID_ISTR2" > /dev/null
done

# Ciò che resta da fare nel P, e blocca la sua chiusura: due incontri di
# dicembre non rendicontati e una ricarica di dicembre senza ricevuta. Sono
# anche ciò che R7 vuole vedere: a gennaio compaiono in Resoconti e in Crea
# ricevuta senza toccare i filtri.
ECC_INC1=$(incontro_il "$SOCIO_CONTI" "$VOUCHER_CONTI" "$ANNO_P-12-05" 'Educazione' 30.00 "$ID_ISTR1" \
  'Da rendicontare: blocca la chiusura del P')
ECC_INC2=$(incontro_il "$SOCIO_CONTI" "$VOUCHER_CONTI" "$ANNO_P-12-18" 'Educazione' 30.00 "$ID_ISTR1" \
  'Da rendicontare: blocca la chiusura del P')
ECC_RIC=$(ricarica_il "$VOUCHER_CONTI" "$ANNO_P-12-20" 50.00 'Ricarica di dicembre senza ricevuta')

# Moretti (account socio) e Bianchi (account istruttore) con qualche incontro
# del P: per vedere da socio e da istruttore che Incontri e Resoconto partono
# dall'anno in corso e tornano al P con le date (R6). Il voucher di Moretti
# nasce allora con una ricarica, così gli addebiti non precedono il voucher.
psql_exec "UPDATE voucher SET data_creazione = '$ANNO_P-09-01' WHERE id = '$VOUCHER_1';"
ricarica_il "$VOUCHER_1" "$ANNO_P-09-01" 100.00 'Acquisto voucher' > /dev/null
for giorno in 09-10 10-08 11-12; do
  incontro_il "$SOCIO_1" "$VOUCHER_1" "$ANNO_P-$giorno" 'Educazione' 30.00 "$ID_ISTR1" > /dev/null
done

# ------------------------------------------------------------
# Tutto il resto degli anni passati in ordine
# ------------------------------------------------------------
# Gli altri passi datano "N giorni fa": secondo il giorno del seed, qualcosa
# (un rinnovo, una ricarica) cade nel P o prima. Lo si mette in ordine qui,
# così ciò che blocca la chiusura del P è solo quello scritto sopra.
ECCEZIONI="'$ECC_INC1', '$ECC_INC2', '$ECC_RIC', '$ECC_GALLI_C'"

psql_exec "
  UPDATE incontro SET rendicontato_il = data_incontro + INTERVAL '7 days'
   WHERE data_incontro < '$ANNO_A-01-01'
     AND istruttore_id IS NOT NULL AND rendicontato_il IS NULL
     AND id NOT IN ('$ECC_INC1', '$ECC_INC2');"

if declare -F emetti_ricevuta > /dev/null; then
  # Una ricevuta per voce, datata come la voce: così Ricevute emesse ha
  # ricevute numerate nel P e nel C, che senza date non si vedono (R6).
  # Stesse tre origini di listVoci() in backend/src/service/documenti/voci.service.ts.
  VOCI_PASSATE=$(psql_righe "
    SELECT v.tipo || '|' || v.id || '|' || v.socio_id || '|' || v.data || '|' || v.importo || '|' || v.descrizione
      FROM (
        SELECT 'ricarica' AS tipo, m.id, b.socio_id, m.data_movimento AS data,
               COALESCE(m.importo_pagato, m.importo) AS importo,
               COALESCE(NULLIF(m.descrizione, ''), 'Ricarica voucher') AS descrizione
          FROM movimento_voucher m JOIN voucher b ON b.id = m.voucher_id
         WHERE m.tipo = 'ricarica'
        UNION ALL
        SELECT 'tesseramento', t.id, t.socio_id, t.data_rinnovo, t.importo,
               'Tesseramento fino al ' || to_char(t.scadenza, 'DD/MM/YYYY')
          FROM tesseramento t
        UNION ALL
        SELECT 'incontro', i.id, i.socio_id, i.data_incontro, i.costo, 'Incontro: ' || a.nome
          FROM incontro i JOIN attivita a ON a.id = i.attivita_id
         WHERE NOT EXISTS (SELECT 1 FROM movimento_voucher m WHERE m.incontro_id = i.id)
      ) v
     WHERE v.data < '$ANNO_A-01-01'
       AND v.id NOT IN ($ECCEZIONI)
       AND NOT EXISTS (SELECT 1 FROM documento_emesso_voce d
                        WHERE d.tipo = v.tipo AND d.riferimento_id = v.id)
     ORDER BY v.data;")
  while IFS='|' read -r tipo id socio data importo descrizione; do
    [ -n "$tipo" ] || continue
    emetti_ricevuta "$tipo" "$id" "$socio" "$data" "$importo" "$descrizione" \
      "$tipo $(echo "$data" | cut -c1-4) (dati dimostrativi)" "$data"
  done <<< "$VOCI_PASSATE"
else
  echo "  Avviso: senza node o senza backend compilato le ricevute degli anni passati"
  echo "  non si emettono, e la chiusura del $ANNO_P troverà più voci da registrare."
fi

# ------------------------------------------------------------
# Chiusura degli anni fino al C
# ------------------------------------------------------------
# Scritta sul database e non dall'API: l'API chiude un anno alla volta e solo
# se è tutto in ordine, mentre qui serve anche il caso anomalo di Galli.
# Si chiudono tutti gli anni con dati fino al C, così l'elenco della card Anni
# non ha anni vecchi aperti che nessuno chiuderebbe.
PRIMO_ANNO=$(psql_scalar "
  SELECT EXTRACT(YEAR FROM LEAST(
           (SELECT MIN(data_incontro)  FROM incontro),
           (SELECT MIN(data_movimento) FROM movimento_voucher),
           (SELECT MIN(data_rinnovo)   FROM tesseramento),
           (SELECT MIN(data_documento) FROM documento)))::int;")
psql_exec "
  INSERT INTO anno_chiuso (anno, chiuso_il, chiuso_da)
  SELECT a, MAKE_DATE(a + 1, 1, 15), '$ID_ADMIN'
    FROM generate_series(LEAST($PRIMO_ANNO, $ANNO_C), $ANNO_C) AS a;"

# ------------------------------------------------------------
# Riepilogo
# ------------------------------------------------------------
echo ""
echo "Storico per anno (spec 015):"
echo "  Anni chiusi: $(psql_scalar "SELECT string_agg(anno::text, ', ' ORDER BY anno) FROM anno_chiuso;")"
echo "  Ricevute emesse per anno: $(psql_scalar "
  SELECT string_agg(anno || ': ' || n, ', ' ORDER BY anno)
    FROM (SELECT anno, COUNT(*) AS n FROM documento GROUP BY anno) x;")"
echo "  Per chiudere il $ANNO_P restano:"
psql_righe "
  SELECT '    incontro da rendicontare: ' || i.data_incontro || ' ' || s.cognome || ' ' || s.nome
    FROM incontro i JOIN socio s ON s.id = i.socio_id
   WHERE i.data_incontro BETWEEN '$ANNO_P-01-01' AND '$ANNO_P-12-31'
     AND i.istruttore_id IS NOT NULL AND i.rendicontato_il IS NULL
  UNION ALL
  SELECT '    ricarica da registrare:   ' || m.data_movimento || ' ' || s.cognome || ' ' || s.nome
    FROM movimento_voucher m JOIN voucher b ON b.id = m.voucher_id JOIN socio s ON s.id = b.socio_id
   WHERE m.tipo = 'ricarica' AND m.data_movimento BETWEEN '$ANNO_P-01-01' AND '$ANNO_P-12-31'
     AND NOT EXISTS (SELECT 1 FROM documento_emesso_voce d WHERE d.tipo = 'ricarica' AND d.riferimento_id = m.id)
  ORDER BY 1;"
echo "  Anna Conti e Marta Galli (senza account) hanno storico sul $ANNO_C e sul $ANNO_P:"
echo "  nessuno dei due si può eliminare."
echo ""
