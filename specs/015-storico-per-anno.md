# 015 — Storico per anno: elenchi sull'anno corrente e chiusura dell'anno

## Stato

- [x] Draft
- [x] Approvata (Luca, 2026-11-25)
- [x] In test (utente)
- [x] Completata

**Versioni**: `backend 3.2.0`, `frontend 2.15.0`. L'authorizer non si tocca.
Migrazione del database: `006_storico_per_anno.sql`.

## Problema

Oggi nessun elenco ragiona per anno. Incontri, Resoconti e le due schede di
Ricevute accettano un intervallo `da`/`a` facoltativo, ma il frontend li apre
senza filtro (`ElencoIncontri.tsx:128-129`, `RicevutePage.tsx:61-62`): ogni
apertura legge, conta e somma l'intero storico del club, e la prima pagina
mescola gli anni. Più passano gli anni, più ogni elenco diventa lento e meno
leggibile, mentre a chi lo apre interessa quasi sempre l'anno in corso.

Inoltre i dati di un anno concluso restano modificabili per sempre: un
incontro, una ricarica o un rinnovo del 2025 si possono ancora creare,
correggere o cancellare a gennaio 2027, quando i conti di quell'anno sono già
stati chiusi con il commercialista. Oggi le sole protezioni sono per singola
riga (incontro rendicontato, voce già in una ricevuta), non per anno.

Infine un socio si può eliminare anche quando ha incontri, movimenti o
tesseramenti, purché nessuno sia rendicontato o in una ricevuta
(`soci.service.ts:320-352`): la cancellazione in cascata porta via quello
storico.

## Obiettivo

Gli elenchi leggono dal database solo l'anno corrente, a meno che chi guarda
non scelga un intervallo di date. L'admin chiude un anno concluso con una
procedura che prima verifica che non resti niente da rendicontare o da mettere
in ricevuta: da quel momento i dati datati in quell'anno si vedono come prima
ma non si possono più creare, modificare o cancellare. Un socio con uno
storico non si elimina più.

## Fuori perimetro

- **Backup del database**: deciso a parte (spec successiva), non dipende da
  questa.
- **Saldo di apertura del voucher**: il credito non scade a fine anno, e il
  saldo resta la somma di tutti i movimenti, anche degli anni chiusi.
- **Partizionamento, viste materializzate, archiviazione degli anni vecchi**:
  vedi Alternative scartate. I dati restano nelle tabelle di oggi.
- **Un selettore Anno nell'interfaccia**: escluso da Luca il 2026-11-24. Per
  vedere un altro anno si usa il filtro da/a che esiste già.
- **Elenchi senza una data da filtrare**: Soci, Voucher, Tesseramenti e i
  movimenti di un voucher restano come sono. I movimenti si leggono per un
  solo voucher e il saldo li attraversa tutti; i tesseramenti ragionano per
  scadenza, non per anno.
- **Anagrafiche e configurazione**: `socio`, `voucher` (la testata),
  `attivita`, `istruttore_attivita`, `impostazione`, `ricarica_taglio` non
  hanno anno e non sono toccati dalla chiusura. Rinominare un'attività cambia
  il nome mostrato anche sugli incontri degli anni chiusi, come oggi.

## Requisiti

### Elenchi per anno

