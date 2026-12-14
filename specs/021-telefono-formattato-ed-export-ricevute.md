# 021 — Numero di telefono salvato senza spazi e mostrato formattato; ricevute scaricate in un file zip

## Stato

- [ ] Draft
- [x] Approvata (Luca, 2026-12-13)
- [x] In test (utente)
- [ ] Completata

**Versioni**: `backend 3.5.0` (telefono, migrazione 009, rotta dell'archivio).
Il frontend sale di un solo minor insieme alla spec 022, implementata sullo
stesso branch `feature/spec-022` per scelta di Luca: il bump lo fa la 022 alla
fine. L'authorizer non si tocca.

La spec ha due parti indipendenti, chieste insieme da Luca il 2026-12-13:
**Parte 1** il telefono (R1–R9, con R9-bis e R9-ter), **Parte 2** l'archivio zip delle ricevute
(R10–R24, con R11-bis e R20-bis/ter). Si possono approvare e implementare anche separatamente.

## Problema

### Parte 1 — il telefono

Il telefono del socio (`socio.telefono`, `VARCHAR(50)`) si salva **come
l'admin lo digita**: `createSocio` e `updateSocio` lo scrivono tale e quale,
senza nemmeno togliere gli spazi in testa e in coda. Lo stesso numero finisce
in archivio in forme diverse, `3331234567`, `333 1234567`, `333-123-4567`,
`+39 333 1234567` (è la forma del seed), e nella tabella **Soci** e nella card
**Utenti - Soci** di Impostazioni si leggono una accanto all'altra.

La forma diversa pesa anche sulla **ricerca**: la ricerca degli elenchi
confronta parola per parola a inizio parola (`util/ricerca.ts`), quindi chi
cerca `333 123` non trova `3331234567`, e chi cerca `3331234567` non trova
`333 123 4567`.

Una stringa vuota, poi, si salva come `''` e non come `NULL`: il frontend
manda `telefono: ''` quando il campo è vuoto.

### Parte 2 — le ricevute fuori dall'applicazione

Le ricevute emesse si scaricano **una per volta**, dall'icona della riga in
**Ricevute › Ricevute emesse**. Quando l'admin deve consegnarle tutte, al
commercialista a fine anno o a fine mese, o archiviarle fuori da Clubby, deve
aprirle e salvarle a mano una alla volta. Non c'è un modo di prendere le
ricevute selezionate, né quelle di un anno o di un mese, in un file solo.

## Obiettivo

1. Ogni telefono è salvato **senza spazi né separatori** (`3331234567`,
   `+393331234567`), qualunque sia la forma in cui è stato digitato, e quelli
   già in archivio vengono allineati da una migrazione. Dove si legge, un
   cellulare italiano si mostra **formattato**, `333 123 4567` (`+39 333 123
   4567` con il prefisso). La ricerca toglie gli spazi dal numero cercato, così
   confronta la stessa forma che è salvata.
2. L'admin scarica in un file zip le ricevute selezionate nell'elenco, oppure
   con un'estrazione rapida tutte quelle di un anno o di un mese.

## Fuori perimetro

- **Validare che il numero esista** o che sia un cellulare: si uniforma la
  forma, non si verifica il numero.
- **Un formato di visualizzazione per i numeri esteri e per i fissi**: si
  salvano senza spazi come tutti, e si mostrano come sono salvati (R6).
  L'esempio di Luca, `XXX XXX XXXX`, è la forma di un cellulare italiano a 10
  cifre, e i soci danno quasi sempre il cellulare.
- **Formattare mentre si digita** nel campo: il campo si apre con il numero
  formattato e il backend toglie gli spazi al salvataggio (vedi Decisioni).
- **Il telefono nell'authorizer**: lì non c'è (spec 007, l'anagrafica è del
  socio), quindi non c'è niente da allineare.
- **Archivio zip per il socio**: la richiesta è solo per l'admin. Il socio
  continua a scaricare le proprie ricevute una per volta dai suoi movimenti.
- **Rigenerare i PDF**: lo zip contiene i PDF **conservati** al momento
  dell'emissione (`documento.contenuto`), non una nuova stampa. Una ricevuta
  emessa non cambia, nemmeno se nel frattempo è cambiata l'intestazione.
- **Un intervallo libero di date nell'estrazione rapida**: per quello c'è già
  la selezione nell'elenco filtrato da/a.
- **Invio dello zip per email**: si scarica e basta.

## Requisiti

### Parte 1 — telefono

| # | Requisito | Test |
|---|---|---|
| R1 | Al salvataggio di un socio (`POST /api/soci`, `PATCH /api/soci/:id`) il backend salva il telefono **senza spazi**: toglie tutti gli spazi (in testa, in coda e in mezzo) e i separatori punto, trattino, barra e parentesi. `333 123-4567` → `3331234567` | `soci-telefono.test.ts` › "salva il telefono senza spazi, punti, trattini, barre e parentesi" |
| R2 | Il `+` resta solo in testa, e il prefisso `0039` si salva come `+39`: `0039 333 1234567` → `+393331234567`, `+39 333 123 4567` → `+393331234567` | `soci-telefono.test.ts` › "il prefisso resta in testa, 0039 diventa +39" |
| R3 | Vale per ogni numero, non solo per i cellulari: un fisso o un estero si salva anch'esso senza spazi (`02 1234567` → `021234567`, `+44 20 7946 0958` → `+442079460958`) | `soci-telefono.test.ts` › "fissi ed esteri si salvano senza spazi come i cellulari" |
| R4 | Un telefono vuoto o di soli spazi si salva come `NULL`, non come stringa vuota | `soci-telefono.test.ts` › "un telefono vuoto si salva come null" |
| R5 | Un telefono con caratteri diversi da cifre, spazi, `. - / ( )` e un `+` iniziale risponde **400** con il messaggio "Il telefono può contenere solo cifre, spazi e + . - / ( )", e il socio non cambia. Il form lo mostra nell'avviso d'errore | `soci-telefono.test.ts` › "rifiuta un telefono con lettere o con un + in mezzo, 400, socio invariato" |
| R6 | Dove il telefono si legge (tabella **Soci**, card **Utenti - Soci** di Impostazioni) un numero salvato di 10 cifre si mostra `333 123 4567`, uno `+39` seguito da 10 cifre `+39 333 123 4567`; ogni altro numero si mostra come è salvato | Controllo manuale: tre soci con `3331234567`, `+393331234567` e `021234567`, tabella Soci e card Utenti - Soci mostrano `333 123 4567`, `+39 333 123 4567` e `021234567`. La funzione `formattaTelefono` ha i suoi casi in `frontend/src/utils/telefono.ts` (vedi *Rischi*, test del frontend) |
| R7 | Il campo **Telefono** del form Modifica socio si apre con il numero formattato come in R6; al salvataggio il backend toglie gli spazi (R1) | Controllo manuale: Modifica socio su `3331234567`, il campo mostra `333 123 4567`, Salva senza toccarlo, in database resta `3331234567` |
| R8 | La migrazione `009_telefono_senza_spazi.sql` applica R1, R2 e R4 ai telefoni già salvati: toglie spazi e separatori, scrive `0039` come `+39`, mette a `NULL` quelli vuoti; non tocca quelli con lettere o altri caratteri non ammessi | `soci-telefono.test.ts` › "la migrazione 009 porta i casi della tabella alla colonna dopo, come le API" (scrive i casi direttamente nel database, esegue il file della migrazione due volte e confronta) |
| R9 | La migrazione applica **la stessa regola** del backend: un numero salvato dalla release nuova e uno allineato dalla migrazione, digitati uguali, sono identici | `soci-telefono.test.ts` › "ogni caso della tabella della migrazione, salvato dalle API, dà il valore della colonna dopo" (la tabella è la stessa del controllo di R8) |
| R9-bis | Nella ricerca dell'elenco **Soci** (admin), una ricerca fatta di sole cifre, spazi, separatori e un `+` iniziale è un numero di telefono: se ne tolgono spazi e separatori **prima** di cercare, e si confronta con il telefono salvato in qualunque punto. `333 123`, `333123`, `333-123` e `4567` trovano tutti `3331234567`. Una ricerca con lettere resta la ricerca per parole di oggi (nome, cognome, email) | `soci-telefono.test.ts` › "una ricerca di sole cifre toglie gli spazi e trova il telefono in qualunque punto"; per l'istruttore, che non vede il telefono, `soci-telefono.test.ts` › "un istruttore non cerca sul telefono" |
| R9-ter | La stessa regola vale nella card **Utenti - Soci** di Impostazioni (`GET /api/admin/users?q=`) | `soci-telefono.test.ts` › "la ricerca degli account con sole cifre toglie gli spazi e trova il telefono" |

Chi è coinvolto: l'admin, in **Soci** (form Nuovo / Modifica socio, tabella,
ricerca) e in **Impostazioni › Utenti - Soci** (colonna e ricerca). Socio e
istruttore non vedono il telefono di nessuno (spec 007).