| # | Requisito | Test |
|---|---|---|
| R1 | `GET /api/incontri` accetta `anno` (intero a quattro cifre) e restituisce solo gli incontri con `data_incontro` in quell'anno; totali (`total`, `totaleCosto`) calcolati sul solo anno | `incontri-lettura.test.ts` › "filtra per anno, con totali del solo anno" |
| R2 | `GET /api/documenti/voci` accetta `anno` e restituisce solo le voci con data in quell'anno, totale compreso | `documenti-lettura.test.ts` › "le voci da registrare si filtrano per anno" |
| R3 | `GET /api/documenti` accetta `anno` e restituisce le ricevute di quell'anno di numerazione (`documento.anno`) | `documenti-lettura.test.ts` › "le ricevute emesse si filtrano per anno di numerazione" |
| R4 | Il backend combina `anno` in AND con `da`/`a` e con gli altri filtri; senza `anno` le tre rotte rispondono come oggi, su tutto lo storico | `incontri-lettura.test.ts` › "anno e intervallo si combinano; senza anno tutto lo storico" |
| R5 | Un `anno` non valido (non intero, fuori da 2000-2100) risponde 400 | `incontri-lettura.test.ts` › "anno non valido: 400" |
| R6 | Incontri (admin, socio, istruttore), Resoconti (admin e istruttore) e la scheda Ricevute emesse mandano in automatico `anno` = anno corrente. Se l'utente imposta il filtro da/a (anche uno solo dei due estremi), `anno` non viene mandato, così l'intervallo può stare in qualsiasi anno. Nessun selettore Anno nell'interfaccia | Manuale: con dati di due anni, aprire ogni pagina (solo anno corrente), poi impostare un intervallo nell'anno precedente (compaiono quelle righe) |
| R7 | Le due viste "da fare", cioè Resoconti con i soli incontri da rendicontare e la scheda Crea ricevuta, non mandano `anno`: mostrano tutto ciò che resta da fare, di qualsiasi anno aperto | Manuale: a gennaio un incontro di dicembre da rendicontare compare in Resoconti senza toccare filtri |
| R7-bis | In Resoconti (switch spento o acceso, admin e istruttore) e in Crea ricevuta, senza date, **in cima alla lista** stanno i sospesi degli anni precedenti: gli incontri con istruttore non rendicontati e le voci non ancora in ricevuta, datati prima dell'anno in corso, in ordine di data crescente (prima il più vecchio); sotto, il resto con l'ordine di sempre. Con lo switch acceso di Resoconti quei sospesi compaiono anche se la lista è sull'anno in corso. Parametro `sospesi_in_testa=1` su `GET /api/incontri` e `GET /api/documenti/voci`; con un intervallo da/a il frontend non lo manda. Aggiunto il 2026-11-29 su richiesta di Luca durante il test | `incontri-lettura.test.ts` › "i sospesi degli anni precedenti stanno in testa, dal più vecchio, e con anno sono compresi"; `documenti-lettura.test.ts` › "le voci da registrare degli anni precedenti stanno in testa, dalla più vecchia"; manuale: con i dati del seed, i due incontri di dicembre di Conti sono le prime righe di Resoconti (Bianchi), e in Crea ricevuta vengono prima la voce di Galli dell'anno A-2 e poi la ricarica di Conti |

### Chiusura dell'anno