### Parte 2 — archivio zip

| # | Requisito | Test |
|---|---|---|
| R10 | `POST /api/documenti/archivio` con `{ ids: [...] }` risponde con un file zip che contiene il PDF conservato di ciascuna ricevuta indicata, un file per ricevuta | `documenti-archivio.test.ts` › "lo zip delle ricevute indicate contiene un PDF per ciascuna, identico al download singolo" |
| R11 | Con `{ anno }` lo zip contiene tutte le ricevute di quell'anno di numerazione, di soci e libere | `documenti-archivio.test.ts` › "con anno contiene tutte le ricevute dell'anno, anche le libere, e nessuna di altri anni" |
| R11-bis | Con `{ anno, socio_id }` (anche con `mese`) lo zip contiene le sole ricevute del periodo intestate a quel socio; le libere, che non hanno socio, restano fuori | `documenti-archivio.test.ts` › "con socio_id contiene solo le ricevute del periodo di quel socio, senza le libere" |
| R12 | Con `{ anno, mese }` (1–12) lo zip contiene le sole ricevute con `data_documento` in quel mese di quell'anno | `documenti-archivio.test.ts` › "con anno e mese contiene solo le ricevute di quel mese" |
| R13 | Ogni file nello zip si chiama come il download singolo (`ricevuta_<anno>_<numero>.pdf`), e i file sono in ordine di anno e numero, dopo `elenco.csv` | `documenti-archivio.test.ts` › "i nomi dei file sono quelli del download singolo, in ordine di numero" |
| R14 | La risposta ha `Content-Type: application/zip` e `Content-Disposition: attachment` con il nome dello zip: `ricevute_<anno>.zip`, `ricevute_<anno>_<mm>.zip`, con `_<cognome>_<nome>` in coda se c'è `socio_id` (senza accenti né spazi), `ricevute_selezionate_<aaaa-mm-gg>.zip` per la selezione | `documenti-archivio.test.ts` › "nome dello zip per anno, per mese, per socio e per selezione" |
| R15 | Solo l'admin: un socio o un istruttore ricevono **403**, anche per le proprie ricevute | `documenti-archivio.test.ts` › "socio e istruttore ricevono 403, anche indicando una propria ricevuta" |
| R16 | Con il modulo Ricevute spento la rotta risponde **404** | `moduli-spenti.test.ts` › "con il modulo ricevute spento tutte le sue rotte rispondono 404" (la rotta nuova aggiunta all'elenco di `moduli.ts`) |
| R17 | Corpo non valido → **400**: `ids` e `anno` insieme, nessuno dei due, `socio_id` con `ids` o senza `anno`, `ids` vuoto o con più di 1000 elementi, `mese` senza `anno`, `mese` fuori da 1–12, `anno` non intero | `documenti-archivio.test.ts` › "rifiuta i corpi non validi con 400" |
| R18 | Un id che non corrisponde a nessuna ricevuta, o un `socio_id` che non corrisponde a nessun socio → **404** per tutta la richiesta, che non restituisce uno zip parziale; un id ripetuto vale una volta sola | `documenti-archivio.test.ts` › "un id inesistente dà 404, un id ripetuto compare una volta" |
| R19 | Un anno o un mese senza ricevute → **404** con il messaggio "Nessuna ricevuta emessa in …", invece di uno zip vuoto | `documenti-archivio.test.ts` › "un periodo senza ricevute dà 404 con il messaggio" |
| R20 | Il backend non tiene in memoria tutto l'archivio: legge i PDF dal database a gruppi e scrive lo zip sulla risposta man mano (vedi Decisioni) | `documenti-archivio.test.ts` › "molte ricevute in un archivio solo: tutte, nell'ordine giusto" (45 ricevute, più gruppi di lettura); la memoria si controlla a mano: `docker stats` sul backend durante lo scaricamento di un anno con molte ricevute |
| R20-bis | Ogni zip contiene anche `elenco.csv`, una riga per ricevuta nello stesso ordine dei PDF, con le colonne **Numero** (`N/AAAA`), **Data** (`gg/mm/aaaa`), **Intestatario**, **Causale**, **Importo** e **File** (il nome del PDF nello zip) | `documenti-archivio.test.ts` › "lo zip contiene elenco.csv con una riga per ricevuta e i dati del database" |
| R20-ter | `elenco.csv` si apre con Excel in italiano senza passare dall'importazione: UTF-8 con BOM, separatore `;`, importi con la virgola decimale e senza simbolo (`50,00`), testi fra virgolette quando contengono `;`, virgolette o a capo; un testo che comincia con `=`, `+`, `-` o `@` è preceduto da un apostrofo, perché Excel non lo esegua come formula | `documenti-archivio.test.ts` › "elenco.csv: BOM, punto e virgola, virgola decimale, virgolette e formule neutralizzate" |
| R21 | In **Ricevute › Ricevute emesse** l'admin ha il bottone **Scarica selezionate (N)** accanto a **Invia selezionate (N)**: scarica lo zip delle ricevute selezionate, spento senza selezione | Controllo manuale: selezionare tre ricevute, Scarica selezionate (3), aprire lo zip e trovare i tre PDF |
| R22 | Accanto c'è **Scarica per periodo…**, che apre una finestra con **Anno** (gli anni di `GET /api/anni`, l'ultimo proposto) e **Mese** (*Tutto l'anno* o un mese), il numero di ricevute del periodo scelto, e il bottone **Scarica**, spento se il periodo non ne ha | Controllo manuale: aprire Scarica per periodo…, scegliere un mese con ricevute e uno senza, verificare numero e bottone, scaricare e aprire lo zip |
| R23 | L'estrazione per periodo segue il **filtro per socio** sopra l'elenco: senza socio scelto prende tutte le ricevute del periodo, di ogni socio e libere; con un socio scelto, solo le sue. Le date da/a dell'elenco non contano. La finestra dice quale dei due casi vale ("Tutte le ricevute del periodo" / "Solo le ricevute di Rossi Mario") | Controllo manuale: Scarica per periodo… senza socio nel filtro (lo zip ha anche le ricevute degli altri soci e le libere), poi con un socio scelto (solo le sue) |
| R24 | Il manuale (sezione *Ricevute* dell'admin) descrive Scarica selezionate e Scarica per periodo…, e la sezione *Soci* dice che il telefono si scrive con o senza spazi, si mostra come `333 123 4567` e si cerca anche con le sole cifre | Controllo manuale: pagina Manuale, sezioni `admin-ricevute` e `admin-soci` |

## Modello dati

**Nessuna variazione di schema.** `socio.telefono` resta `VARCHAR(50)`
nullable.

Una migrazione **di soli dati**, `backend/src/db/migrations/009_telefono_senza_spazi.sql`:

```sql
-- Spec 021: i telefoni già salvati nella forma che il backend usa da questa
-- release: senza spazi né separatori, 0039 scritto +39. Stessa regola di
-- normalizzaTelefono (backend/src/util/telefono.ts). Un telefono con
-- caratteri non ammessi (lettere) resta com'è: la migrazione non indovina.
UPDATE socio SET telefono = NULL WHERE btrim(telefono) = '';

UPDATE socio
   SET telefono = n.nuovo
  FROM (
    SELECT id,
           regexp_replace(
             regexp_replace(telefono, '[\s.\-/()]', '', 'g'),
             '^0039', '+39') AS nuovo
      FROM socio
     WHERE telefono IS NOT NULL
       AND telefono ~ '^\s*\+?[0-9\s.\-/()]+$'
  ) n
 WHERE socio.id = n.id
   AND socio.telefono IS DISTINCT FROM n.nuovo;
```

(La forma esatta si scrive in implementazione; quella sopra mostra la regola.
Va provata su un database con i casi della tabella qui sotto prima del primo
Promote.)

Casi della migrazione, gli stessi che R9 verifica dalle API:

| prima | dopo | si mostra (R6) |
|---|---|---|
| `3331234567` | `3331234567` | `333 123 4567` |
| `333 1234567` | `3331234567` | `333 123 4567` |
| `333-123-4567` | `3331234567` | `333 123 4567` |
| `333.123.4567` | `3331234567` | `333 123 4567` |
| `(333) 123 4567` | `3331234567` | `333 123 4567` |
| `  333 123 4567  ` | `3331234567` | `333 123 4567` |
| `+39 333 1234567` | `+393331234567` | `+39 333 123 4567` |
| `0039 3331234567` | `+393331234567` | `+39 333 123 4567` |
| `02 1234567` | `021234567` | `021234567` |
| `+44 20 7946 0958` | `+442079460958` | `+442079460958` |
| `333 1234567 (mamma)` | invariato | invariato |
| `''`, `'   '` | `NULL` | — |

È una modifica di dati, non di schema: la regola "solo aggiunte" di AGENTS.md
non la riguarda (il codice della release precedente legge un telefono senza
spazi come qualsiasi altra stringa, e lo mostra così finché non arriva il
frontend nuovo). È però **irreversibile**: la forma originale si perde. Il
trigger `trg_socio_updated_at` aggiorna `updated_at` dei soci toccati, ed è
corretto così: la riga è cambiata.

Prima del Promote di ogni club si può vedere cosa cambierà, con la query di
anteprima in *Test dell'utente*.

## API

### Modificati

`POST /api/soci` e `PATCH /api/soci/:id`: il campo `telefono` si salva senza
spazi come in R1–R5, e la risposta restituisce il valore salvato, senza spazi.
400 per un telefono con caratteri non ammessi. Il formato di lettura è del
frontend: le API restituiscono sempre la forma salvata (`GET /api/soci`,
`GET /api/admin/users`).

`GET /api/soci?q=` e `GET /api/admin/users?q=`: una ricerca di sole cifre si
confronta con il telefono dopo averne tolto spazi e separatori (R9-bis,
R9-ter).

### Nuovo: `POST /api/documenti/archivio`

Solo admin, modulo Ricevute (404 se spento).

Corpo, una delle due forme:

```json
{ "ids": ["<uuid>", "..."] }
{ "anno": 2026 }
{ "anno": 2026, "mese": 3 }
{ "anno": 2026, "mese": 3, "socio_id": "<uuid>" }
```

Risposta 200: il file zip, `Content-Type: application/zip`,
`Content-Disposition: attachment; filename="ricevute_2026_03.zip"`. Dentro, i
PDF conservati con il nome del download singolo, più `elenco.csv` (R20-bis).

Errori: 400 corpo non valido (R17), 403 non admin (R15), 404 id inesistente
(R18) o periodo vuoto (R19).

`POST` e non `GET`: la selezione può contare centinaia di id, che non stanno in
un URL; e le due forme stanno nella stessa rotta perché producono la stessa
cosa. La rotta va in `ROUTES` **prima** di `/api/documenti/([^/]+)$`, come
`voci` e `anteprima`, altrimenti `archivio` verrebbe letto come un id.

Il numero di ricevute del periodo, che la finestra mostra (R22), viene da
`GET /api/documenti` esistente con `da`/`a` del mese (o `anno`), `socio_id` se
scelto, e `limit=1`:
nessuna rotta nuova per contarle.

Da aggiornare nello stesso passaggio: `backend/docs/openapi.yaml`, `bruno/`, la
tabella degli endpoint in `AGENTS.md`.

## Interfaccia

### Soci (admin)

- Il campo **Telefono** del form diventa `type="tel"` (tastiera numerica sul
  telefono) con `autoComplete="off"`: l'admin scrive il numero **di un altro**,
  e `autocomplete="tel"` gli proporrebbe il proprio.
- Il campo si apre con il numero formattato (R7); l'admin lo può scrivere con
  o senza spazi, il backend li toglie.
- La colonna Telefono della tabella e quella della card **Utenti - Soci**
  mostrano il numero con `formattaTelefono` (R6), una funzione sola in
  `frontend/src/utils/telefono.ts`.
- Un 400 di R5 si vede nell'avviso d'errore del form, come gli altri.
- Il segnaposto della ricerca resta "Cerca per cognome, nome, email,
  telefono…".

### Ricevute › Ricevute emesse (admin)

Barra sopra la tabella, oggi con il solo **Invia selezionate (N)**:

```
[ Scarica per periodo… ]          [ Scarica selezionate (N) ] [ Invia selezionate (N) ]
```

- **Scarica selezionate (N)**: spento senza selezione, con `title` "Seleziona
  le ricevute da scaricare". Durante lo scaricamento mostra lo stato "in
  corso" (`inCorso`, come gli altri bottoni) e non si ripreme.
- **Scarica per periodo…**: apre una `Modal` con
  - **Anno**: `select` con gli anni di `useAnni` (dal primo con dati a quello
    in corso), preselezionato quello in corso;
  - **Mese**: `select` con *Tutto l'anno* (predefinito) e i dodici mesi;
  - una riga con il numero di ricevute del periodo ("42 ricevute"), o "Nessuna
    ricevuta in marzo 2026";
  - la riga che dice cosa conterrà lo zip: "Tutte le ricevute del periodo, di
    ogni socio" senza socio nel filtro, "Solo le ricevute di Rossi Mario" con un
    socio scelto (R23). Le date da/a dell'elenco non contano;
  - **Annulla** e **Scarica** (spento se il periodo è vuoto).
- Lo zip arriva con `fetch` (serve il token Bearer) e si scarica con il blob e
  un link `download`, riusando `scaricaBlob` di `utils/ricevuta.ts` come il PDF
  singolo; il nome lo dà l'header `Content-Disposition`.
- Su schermo stretto la barra va a capo come oggi; i tre bottoni restano a
  testo (spec 016: le azioni di pagina restano a testo).
- I bottoni ci sono solo per l'admin e solo con il modulo Ricevute, come il
  resto della pagina. Socio e istruttore non vedono niente di nuovo.

### Manuale

`frontend/src/manuale/sezioni.tsx`: sezione `admin-ricevute` (i due bottoni e
cosa contiene lo zip), sezione `admin-soci` (il formato del telefono).

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Forma salvata | Il telefono si salva **senza spazi né separatori**, con il `+` solo in testa e `0039` scritto `+39`; una funzione sola nel backend, `normalizzaTelefono` (`util/telefono.ts`), usata da `createSocio` e `updateSocio` (Luca, 2026-12-13) | Una forma sola nel database: la ricerca confronta cifre con cifre, e un formato di lettura diverso domani si cambia nel frontend senza un'altra migrazione. Le cifre attaccate sono anche la forma dei link `tel:` e di WhatsApp |
| Dove si formatta | Solo **in lettura**, nel frontend, con `formattaTelefono` (`utils/telefono.ts`) | Il formato è una questione di presentazione; il backend resta la sola strada verso il database per la forma salvata |
| Formattare mentre si digita | **No**: il campo si apre formattato, l'admin scrive come vuole, il backend toglie gli spazi | Una maschera che sposta il cursore mentre si scrive o si incolla è il modo più comune di rovinare un campo |
| Numeri non a 10 cifre | Salvati senza spazi come gli altri, mostrati come sono salvati | Un formato sbagliato su un fisso o un estero è peggio di nessun formato; la richiesta riguarda i cellulari |
| Allineare l'esistente | Migrazione SQL di soli dati, numerata come le altre | Gira da sola in ogni club al Promote, prima del rollout, e la sua applicazione resta registrata in `migrazione`; uno script a mano andrebbe ricordato club per club |
| Ricerca per telefono | Una ricerca di sole cifre (con spazi e separatori) perde spazi e separatori **prima** di cercare, e si confronta col telefono in qualunque punto; una ricerca con lettere resta per parole (Luca, 2026-12-13). Le cifre valgono in OR con la ricerca per parole, così trovano ancora il numero di tessera | Così il dato cercato è nella stessa forma di quello salvato. "In qualunque punto" e non "a inizio parola" perché un numero non ha parole: chi ricorda le ultime cifre deve trovarlo |
| Contenuto dello zip | I PDF **conservati** (`documento.contenuto`), non rigenerati | Una ricevuta emessa è un documento che non cambia (spec 003): lo zip deve contenere proprio quello consegnato al socio |
| Una rotta, due forme | `POST /api/documenti/archivio` con `ids` oppure `anno`/`mese`, mescolate = 400 | Producono la stessa cosa; mescolarle è un errore di chi chiama, come `socio_id` + `intestatario` nell'emissione (spec 013) |
| Periodo vuoto | 404 con messaggio, non uno zip vuoto | Uno zip vuoto scaricato sembra un errore e si scopre solo aprendolo |
| Memoria | Zip scritto in streaming sulla risposta, PDF letti dal database a gruppi | Il backend ha 384 MiB di limite (`backend/k8s/deployment.yaml`); un anno di ricevute con un logo da 200 KB arriva a decine di MB, e passando dal corpo base64 attuale peserebbe il doppio |
| Libreria zip | `fflate` (zero dipendenze, streaming), voci **senza compressione** | I PDF sono già compressi: comprimerli di nuovo costa CPU e non guadagna niente. Va aggiunta all'elenco delle dipendenze del backend in AGENTS.md |
| Anno nella finestra | Selettore Anno + Mese **nella finestra di scaricamento** | La spec 015 ha scartato il selettore Anno *negli elenchi*; qui l'anno è proprio la cosa che si sceglie, e non cambia l'elenco |
| Prefisso `+39` | Salvato attaccato (`+393331234567`), mostrato staccato dal resto (`+39 333 123 4567`); `0039` diventa `+39` (Luca, 2026-12-13) | Chi lo scrive vuole il prefisso; staccato, le 10 cifre restano leggibili nella stessa forma dei numeri senza prefisso |
| Lettere nel telefono | 400 al salvataggio (Luca, 2026-12-13); la migrazione non tocca quelle già salvate, che la query di anteprima elenca per correggerle a mano | Il campo è un numero di telefono: una nota va nel campo Note |
| Estrazione e filtro per socio | Segue il filtro per socio dell'elenco: senza socio tutte le ricevute del periodo, con un socio solo le sue; le date da/a non contano (Luca, 2026-12-13) | L'admin deve poter scaricare per periodo senza scegliere un socio, e quando ne ha scelto uno si aspetta le sue |
| Elenco nello zip | `elenco.csv` con numero, data, intestatario, causale, importo e nome del file (Luca, 2026-12-13) | Il commercialista vede tutto in una tabella senza aprire i PDF; la colonna File lega ogni riga al suo PDF |
| Formato del CSV | `;`, virgola decimale, UTF-8 con BOM | È ciò che Excel in italiano apre con un doppio clic: con la virgola come separatore metterebbe tutto in una colonna, e senza BOM sbaglierebbe gli accenti |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Zip costruito **nel browser** (scaricare i PDF uno per uno e comprimerli con una libreria JS) | N richieste invece di una, la libreria nel bundle di tutti gli utenti per una funzione del solo admin, e il periodo andrebbe comunque prima elencato tutto |
| Zip costruito in memoria e restituito come oggi il PDF (corpo base64 nel `ResponseResult`) | Funziona per poche ricevute, ma un anno intero tiene in memoria lo zip e la sua copia base64 (+33%) contro un limite di 384 MiB |
| Scrittore zip fatto a mano (formato "stored" con `zlib.crc32`) | Sono poche decine di righe, ma di formato binario da mantenere e provare; `fflate` è piccola, senza dipendenze e già fa streaming |
| `archiver` | Più nota, ma porta con sé una catena di dipendenze (readable-stream, glob, …) per una funzione che `fflate` copre da sola |
| `GET /api/documenti/archivio?anno=…` per il periodo | Il download passa comunque da `fetch` col token, quindi un link diretto non serve; e la selezione avrebbe bisogno di una seconda rotta |
| Salvare il numero già formattato (`333 123 4567`) | Prima bozza, scartata da Luca il 2026-12-13: si salva senza spazi e si formatta in lettura. Salvato formattato, ogni cambio di formato vorrebbe un'altra migrazione e la ricerca dovrebbe inseguire gli spazi |
| Ricerca per telefono a inizio parola, come per i nomi | Con il numero salvato senza spazi non ci sono parole: `4567` non troverebbe mai `3331234567` |
| Togliere il prefisso `+39` (salvare `333 123 4567`) | Proposta nella prima bozza, scartata da Luca il 2026-12-13: il prefisso, se scritto, resta (e si mostra staccato) |
| Accettare le lettere e formattare solo quando si può | Scartata da Luca il 2026-12-13: le lettere si rifiutano |
| Estrazione per periodo sempre su tutti i soci, ignorando il filtro | Proposta nella prima bozza, scartata da Luca il 2026-12-13: con un socio scelto, l'estrazione è sua |
| Rifiutare (400) i numeri che non sono di 10 cifre | Bloccherebbe i fissi e i numeri esteri, che oggi si salvano |
| Formattare il campo alla perdita del focus | Il backend toglie comunque gli spazi; un campo che si riscrive da solo sorprende più di quanto aiuti |

## Domande aperte per Luca

Nessuna. Prefisso, lettere, filtro per socio, elenco CSV nello zip e forma
salvata del telefono sono stati decisi da Luca il 2026-12-13: vedi Decisioni.
I fissi e gli esteri si salvano senza spazi come gli altri (sua richiesta) e si
mostrano come sono salvati: se li vuoi formattati anche loro, va detto.

## Rischi e impatti

- **Migrazione irreversibile**: la forma originale del telefono si perde.
  Mitigazione: toglie solo spazi e separatori, non cambia nessuna cifra, e
  prima del Promote di un club la query di anteprima dice quali righe cambiano.
- **La regola esiste in tre posti**: `normalizzaTelefono` nel backend, la
  stessa regola in SQL nella migrazione (che gira una volta sola e poi non
  cambia più; R9 prova che i casi della sua tabella, salvati dalle API, danno
  lo stesso risultato), e `formattaTelefono` nel frontend, che però fa una cosa
  diversa (solo lettura). Il frontend non ha una suite di test: i casi di
  `formattaTelefono` si provano a mano (R6), o con un test minimo con
  `node --test` se in implementazione lo vuoi.
- **Release a metà**: la migrazione gira prima del rollout. Fra la migrazione e
  il frontend nuovo, la tabella Soci mostra i numeri senza spazi. Dura il tempo
  del deploy.
- **Soci con lettere nel telefono**: la migrazione non li tocca, ma il form
  Modifica socio rimanda il telefono a ogni salvataggio, quindi salvare quel
  socio dà 400 finché il numero non si corregge. La query di anteprima li
  elenca.
- **Seed**: `scripts/seed/03-anagrafiche.sh` e `09-storico-per-anno.sh`
  scrivono i telefoni direttamente in SQL come `+39 333 1000001`, senza
  passare dal backend. Si aggiornano alla forma nuova (`+393331000001`), così i
  dati di esempio sono come quelli che l'applicazione salva.
- **Test esistenti**: `fabbrica.ts` crea i soci con `000 0000000`, che diventa
  `0000000000`; `metodi-http.test.ts` confronta il telefono prima e dopo una
  PATCH sul valore restituito, quindi resta valido. Da riverificare con la
  suite completa.
- **Server HTTP**: oggi un handler restituisce un `ResponseResult` con il corpo
  intero (`server.ts`). Lo streaming richiede un'estensione piccola del
  contratto (un corpo `Readable` che il server collega a `res`), usata per ora
  dalla sola rotta dell'archivio. Tutte le altre rotte non cambiano.
- **Area documenti isolata**: la composizione dello zip va in
  `service/documenti/archivio.ts`, che legge dal database come
  `documenti.service.ts`; `pdf.ts` resta senza client del database.
- **iPhone, app installata**: il download di un file con `<a download>` dentro
  una PWA iOS a schermo intero può aprire l'anteprima invece di salvare. È lo
  stesso comportamento del PDF singolo di oggi; l'admin di solito lavora dal
  computer. Da provare nel test dell'utente.
- **Dimensione**: con molte ricevute lo zip può arrivare a decine di MB; il
  browser lo tiene in memoria come blob prima di salvarlo. Accettabile per i
  volumi di un'ASD.

## Test dell'utente

Implementata il 2026-12-13 su `feature/spec-022` (non committata), insieme alla
022. Da provare:

- Soci: creare e modificare un socio scrivendo il telefono con spazi, trattini,
  `+39`, `0039`; la tabella lo mostra `333 123 4567`, il database lo ha senza
  spazi; un telefono con lettere dà l'errore nel form.
- Soci e Impostazioni › Utenti - Soci: cercare con le cifre, con e senza spazi,
  anche solo le ultime.
- Migrazione: `npm run db:migra` sul database locale, prima la query qui sotto.
- Ricevute emesse: Scarica selezionate con tre ricevute; Scarica per periodo…
  senza socio e con un socio nel filtro, per un anno e per un mese, anche vuoto;
  aprire lo zip e `elenco.csv` con Excel (accenti, importi, colonne).
- Nell'app installata su iPhone lo zip passa dal foglio di condivisione, come
  il PDF singolo.

Prima del Promote di ogni club, query di anteprima della migrazione (sola
lettura):

```sql
SELECT id, cognome, nome, telefono AS prima,
       CASE WHEN telefono ~ '^\s*\+?[0-9\s.\-/()]+$'
            THEN regexp_replace(regexp_replace(telefono, '[\s.\-/()]', '', 'g'), '^0039', '+39')
            ELSE '(invariato: caratteri non ammessi)' END AS dopo
  FROM socio
 WHERE telefono IS NOT NULL
 ORDER BY (telefono ~ '^\s*\+?[0-9\s.\-/()]+$'), cognome, nome;
```

Le righe `(invariato…)` in testa sono quelle che la migrazione non tocca,
perché hanno lettere o altri caratteri: vanno corrette a mano, altrimenti il
prossimo salvataggio di quel socio dà 400.

## Verifica

Da compilare dopo il test dell'utente, prima di marcare Completata.