| # | Requisito | Test |
|---|---|---|
| R8 | `GET /api/anni` (ogni ruolo autenticato) elenca gli anni dal primo con dati all'anno corrente, dal più recente, ciascuno con `chiuso` e, se chiuso, `chiuso_il`. Serve al frontend per sapere quali righe sono in un anno chiuso (R17) e a Impostazioni per l'elenco degli anni | `anni.test.ts` › "elenca gli anni dal primo con dati all'anno corrente" |
| R9 | `GET /api/anni/:anno/verifica-chiusura` (solo admin) restituisce ciò che impedisce la chiusura: gli incontri con istruttore ancora da rendicontare e, a modulo ricevute attivo, le voci ancora da registrare (ricariche, tesseramenti, incontri non coperti da voucher), datati in quell'anno | `anni.test.ts` › "la verifica elenca incontri da rendicontare e voci da registrare dell'anno" |
| R10 | La verifica non elenca le voci da registrare quando il modulo ricevute è spento | `anni-senza-ricevute.test.ts` › "a modulo ricevute spento la verifica non guarda le voci" (file a parte: il modulo si sceglie all'avvio del backend) |
| R11 | `POST /api/anni/:anno/chiusura` (solo admin) chiude un anno **precedente** a quello corrente e registra chi e quando. Rifà la verifica di R9 nella stessa transazione: se resta qualcosa da fare risponde 409 con l'elenco; 409 anche per l'anno corrente o futuri e per un anno già chiuso | `anni.test.ts` › "chiusura: 409 se resta qualcosa da fare, per l'anno corrente e se già chiuso; altrimenti chiude" |
| R12 | Verifica e chiusura da socio o istruttore rispondono 403 | `anni.test.ts` › "socio e istruttore non verificano né chiudono un anno: 403" |
| R13 | Creare, modificare o eliminare un incontro con data (vecchia o nuova) in un anno chiuso risponde 409, per ogni ruolo; lo stesso per segnarlo come rendicontato. Vale anche per lo spostamento di data dentro un anno chiuso | `anni.test.ts` › "incontri in un anno chiuso: creazione, modifica, spostamento, eliminazione e rendicontazione a 409" |
| R14 | Registrare una ricarica con `data_movimento` in un anno chiuso risponde 409 | `anni.test.ts` › "ricarica datata in un anno chiuso: 409" |
| R15 | Registrare un tesseramento con `data_rinnovo` in un anno chiuso, o correggere il numero di tessera di un rinnovo datato in un anno chiuso, risponde 409 | `anni.test.ts` › "rinnovo e correzione del numero in un anno chiuso: 409" |
| R16 | Emettere una ricevuta che comprende una voce datata in un anno chiuso, o una ricevuta libera con una riga datata in un anno chiuso, risponde 409; l'anteprima risponde allo stesso modo | `anni.test.ts` › "ricevuta con una voce o una riga di un anno chiuso: 409" |
| R17 | Nel frontend, sulle righe di un anno chiuso non compaiono i pulsanti di modifica, eliminazione e rendicontazione, né la casella di selezione in Crea ricevuta; i campi data dei form non propongono date di anni chiusi | Manuale: chiudere il 2025 e scorrere Incontri, Resoconti, Ricevute, Voucher e Tesseramenti |
| R18 | Tutto ciò che sta in un anno chiuso resta leggibile come prima: elenchi, dettaglio, PDF delle ricevute, saldo del voucher | `anni.test.ts` › "dopo la chiusura letture, PDF e saldo invariati" |
| R19 | **Procedura di chiusura** in Impostazioni (solo admin): card "Anni" con l'elenco degli anni e il loro stato; su un anno passato aperto, "Chiudi l'anno" lancia la verifica (R9). Se resta qualcosa da fare, la procedura mostra l'elenco (incontri da rendicontare per istruttore, voci da registrare per socio) e non permette di proseguire. Se non resta niente, chiede conferma; solo alla conferma chiude (R11) | Manuale: chiudere un anno con un incontro da rendicontare (bloccato, elencato), rendicontarlo, ripetere (conferma e chiusura) |
| R20 | La chiusura è definitiva: non esiste un modo di riaprire un anno, né nell'API né nell'interfaccia | `anni.test.ts` › "un anno chiuso non si riapre: nessuna rotta di riapertura" |

### Eliminazione di un socio

| # | Requisito | Test |
|---|---|---|
| R21 | Un socio che ha almeno un incontro, un movimento sul voucher o un tesseramento, di qualsiasi anno, non si elimina: `DELETE /api/soci/:id` risponde 400 con quanti ne ha, come fa oggi per i rendicontati e le voci in ricevuta. Si elimina solo una scheda senza storico (anche con un voucher vuoto) | `attivita-soci.test.ts` › "un socio con incontri, movimenti o tesseramenti non si elimina"; `attivita-soci.test.ts` › "un socio senza storico si elimina, voucher vuoto compreso" |

Chi è coinvolto: l'admin chiude gli anni; tutti i ruoli vedono gli elenchi
sull'anno corrente e, sugli anni chiusi, le righe senza pulsanti.

## Modello dati

Migrazione `006_storico_per_anno.sql`:

```sql
CREATE TABLE IF NOT EXISTS anno_chiuso (
  anno       INTEGER PRIMARY KEY,
  chiuso_il  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  chiuso_da  VARCHAR(255)          -- `sub` dell'admin, come documento.emesso_da
);

-- Ordinamento di default della lista globale degli incontri
-- (incontri.service.ts:241-247): con LIMIT, Postgres legge le prime righe
-- dell'indice invece di ordinare tutto il filtrato.
CREATE INDEX IF NOT EXISTS idx_incontro_data_creato
  ON incontro(data_incontro DESC, created_at DESC);

-- Sostituito dal precedente, di cui è un prefisso.
DROP INDEX IF EXISTS idx_incontro_data;
```

Il `DROP INDEX` è l'unica operazione non additiva, dichiarata qui come la 005
dichiarava le sue: un indice non è un contratto con il codice, e la release
precedente continua a funzionare identica (usa il nuovo indice al suo posto).

Le ricevute non hanno bisogno di indici nuovi: filtrare per `anno` usa
`uq_documento_anno_numero (anno, numero)`, nello stesso ordine con cui
l'elenco le restituisce (`documenti.service.ts:410`). Fatturazione e Resoconti
hanno già indici per data (`idx_movimento_ricarica_data`,
`idx_tesseramento_data`, `idx_incontro_da_rendicontare`).

## API

| Metodo e percorso | Chi | Corpo / parametri | Risposta |
|---|---|---|---|
| `GET /api/anni` | ogni ruolo autenticato | — | `[{ anno, chiuso, chiuso_il? }]`, dal più recente |
| `GET /api/anni/:anno/verifica-chiusura` | admin | — | `{ chiudibile, incontri_da_rendicontare: [...], voci_da_registrare: [...] }`; il secondo elenco solo a modulo ricevute attivo |
| `POST /api/anni/:anno/chiusura` | admin | — | 201 con la riga di `anno_chiuso`; 409 con lo stesso corpo della verifica se resta qualcosa da fare; 409 se anno corrente, futuro o già chiuso; 403 per gli altri ruoli |
| `GET /api/incontri` | come oggi | `anno` facoltativo; `sospesi_in_testa=1` (R7-bis) | come oggi |
| `GET /api/documenti/voci`, `GET /api/documenti` | come oggi | `anno` facoltativo; `sospesi_in_testa=1` solo sulle voci (R7-bis) | come oggi; a modulo ricevute spento restano 404 |
| `DELETE /api/soci/:id` | come oggi | — | 400 anche per un socio con storico (R21) |

Le scritture rifiutate per anno chiuso rispondono **409** con un messaggio che
nomina l'anno ("Il 2025 è chiuso: i suoi dati non si modificano più"). Le
rotte esistenti non cambiano forma. Da allineare `backend/docs/openapi.yaml` e
`bruno/`.

## Interfaccia

- **Nessun selettore Anno.** `ElencoIncontri` (Incontri, Resoconti admin,
  Resoconto istruttore) e la scheda Ricevute emesse aggiungono `anno` alla
  richiesta quando da/a sono vuoti; un suggerimento sotto il filtro per date
  dice "Senza date: anno in corso" (testo da rifinire), così chi cerca un anno
  passato sa che deve usare le date.
- **Viste "da fare"** (R7): Resoconti con i soli da rendicontare e Crea
  ricevuta restano su tutti gli anni aperti.
- **Sospesi in cima** (R7-bis): in Resoconti, con lo switch spento o acceso, e
  in Crea ricevuta, senza date, le righe ancora da fare degli anni precedenti
  sono le prime della lista, dalla più vecchia. Nessuna etichetta: basta l'ordine.
- **Anni chiusi**: righe identiche, senza pulsanti di modifica (R17).
- **Impostazioni** (admin): card "Anni" con la procedura di chiusura (R19).
- **Soci**: il messaggio di "Elimina" spiega che una scheda con storico non si
  cancella (R21).
- **Manuale** (`frontend/src/manuale/sezioni.tsx`): elenchi sull'anno in corso
  e uso delle date per gli anni passati, per tutti; chiusura dell'anno per
  l'admin; nuova regola di eliminazione del socio.

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Dove sta il default "anno corrente" | Nel frontend, che manda `anno` solo quando da/a sono vuoti; senza `anno` il backend risponde su tutto lo storico | Deciso da Luca il 2026-11-24: un intervallo da/a può stare in un altro anno, e AND con l'anno corrente lo svuoterebbe. Le API restano compatibili con i client e i test di oggi |
| Selettore Anno | Nessuno: per gli anni passati si usa da/a | Deciso da Luca il 2026-11-24 |
| Come si filtra per anno | Intervallo `>= 1 gennaio AND <= 31 dicembre` sulla data; per le ricevute `anno = :anno` | Un intervallo usa gli indici sulla data, `EXTRACT(YEAR ...)` no; le ricevute hanno già l'anno in chiave |
| Sola lettura degli anni passati | Regola applicativa con la tabella `anno_chiuso`, non struttura delle tabelle | Stesso schema delle protezioni esistenti (incontro rendicontato, voce emessa), migrazione additiva |
| Codice HTTP per l'anno chiuso | 409 | Concordato con Luca il 2026-11-23; la richiesta è valida, è lo stato del dato a impedirla |
| Condizione per chiudere un anno | Nessun incontro con istruttore da rendicontare e, a modulo ricevute attivo, nessuna voce da registrare, in quell'anno | Deciso da Luca il 2026-11-24. Gli incontri senza istruttore non contano: la rendicontazione passa sempre da un istruttore (`ResocontiAdminPage.tsx`), quindi bloccherebbero la chiusura per sempre |
| Verifica e chiusura | Due passi: verifica (sola lettura) e chiusura, che rifà la verifica nella stessa transazione | La procedura mostra cosa manca prima di chiedere conferma; la seconda verifica copre ciò che cambia fra le due chiamate |
| Punto unico del controllo sulle scritture | `annoAperto(data, q)` in `service/anni.service.ts`, chiamata dentro la transazione di ogni scrittura datata | Un solo posto da cambiare; dentro la transazione per leggere lo stesso istante delle scritture |
| Chiusura concorrente a una scrittura | Le scritture prendono `pg_advisory_xact_lock_shared` sull'anno, la chiusura `pg_advisory_xact_lock` | Senza, una scrittura iniziata prima della chiusura potrebbe finire dopo, dentro un anno già chiuso |
| Quali anni si chiudono | Solo quelli precedenti all'anno corrente | Chiudere l'anno in corso bloccherebbe il lavoro di oggi |
| Movimenti generati da un incontro | Seguono il controllo dell'incontro | Nascono e cambiano solo insieme all'incontro |
| Saldo del voucher | Somma di tutti i movimenti, anni chiusi compresi | Il credito non scade a fine anno (deciso da Luca il 2026-11-23) |
| Eliminazione del socio | Bloccata da qualunque incontro, movimento o tesseramento, di qualsiasi anno; resta 400 come il controllo di oggi | Chiesto da Luca il 2026-11-24: la cascata non deve poter cancellare uno storico. 400 e non 409 per non avere due codici diversi nello stesso controllo |
| Viste "da fare" (R7) | Resoconti con i soli da rendicontare e Crea ricevuta non mandano `anno` | Deciso da Luca il 2026-11-25. Con l'anno corrente automatico, a gennaio un incontro di dicembre da rendicontare o una ricarica di dicembre senza ricevuta sparirebbero dalla vista; sono viste in cui le righe spariscono man mano che si lavorano, quindi restano poche anche senza anno |
| Sospesi degli anni precedenti (R7-bis) | In cima alla lista in Resoconti (switch spento o acceso) e in Crea ricevuta; non nella pagina Incontri | Chiesto da Luca il 2026-11-29 durante il test: in fondo alla lista, dopo un anno di righe, una ricarica di dicembre o un incontro da rendicontare non si vedono. Basta l'ordine, senza etichette, con i sospesi per data crescente (Luca, stesso giorno: prima il 2024, poi il 2025); la pagina Incontri resta sull'anno in corso perché non è una vista di lavoro |
| Riapertura di un anno (R20) | Non esiste: la chiusura è definitiva | Deciso da Luca il 2026-11-25: la procedura verifica prima di chiudere che non resti niente da fare, quindi non c'è motivo di riaprire |
| Numero di tessera di un rinnovo in un anno chiuso (R15) | Non si corregge più, anche se la tessera è ancora in corso | Deciso da Luca il 2026-11-25: il numero cambia ogni anno, quello di un anno chiuso non cambia mai |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Partizionare `incontro`, `movimento_voucher`, `documento` per anno | Con i volumi di una ASD (migliaia di righe l'anno) non dà guadagni oltre al filtro per anno. Costa molto: la chiave primaria deve includere la data, la FK `movimento_voucher.incontro_id` diventa composita, la conversione non è una migrazione additiva, e ogni anno serve una partizione nuova. Da riconsiderare solo se una tabella arriva a milioni di righe |
| Partizionare per club | Ogni club ha già il proprio database: non c'è niente da separare |
| Viste materializzate per gli elenchi (proposta da Luca il 2026-11-24) | In Postgres non si aggiornano da sole: servono `REFRESH MATERIALIZED VIEW` dopo ogni scrittura o a intervalli, e nel frattempo un incontro appena salvato non compare nell'elenco. Non servono alle scritture, che passano comunque dalle tabelle. I calcoli pesanti che potrebbero ospitare (saldo del voucher, voci da registrare) a questi volumi costano millisecondi con gli indici esistenti. Una vista semplice (non materializzata) potrebbe solo accorciare l'SQL di `listVoci`, senza guadagno di velocità |
| Selettore Anno negli elenchi | Escluso da Luca il 2026-11-24: un filtro in più; da/a basta per gli anni passati |
| Default "anno corrente" applicato dal backend | Cambierebbe il significato di rotte già usate da client e test; il default è una scelta di presentazione |
| Filtrare con `EXTRACT(YEAR FROM data) = :anno` | Non usa gli indici sulla data |
| Chiudere l'anno con un avviso invece che con un blocco su ciò che resta da fare | Luca il 2026-11-24: non si chiude un anno con rendicontazioni o ricevute in sospeso |
| Spostare o cancellare i dati degli anni chiusi | Le ricevute hanno obblighi di conservazione e i dati pesano pochi MB; leggerli resta utile |
| Saldo di apertura del voucher alla chiusura | Tenuto fuori da Luca il 2026-11-23: serve solo se si spostano i movimenti vecchi |
| Riapertura di un anno da parte dell'admin | Scartata da Luca il 2026-11-25: i controlli prima della chiusura le tolgono senso |
| Viste "da fare" sull'anno corrente con un avviso sulle righe rimaste negli anni precedenti | Più complicata di non filtrarle per anno, per mostrare le stesse righe |

## Rischi e impatti

- **Eliminazione dei soci più restrittiva (R21)**: una scheda creata per
  errore con qualche incontro non si cancella più; va prima tolto ciò che
  contiene, finché la riga lo permette. È il comportamento voluto.
- **Seed e test**: `scripts/seed/` crea dati datati: va verificato che nessun
  passo cada in un anno chiuso (il seed non chiude anni) e che non elimini soci
  con storico. I test esistenti non passano `anno` e non chiudono anni; l'unico
  che elimina un socio (`documenti-emissione.test.ts` › "un socio con voci
  documentate non si elimina") resta valido.
- **Utenti abituati a vedere tutto**: l'apertura sull'anno corrente nasconde
  gli anni precedenti finché non si impostano le date; mitigato dal
  suggerimento sotto il filtro e dal manuale.
- **Anno chiuso per errore**: la chiusura è definitiva (R20). Mitigato dalla
  verifica che blocca finché resta qualcosa da fare e dalla conferma esplicita
  (R19).
- **Documentazione da allineare**: `docs/readme/funzionalita.md`,
  `docs/readme/ruoli-e-permessi.md`, `docs/readme/voucher-tesseramento-ricevute.md`,
  `backend/src/db/migrations/README.md` (eccezione del `DROP INDEX`),
  `backend/docs/openapi.yaml`, `bruno/`, il manuale, la tabella degli
  endpoint in `AGENTS.md`.

## Test dell'utente

*(da compilare)*

## Verifica

*(da compilare dopo il test dell'utente)*
