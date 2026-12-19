# 023 — Calendario degli incontri: gli istruttori programmano, soci e admin consultano

## Stato

- [ ] Draft
- [x] Approvata (Luca, 2026-12-15)
- [x] In test (utente) — implementata il 2026-12-15
- [x] Completata

**Versioni**: `backend` 3.5.0 → **3.6.0** (minor: migrazione 010, rotte del
calendario e dei colori, notifiche immediate e giro delle 9:00), `frontend`
2.19.2 → **2.20.0** (minor: pagina Calendario con FullCalendar 7.1.5, card
Notifiche, colori in Impostazioni, manuale). L'authorizer non si tocca.
Il 2026-12-17, su richiesta di Luca, `npm audit fix` nei due moduli: `vite`
7.3.7 → 7.3.8 (frontend, GHSA-p4f5-76q4-ffq7, critica: server di sviluppo
esposto in rete) e `semver` 6.3.1 → 6.3.2 (dipendenza di Babel in entrambi,
GHSA-rfgr-cjwv-66j6, moderata); solo il lock cambia, nessun bump in più.
Sempre il 17/12 la tavolozza dei colori degli istruttori è cambiata (vedi
[Colori degli istruttori](#colori-degli-istruttori)) e il manuale è stato
ricontrollato (vedi [Manuale d'uso](#manuale-duso)): dentro la stessa
versione, la spec non è ancora in main.

Richiesta di Luca del 2026-12-14. Il 2026-12-15 Luca ha risposto alle domande
della prima bozza: le risposte sono in [Scelte di Luca](#scelte-di-luca-2026-12-15)
e già riportate nei requisiti, insieme alle tre letture che ha confermato la
sera stessa (vedi [Letture confermate](#letture-confermate)). Sempre il 15/12
ha chiesto anche la **vista mese**: su computer una vista Mese, su telefono la
striscia dei giorni che si apre sull'intero mese (R30-bis, R30-ter), e di
rimettere in `AGENTS.md` la regola sul supporto dei browser della spec 022
(R31 della 022), che nel merge in `main` era andata persa: è aggiunta su questo
branch (R41).

## Problema

Clubby registra gli incontri **dopo** che sono avvenuti (pagina Incontri e
Resoconto): servono a rendicontare e ad addebitare il voucher. Non c'è un posto
in cui un istruttore **programmi** gli incontri futuri, cioè fissi giorno e ora,
attività e soci che parteciperanno. Oggi lo fa fuori dall'app (agenda, chat), e
il socio non ha un posto dove ritrovare data e ora dei suoi prossimi incontri,
né un promemoria. L'admin non ha una vista d'insieme di come sono occupati gli
istruttori.

## Obiettivo

Una pagina **Calendario** in cui:

- l'istruttore crea, modifica ed elimina i propri **slot** (un giorno, un
  orario da/a, una attività, i soci che partecipano);
- il socio vede, sullo stesso calendario, **solo** gli slot a cui partecipa,
  con orario, attività e istruttore, senza gli altri partecipanti;
- l'admin vede gli slot di **tutti** gli istruttori, con i partecipanti, in
  sola lettura (salvo i propri se è anche istruttore).

Le notifiche del calendario viaggiano **solo come notifica push**, con la
stessa priorità già in uso per le ricevute (`urgency: normal`), e solo col
modulo calendario acceso. Il riepilogo all'istruttore e il promemoria al socio
partono tutti alle **9:00**, da un batch che gira una volta al giorno.

## Fuori perimetro

- **Legame con gli Incontri registrati**: uno slot è una programmazione, non un
  incontro rendicontabile. Non addebita il voucher, non finisce nei Resoconti né
  nelle ricevute. Trasformare uno slot in incontro registrato, se servirà, sarà
  un'altra spec (scelta di Luca, punto 4).
- **Slot ricorrenti** e **Duplica**: per ora non si fanno (scelta di Luca,
  punto 2). Ogni slot si crea a mano.
- **Prenotazione da parte del socio**: il socio non si iscrive da sé a uno
  slot né chiede un orario; li assegna l'istruttore.
- **Disponibilità dell'istruttore** pubblicate ai soci.
- **Note sullo slot**, luogo, campo, numero massimo di partecipanti.
- **Notifiche per email** o altri canali: il calendario usa solo la push.
- **Ora delle notifiche a scelta**: l'ora è fissa, le 9:00, per tutti.
- **Esportazione** verso Google Calendar / iCal (file `.ics`, feed).
- **Chiusura dell'anno** (spec 015): non riguarda il calendario, che non è
  contabilità.

## Scelte di Luca (2026-12-15)

| # | Domanda | Risposta |
|---|---|---|
| 1 | Socio già in uno slot sovrapposto | L'istruttore viene **avvisato** e il socio **non viene inserito**: resta nello slot in cui è già. Lo stesso istruttore non può avere due slot sovrapposti |
| 2 | Slot ricorrenti, Duplica | Per ora **non** si fanno |
| 3 | Istruttore che è anche admin | Vede tutto, modifica solo i propri; un admin non istruttore non crea slot |
| 4 | Legame con gli Incontri | Nessuno, per ora |
| 5 | Cosa vede chi | Il socio vede il nome dell'istruttore; l'istruttore non vede gli slot degli altri istruttori; almeno un socio per slot |
| 6 | Notifiche immediate | Sì: aggiunta a uno slot, spostamento, annullamento **e** quando il socio viene tolto da uno slot |
| 7 | Modulo | Le notifiche del calendario esistono solo con `ENABLE_MODULE_CALENDARIO=true` |
| 8 | Promemoria del socio | Lo imposta il socio: quanti giorni prima riceverlo |
| 9 | Componente calendario | Meglio sfruttare qualcosa di già fatto, purché abbia le funzionalità che servono |
| 10 | Modifiche | Uno slot si modifica **fino al giorno prima**; il giorno stesso si può solo eliminare |
| 11 | Orario | **Fisso alle 9:00** per tutte le notifiche programmate, con un batch che gira una volta al giorno |
| 12 | Interfaccia su telefono e computer | A scelta di chi implementa, sfruttando quello che c'è di già pronto |
| 13 | Vista mese | Sì. Su telefono la riga della settimana si apre e mostra allo stesso modo tutto il mese |
| 14 | FullCalendar 7 col suo `temporal-polyfill` interno | Ok |
| 15 | Mese su computer | Della riga si evidenzia solo l'**ora di inizio**; uno slot di **tutto il giorno** va in alto come barra |
| 16 | Colore degli istruttori | Un colore per istruttore, **unico nel club**; lo sceglie **l'admin** da una tavolozza (decisione del 15/12, dopo la simulazione di due istruttori sullo stesso orario) |
| 17 | Titolo dello slot | Prima il cognome dell'istruttore, poi l'attività ("Bruni · Agility") |

## Requisiti

"Oggi" e "il giorno prima" si intendono nel fuso del club (`Europe/Rome`, vedi
[Il fuso orario](#2-il-fuso-orario)).

### Pagina e permessi

| # | Requisito | Test |
|---|---|---|
| R1 | La voce di menu **Calendario** compare a ogni utente collegato (socio, istruttore, admin) quando `ENABLE_MODULE_CALENDARIO=true`, e porta a `/calendario` | Controllo manuale: col modulo acceso la voce c'è per socio, istruttore e admin; col modulo spento non c'è e `/calendario` mostra la pagina non trovata |
| R2 | A modulo spento ogni rotta `/api/calendario*` e `/api/preferenze/calendario` risponde **404** | `moduli-spenti.test.ts` › "a modulo spento tutte le rotte del calendario rispondono 404" |
| R3 | Solo chi ha il ruolo **istruttore** crea uno slot, e ne è il titolare (`istruttore_id` = `sub` del token, mai preso dal corpo) | `calendario.test.ts` › "un socio e un admin non istruttore non creano slot (403)"; `calendario.test.ts` › "lo slot creato ha come titolare chi lo crea anche se il corpo indica un altro istruttore" |
| R4 | Uno slot si modifica e si elimina **solo dal suo titolare**; per chiunque altro risponde 404 se non lo vede, 403 se lo vede (admin) | `calendario.test.ts` › "un istruttore non modifica né elimina lo slot di un altro (404)"; `calendario.test.ts` › "l'admin non modifica né elimina lo slot di un istruttore (403)" |
| R5 | Un admin che è **anche istruttore** crea, modifica ed elimina i propri slot come ogni istruttore, e vede gli altri in sola lettura | `calendario.test.ts` › "admin istruttore modifica il proprio slot e riceve 403 su quello di un altro" |
| R6 | Lo slot ha **una sola attività**, fra quelle a cui l'istruttore è abilitato e attive; un'attività non abilitata o disattivata risponde 400 | `calendario.test.ts` › "rifiuta un'attività a cui l'istruttore non è abilitato"; `calendario.test.ts` › "rifiuta un'attività disattivata" |
| R7 | Lo slot ha data, ora di inizio e ora di fine nello **stesso giorno**, fine dopo inizio, a passi di **15 minuti** | `calendario.test.ts` › "rifiuta fine non successiva all'inizio"; `calendario.test.ts` › "rifiuta orari non multipli di 15 minuti" |
| R7-bis | Uno slot può essere **di tutto il giorno**: senza orari (`tutto_il_giorno: true`, `ora_inizio` e `ora_fine` NULL), con le stesse regole per attività e soci | `calendario.test.ts` › "crea uno slot di tutto il giorno senza orari"; `calendario.test.ts` › "rifiuta tutto il giorno con orari, o orari senza tutto il giorno" |
| R8 | Lo slot ha **almeno un socio**; lo stesso socio non compare due volte | `calendario.test.ts` › "rifiuta uno slot senza soci"; `calendario.test.ts` › "un socio ripetuto nel corpo compare una volta sola" |
| R9 | Due slot **dello stesso istruttore** non si sovrappongono (uno slot di tutto il giorno si sovrappone a ogni altro slot di quel giorno): la creazione o modifica che lo farebbe risponde 409 e non salva nulla | `calendario.test.ts` › "rifiuta uno slot sovrapposto a un altro dello stesso istruttore (409)"; `calendario.test.ts` › "uno slot che finisce alle 10 e uno che inizia alle 10 non sono sovrapposti" |
| R10 | Un socio già presente in uno slot sovrapposto (di qualunque istruttore; tutto il giorno vale come in R9) **non viene inserito**: la richiesta risponde 409, non salva nulla, ed elenca i soci in conflitto con l'orario dello slot che li impegna (senza attività, istruttore né altri partecipanti). Il socio resta nello slot in cui era | `calendario.test.ts` › "un socio impegnato in uno slot sovrapposto non viene inserito (409 con l'elenco)"; `calendario.test.ts` › "dopo il 409 lo slot esistente del socio è invariato" |
| R11 | Si crea uno slot per **oggi o un giorno futuro**; mai nel passato (400) | `calendario.test.ts` › "rifiuta uno slot in un giorno passato"; `calendario.test.ts` › "accetta uno slot per oggi" |
| R12 | Data, orari, attività e partecipanti si cambiano **fino al giorno prima** dello slot, con le regole della creazione, e la nuova data non può essere oggi né passata; dal giorno dello slot la modifica risponde 409 | `calendario.test.ts` › "PATCH cambia orari, attività e soci e rifà i controlli di R6–R10"; `calendario.test.ts` › "il giorno dello slot la modifica risponde 409"; `calendario.test.ts` › "rifiuta lo spostamento a oggi" |
| R13 | Uno slot si **elimina** fino al giorno stesso compreso; uno slot passato è in sola lettura (409) | `calendario.test.ts` › "il giorno dello slot l'eliminazione riesce"; `calendario.test.ts` › "uno slot di ieri non si elimina (409)" |
| R14 | Il **socio** riceve solo gli slot a cui partecipa, con data, orari, attività e nome dell'istruttore, **senza** gli altri partecipanti né il loro numero | `calendario.test.ts` › "il socio vede solo i propri slot e nessun altro partecipante" |
| R15 | L'**istruttore** riceve i propri slot con i partecipanti, più quelli di altri istruttori in cui partecipa come socio, mostrati come li vede un socio; non riceve gli altri slot degli altri istruttori | `calendario.test.ts` › "l'istruttore vede i propri slot completi e quelli altrui solo se vi partecipa, senza gli altri partecipanti" |
| R16 | L'**admin** riceve gli slot di tutti gli istruttori con i partecipanti, filtrabili per istruttore | `calendario.test.ts` › "l'admin vede tutti gli slot con i partecipanti"; `calendario.test.ts` › "il filtro istruttore restringe l'elenco" |
| R17 | L'elenco si chiede per intervallo `da`/`a` (date incluse) di al più **62 giorni**; fuori limite risponde 400 | `calendario.test.ts` › "rifiuta un intervallo più lungo di 62 giorni" |
| R18 | Eliminare un socio o un'attività con slot di **oggi o futuri** è rifiutato col codice che quell'eliminazione usa già per lo storico (socio **400**, attività **409**); gli slot passati non bloccano e vengono tolti | `calendario.test.ts` › "un socio con slot futuri non si elimina (400)"; `calendario.test.ts` › "un socio con soli slot passati si elimina"; `calendario.test.ts` › "un'attività con slot futuri non si elimina (409), con soli slot passati sì" |

### Notifiche immediate

| # | Requisito | Test |
|---|---|---|
| R19 | Le notifiche del calendario (immediate e programmate) partono **solo** con `ENABLE_MODULE_CALENDARIO=true`, come push, con `urgency: 'normal'` come le ricevute | `calendario-notifiche.test.ts` › "le push del calendario hanno urgency normal" |
| R20 | Alla creazione di uno slot ogni socio partecipante riceve "Nuovo incontro" con giorno, ora, attività e istruttore; il tocco apre `/calendario?data=AAAA-MM-GG` | `calendario-notifiche.test.ts` › "la creazione notifica i soci partecipanti" |
| R21 | Cambiando data, orari o attività i soci rimasti ricevono "Incontro spostato" (o "Incontro cambiato" per la sola attività) con i dati nuovi; chi viene aggiunto riceve "Nuovo incontro"; chi viene **tolto** riceve "Non sei più in questo incontro" con giorno e ora | `calendario-notifiche.test.ts` › "una modifica notifica aggiunti, tolti e rimasti" |
| R22 | Eliminando uno slot (anche il giorno stesso) i soci ricevono "Incontro annullato" con giorno e ora | `calendario-notifiche.test.ts` › "l'eliminazione notifica l'annullamento" |
| R23 | Un socio senza dispositivi iscritti semplicemente non riceve la notifica: il salvataggio dell'istruttore riesce comunque, e le iscrizioni scadute (404/410) si tolgono come nella 019 | `calendario-notifiche.test.ts` › "un socio senza dispositivi non fa fallire il salvataggio" |

### Notifiche programmate (batch delle 9:00)

| # | Requisito | Test |
|---|---|---|
| R24 | L'istruttore attiva o spegne da Impostazioni il **riepilogo del giorno**; per default è spento | `calendario-promemoria.test.ts` › "salva e rilegge il riepilogo attivo"; `calendario-promemoria.test.ts` › "senza scelta il riepilogo è spento" |
| R25 | Alle 9:00, se quel giorno ha slot, l'istruttore col riepilogo attivo riceve **una** push con l'elenco "ora di inizio — attività — soci" in ordine di ora; senza slot non riceve nulla | `calendario-promemoria.test.ts` › "il riepilogo elenca gli slot del giorno in ordine di ora"; `calendario-promemoria.test.ts` › "nessun riepilogo in un giorno senza slot" |
| R26 | Il socio sceglie da Impostazioni con quanti **giorni di anticipo** (da 1 a 7) ricevere il promemoria, o nessuno; per default nessuno | `calendario-promemoria.test.ts` › "salva i giorni di anticipo e rifiuta 0 o 8" |
| R27 | Alle 9:00 del giorno che cade N giorni prima dello slot il socio riceve una push con data, ora, attività e istruttore; uno slot creato o spostato dopo quel momento non ha promemoria (c'è già la notifica immediata) | `calendario-promemoria.test.ts` › "il promemoria parte N giorni prima alle 9"; `calendario-promemoria.test.ts` › "uno slot creato dopo il momento del promemoria non lo riceve" |
| R28 | Il batch gira **una volta al giorno** alle 9:00; se il backend era spento a quell'ora, gira al primo avvio successivo nella stessa giornata. Ogni notifica parte **una volta sola** anche con più repliche o due avvii nello stesso giorno | `calendario-promemoria.test.ts` › "due esecuzioni nello stesso giorno mandano un solo riepilogo e un solo promemoria"; il recupero è lo stesso controllo che parte all'avvio e ogni minuto (giro mancante e ora passata), provato da ogni test del file, che gira con l'ora del batch già passata |
| R29 | Un errore del batch non ferma le API: si scrive nel log, e un singolo invio fallito non blocca gli altri | `calendario-promemoria.test.ts` › "un servizio push che rifiuta un dispositivo non ferma gli altri invii" |

### Interfaccia

| # | Requisito | Test |
|---|---|---|
| R30 | Sopra `MOBILE_BREAKPOINT` la vista predefinita è **Settimana** (lun–dom) e si passa a **Giorno** e **Mese**; sotto c'è solo il **Giorno**, con sopra la striscia dei giorni | Controllo manuale: Chrome a 1280 px mostra la settimana col selettore Giorno/Settimana/Mese, a 390 px il giorno con la striscia e nessun selettore |
| R30-bis | Sopra `MOBILE_BREAKPOINT`, nella vista **Mese** (come il mese di Google Calendar) ogni giorno mostra in alto gli slot di **tutto il giorno** come barre piene nel colore dello slot ("Agility"), poi gli altri come righe senza sfondo: un pallino nel colore dello slot, la sola **ora di inizio** in evidenza e l'attività ("16:00 Agility"); al più 3 righe in tutto, poi "+N"; il clic su un giorno o su "+N" apre quel giorno nella vista Giorno; il clic su uno slot apre la sua finestra come nelle altre viste; nel mese non si crea trascinando né si spostano slot | Controllo manuale a 1280 px con un giorno da 5 slot: si vedono 3 righe e "+2", il clic apre il giorno |
| R30-ter | Sotto `MOBILE_BREAKPOINT` la striscia dei giorni mostra la settimana; **Mostra il mese** la apre sull'intero mese con lo stesso aspetto (numero del giorno e un punto per slot, al più 3), **Mostra la settimana** la richiude; ‹ › cambiano settimana o mese secondo com'è aperta; il tocco su un giorno lo mostra sotto, nella vista Giorno, senza chiudere il mese | Controllo manuale a 390 px: aprire il mese, toccare il 17, vedere i suoi slot sotto; richiudere e trovare la settimana del 17 |
| R31 | L'istruttore crea uno slot in tre modi: clic su un orario libero (proposta un'ora), trascinamento su un intervallo libero, bottone **Nuovo slot** (l'unico da tastiera); in un giorno passato il calendario non lascia selezionare | Controllo manuale: le tre strade aprono la finestra con data e orari precompilati; ieri non si seleziona |
| R32 | Uno slot proprio di un giorno futuro (non oggi) si sposta trascinandolo e si allunga o accorcia dal bordo inferiore; un 409 riporta il blocco dov'era e mostra il motivo | Controllo manuale: trascinare uno slot di domani su un orario occupato da un altro proprio slot lo rimette al suo posto con l'avviso |
| R33 | Clic o Invio su uno slot proprio apre la finestra: di modifica fino al giorno prima, con **Elimina slot**; il giorno stesso solo il dettaglio con **Elimina slot**; su uno slot passato o non proprio, il dettaglio in sola lettura | Controllo manuale come istruttore (domani, oggi, ieri), admin e socio |
| R34 | Un 409 per soci in conflitto mostra l'avviso "Mario Rossi ha già un incontro dalle 9:30 alle 10:30" sotto il campo Soci, toglie quei soci dalla scelta e lascia la finestra aperta per salvare di nuovo | Controllo manuale: aggiungere un socio già impegnato a quell'ora |
| R35 | Il socio vede nel blocco orario e titolo ("Bruni · Agility"); nessuna selezione, nessun bottone di creazione né di modifica | Controllo manuale come socio |
| R36 | Ogni slot, per ogni ruolo e in ogni vista, ha il **colore del suo istruttore** (bordo e sfondo tenue del blocco, pallino nel mese, barra di tutto il giorno, punti della striscia). L'admin vede anche il nome dell'istruttore nel blocco e il titolo dello slot comincia col cognome dell'istruttore, poi l'attività ("Bruni · Agility", anche nel mese), più la legenda dei colori accanto al filtro Istruttore, che riduce la vista a uno solo. Slot sovrapposti di istruttori diversi si affiancano dividendo la colonna | Controllo manuale come admin con due istruttori alle 16:00 dello stesso giorno, in Giorno, Settimana e Mese, a 1280 e 390 px |
| R36-bis | Il colore viene da una **tavolozza fissa di 12** (vedi [Colori degli istruttori](#colori-degli-istruttori)) ed è **unico nel club**: due istruttori non hanno mai lo stesso colore (vincolo nel database). Chi diventa istruttore riceve il primo colore libero; l'admin lo cambia da Impostazioni › Abilitazioni degli istruttori, dove i colori già presi non si possono scegliere | `istruttori-colore.test.ts` › "un istruttore nuovo riceve il primo colore libero"; `istruttori-colore.test.ts` › "rifiuta un colore già di un altro istruttore (409)"; `istruttori-colore.test.ts` › "rifiuta un colore fuori tavolozza (400)"; `istruttori-colore.test.ts` › "solo l'admin cambia il colore (403)" |
| R37 | Da tastiera si raggiungono con Tab i comandi (‹ Oggi ›, viste, Nuovo slot) e ogni blocco; Invio apre il blocco; ogni blocco ha un nome accessibile completo (es. "martedì 15 dicembre, 9:00–10:00, Agility, con Mario Rossi e Anna Bianchi") | Controllo manuale da tastiera e con l'albero di accessibilità di Chrome |
| R38 | La finestra è il `Modal` (`<dialog>` della 022) con un `<form>`: Invio salva, campi obbligatori con messaggio sotto il campo, focus sul primo errore | Controllo manuale: salvare senza attività mostra l'errore sotto il campo e ci porta il focus |
| R39 | Impostazioni › **Notifiche** (col modulo acceso): iscrizione del dispositivo con la prova "L'hai vista?" della 019, e le preferenze del calendario: riepilogo per l'istruttore, giorni di anticipo per chi ha una scheda | Controllo manuale come istruttore senza scheda, socio, admin |
| R40 | Il manuale ha una sezione Calendario per ciascun ruolo e una per le notifiche del calendario | Controllo manuale: Manuale come socio, istruttore e admin |
| R41 | `AGENTS.md`, nelle convenzioni del codice, ha la regola sul supporto dei browser della spec 022 (R31): *Baseline widely available*, una *newly available* solo se degrada da sé, niente polyfill; fuori dalla regola le dipendenze interne di una libreria che non coprono funzioni usate dal nostro codice né toccano l'oggetto globale | Controllo del codice: riga presente in AGENTS.md |

## Notifiche programmate: come funzionano

### 1. Chi le fa partire

Una volta al giorno, alle 9:00. Il backend oggi non ha nulla che giri da solo;
le strade valutate:

| Strada | Come | Scelta |
|---|---|---|
| **A. Timer nel backend** | All'avvio e poi ogni minuto il backend controlla se sono passate le 9:00 (`Europe/Rome`) e se il giro di oggi manca nella tabella `calendario_batch`: in quel caso lo fa. La riga del giorno si inserisce con `ON CONFLICT DO NOTHING`, così con più repliche lo fa una sola; ogni invio si prenota prima in una tabella con chiave unica, così nemmeno un secondo giro rimanda niente | **Scelta** (implementata così invece del `pg_try_advisory_lock` della bozza: un lock di sessione richiede una connessione tenuta per tutto il giro, la riga no) |
| B. CronJob Kubernetes | Un CronJob per club con `schedule: "0 9 * * *"` e `timeZone: Europe/Rome` esegue uno script col codice del backend | Scartata: un manifest in più per club da generare in pipeline (spec 009); un CronJob saltato non si recupera da solo |
| C. Coda di lavori (pg-boss) | Un lavoro per ogni promemoria | Scartata: dipendenza nuova, e con un'ora fissa non serve |

### 2. Il fuso orario

Lo slot è un **orario da muro**: "martedì alle 9" vale così, come le date della
convenzione di `schema.sql`. Si salva come `DATE` + `TIME`, non come istante.
Il fuso serve solo a decidere "oggi", "il giorno prima" e le 9:00: è
`Europe/Rome` per default, sovrascrivibile con la variabile `CLUB_TIMEZONE`
(identificativo IANA, mai uno scostamento fisso). Postgres fa il calcolo con
`AT TIME ZONE`, che gestisce da solo l'ora legale.

### 3. Il contenuto

- **Riepilogo dell'istruttore** — titolo "Incontri di oggi", una riga per
  slot: `9:00 Agility · Rossi, Bianchi`, con gli slot di tutto il giorno per
  primi (`Tutto il giorno · Seminario · Rossi`). Una notifica mostra poche righe (su
  iPhone circa quattro prima di espanderla): oltre 6 righe si chiude con "e
  altri N". Il tocco apre `/calendario?data=oggi`.
- **Promemoria del socio** — titolo il nome del club (come le ricevute), testo
  "Martedì 15 dicembre alle 9:00 · Agility con Mario Rossi" ("Martedì 15
  dicembre, tutto il giorno · …" per uno slot senza orari). Il tocco apre il
  calendario su quel giorno. Più slot nello stesso giorno: una notifica sola
  con una riga per slot.
- Priorità invariata, `urgency: 'normal'`. Il **TTL** è diverso dalle ricevute
  (7 giorni): un promemoria consegnato dopo l'incontro è rumore, quindi dura
  fino all'inizio del primo slot citato (il riepilogo fino a fine giornata).

### 4. Le preferenze

Stanno sull'**account** (`id_viewer`), non sulla scheda socio: un istruttore può
non avere una scheda, e il riepilogo è suo come istruttore. Il promemoria del
socio va ai dispositivi dell'account collegato alla scheda, come le ricevute
push (spec 019). Un istruttore che partecipa come socio a uno slot altrui
riceve il proprio riepilogo e, se l'ha scelto, il promemoria da socio.

### 5. I dispositivi

Oggi un dispositivo si iscrive alle push dalla card *Le tue ricevute* di
Impostazioni, che esiste solo col modulo Ricevute e per chi ha una scheda. Col
modulo Calendario acceso compare la card **Notifiche** per ogni account, con
l'iscrizione del dispositivo, la prova della 019 e le preferenze del calendario.
Le rotte `/api/push/*` sono attive se è acceso il modulo Ricevute (come oggi,
per le ricevute) **o** il modulo Calendario; le notifiche del calendario,
invece, solo col modulo Calendario (vedi [Letture confermate](#letture-confermate), punto 1).

## Modello dati

Migrazione `010_calendario.sql`, solo aggiunte.

```sql
CREATE TABLE IF NOT EXISTS calendario_slot (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- `sub` dell'istruttore titolare, come incontro.istruttore_id: non è una FK.
  istruttore_id  VARCHAR(255) NOT NULL,
  attivita_id    UUID NOT NULL REFERENCES attivita(id),
  data           DATE NOT NULL,
  -- Orario da muro, senza fuso (spec 023, "Il fuso orario").
  -- Uno slot di tutto il giorno non ha orari (R7-bis).
  tutto_il_giorno BOOLEAN NOT NULL DEFAULT FALSE,
  ora_inizio     TIME,
  ora_fine       TIME,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (tutto_il_giorno = (ora_inizio IS NULL) AND tutto_il_giorno = (ora_fine IS NULL)),
  CHECK (ora_fine > ora_inizio),
  CHECK (EXTRACT(MINUTE FROM ora_inizio)::int % 15 = 0
     AND EXTRACT(MINUTE FROM ora_fine)::int % 15 = 0)
);
CREATE INDEX IF NOT EXISTS idx_slot_istruttore_data ON calendario_slot(istruttore_id, data);
CREATE INDEX IF NOT EXISTS idx_slot_data ON calendario_slot(data);

CREATE TABLE IF NOT EXISTS calendario_slot_socio (
  slot_id   UUID NOT NULL REFERENCES calendario_slot(id) ON DELETE CASCADE,
  socio_id  UUID NOT NULL REFERENCES socio(id),
  -- Quando il socio è entrato nello slot: per il promemoria (R27).
  aggiunto_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (slot_id, socio_id)
);
CREATE INDEX IF NOT EXISTS idx_slot_socio ON calendario_slot_socio(socio_id);

-- Colore di ogni istruttore (R36-bis): unico nel club, dalla tavolozza.
-- Una riga per istruttore, creata col primo colore libero la prima volta che
-- serve; `istruttore_id` è il `sub` come in istruttore_attivita.
CREATE TABLE IF NOT EXISTS istruttore_colore (
  istruttore_id  VARCHAR(255) PRIMARY KEY,
  colore         VARCHAR(7) NOT NULL UNIQUE,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Preferenze delle notifiche programmate, per account.
CREATE TABLE IF NOT EXISTS calendario_preferenza (
  id_viewer           VARCHAR(255) PRIMARY KEY,
  riepilogo           BOOLEAN NOT NULL DEFAULT FALSE,
  giorni_promemoria   SMALLINT CHECK (giorni_promemoria BETWEEN 1 AND 7), -- NULL = nessuno
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Un giro delle 9:00 per giorno (R28): la riga dice che è partito e quando
-- è finito; chi non riesce a inserirla sa che un altro l'ha già fatto.
CREATE TABLE IF NOT EXISTS calendario_batch (
  giorno         DATE PRIMARY KEY,
  iniziato_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completato_at  TIMESTAMPTZ
);

-- Registro delle notifiche programmate: la chiave impedisce il doppio invio.
CREATE TABLE IF NOT EXISTS calendario_notifica_inviata (
  tipo        VARCHAR(12) NOT NULL CHECK (tipo IN ('riepilogo', 'promemoria')),
  id_viewer   VARCHAR(255) NOT NULL,
  -- Il giorno del batch: una notifica di ciascun tipo per account al giorno.
  giorno      DATE NOT NULL,
  inviata_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tipo, id_viewer, giorno)
);
```

In `calendario_slot` c'è anche `spostato_at` (quando giorno o orari sono
cambiati l'ultima volta): con `aggiunto_at` dice se uno slot è arrivato dopo il
momento del promemoria (R27).

La sovrapposizione (R9, R10) si controlla nel service, in transazione con un
lock unico del calendario (`pg_advisory_xact_lock`), non con un
vincolo `EXCLUDE`: servirebbe l'estensione `btree_gist`, e la risposta deve
elencare i soci e gli orari in conflitto.

`socio_id` senza `ON DELETE CASCADE`: un socio con slot di oggi o futuri non si
elimina (R18); quelli passati li toglie il service prima di eliminare il socio.

## API

Tutte dietro il modulo calendario (404 a modulo spento).

| Metodo e percorso | Chi | Corpo / parametri | Risposta |
|---|---|---|---|
| `GET /api/calendario` | ogni ruolo | `da`, `a` (AAAA-MM-GG, ≤ 62 giorni), `istruttore_id` (solo admin) | `[{ id, data, tutto_il_giorno, ora_inizio, ora_fine, attivita: {id, nome}, istruttore: {id, nome, colore}, proprio: bool, modificabile: bool, eliminabile: bool, soci?: [{id, nome, cognome}] }]`; `soci` solo dove il ruolo può vederli (R14–R16) |
| `POST /api/calendario` | istruttore | `{ data, tutto_il_giorno?, ora_inizio, ora_fine, attivita_id, soci: [id] }` (orari omessi con `tutto_il_giorno: true`) | 201 con lo slot; 409 `{ error, dettagli: { conflitto: "istruttore", slot: {data, tutto_il_giorno, ora_inizio, ora_fine} } }` (R9) o `{ error, dettagli: { conflitto: "soci", soci: [{id, nome, cognome, tutto_il_giorno, ora_inizio, ora_fine}] } }` (R10), con `error` già scritto per chi legge |
| `PATCH /api/calendario/:id` | titolare | i campi da cambiare | 200 con lo slot; 403/404 (R4); 409 come sopra o per il giorno dello slot (R12) |
| `DELETE /api/calendario/:id` | titolare | — | 204; 403/404 (R4); 409 per uno slot passato (R13) |
| `GET /api/istruttori` (esistente) | come oggi | — | ogni istruttore ha in più `colore` |
| `GET /api/istruttori/colori` | admin | — | la tavolozza: `[{ colore, nome, istruttore_id \| null }]` |
| `PUT /api/istruttori/:id/colore` | admin | `{ colore }` | 200; 400 fuori tavolozza; 409 se è di un altro istruttore; 404 se l'account non è istruttore. Fuori dal modulo calendario come le abilitazioni |
| `GET /api/preferenze/calendario` | ogni ruolo | — | `{ riepilogo, giorni_promemoria, istruttore: bool, scheda: bool, dispositivi: [{id, descrizione, created_at}] }` (i dispositivi per la card Notifiche) |
| `PATCH /api/preferenze/calendario` | ogni ruolo | `{ riepilogo?, giorni_promemoria? }`; `riepilogo` solo per gli istruttori (altrimenti 403), `giorni_promemoria` solo con una scheda (altrimenti 409) | 200 con le preferenze |

`modificabile` ed `eliminabile` li calcola il backend (titolare e data rispetto
a oggi), così il frontend non rifà la regola del "giorno prima".

Da allineare nello stesso passaggio: `backend/docs/openapi.yaml`, `bruno/`
(cartella `calendario/`), tabella delle API in `AGENTS.md` e `docs/readme/api.md`.

## Interfaccia

### Il componente: FullCalendar 7

Luca preferisce un componente già pronto, purché faccia tutto quello che serve
(punto 9). Valutati il 2026-12-15 sul registro npm:

| Libreria | Versione | Licenza | Esito |
|---|---|---|---|
| **FullCalendar** (`@fullcalendar/react`) | 7.1.5 (12/11/2026) | MIT | **Scelta**: tutto ciò che serve è nelle parti gratuite (vedi sotto) |
| FullCalendar 6 | 6.1.22, tag npm `legacy` | MIT | Scartata: è la linea vecchia; partire oggi su una versione legacy vuol dire migrare presto |
| react-big-calendar | 1.20.0 | MIT | Scartata: si porta dietro `moment`, `luxon`, `globalize`, `lodash`, `dayjs`; trascinamento in un addon separato |
| Schedule-X (`@schedule-x/react`) | 4.1.0 (calendario 4.9.2) | MIT | Scartata: richiede Preact e una versione fissata di `temporal-polyfill` (0.3.2); il plugin di trascinamento è fermo alla 3.x |

Cosa usiamo di FullCalendar 7, tutto MIT (viste `timegrid` e `daygrid` e
plugin `interaction`, importati da `@fullcalendar/react/timegrid`,
`@fullcalendar/react/daygrid` e `@fullcalendar/react/interaction`):

- viste `timeGridWeek`, `timeGridDay` e `dayGridMonth`, settimana da lunedì,
  `locale: 'it'`, formato 24 ore;
- nel mese, solo su computer, `eventDisplay: 'list-item'` (pallino, ora e
  titolo, senza sfondo, come Google Calendar), `dayMaxEvents: 3` (poi "+N"),
  `navLinks` e `moreLinkClick: 'day'` per aprire il giorno (R30-bis);
- `allDaySlot` (la riga "tutto il giorno" sopra gli orari in Giorno e
  Settimana) e `allDay` sugli slot senza orari (R7-bis): nel mese FullCalendar
  li mette già in alto come barre, prima degli eventi con l'ora;
- `slotDuration` 30 minuti e `snapDuration` 15 minuti (R7), `slotMinTime`
  7:00 e `slotMaxTime` 22:00 allargati da soli se ci sono slot fuori fascia,
  `scrollTime` sull'ora corrente, `nowIndicator`;
- `selectable` con `selectAllow` (niente giorni passati) e il callback
  `select` che apre la nostra finestra (R31); `editable` con `eventAllow`
  (solo slot propri da domani in poi) e `eventDrop`/`eventResize` che chiamano
  `PATCH` e, su 409, `revert()` (R32);
- `eventContent` per disegnare noi il blocco (orario, attività, soci o
  istruttore) e il suo `aria-label` (R37); `eventClick` per la finestra;
- `datesSet` per caricare l'intervallo visibile da `GET /api/calendario`.

**`temporal-polyfill`**: FullCalendar 7 lo richiede come dipendenza e lo usa
**al proprio interno** (importa le funzioni da `temporal-polyfill/fns`, senza
toccare l'oggetto globale). Il nostro codice non usa `Temporal`. Luca ha
confermato (15/12) che questo non va contro la regola "niente polyfill", e la
regola in `AGENTS.md` lo dice esplicitamente (R41).

Cosa FullCalendar **non** fa e aggiungiamo noi: la striscia dei giorni su
telefono, la finestra di creazione/modifica (il `Modal` della 022), lo stile
preso dal tema del club.

### Come è stata costruita questa sezione

Su richiesta di Luca la parte grafica è stata ragionata con due skill:

- **modern-web-guidance** (guide `form-factor-adaptation`, `css-layout`,
  `spatial-navigation`, `capture-location-agnostic-data`). Ne vengono:
  bersagli di almeno 44 px su schermo tattile (blocchi, striscia dei giorni,
  comandi), che con FullCalendar si ottengono dando via CSS 44 px a ogni riga
  da mezz'ora (`slotDuration` 30 minuti); il `<dialog>` aperto con `showModal()`
  per la finestra (già adottato dalla 022), e niente `popover` né anchor
  positioning, che non sono Baseline widely available; data e ora dello slot
  trattate come valori "da muro", senza fuso, anche nel frontend, con stringhe
  `AAAA-MM-GG` e `HH:MM` e non con `Temporal`, che non è ancora su Safari. La
  guida `spatial-navigation` (frecce fra i blocchi) l'avevamo previsto per un
  componente nostro: con FullCalendar la navigazione da tastiera è quella della
  libreria (Tab fra i blocchi, Invio), e non la riscriviamo sopra il suo DOM.
- **frontend-design**: dentro il tema esistente (colori dai `THEME_*`, stili da
  `styles/ui.ts`) l'audacia si spende in **un solo elemento**, la striscia dei
  giorni su telefono, e il resto resta sobrio; i colori non sono mai l'unica
  informazione (il nome dell'istruttore è sempre scritto); i testi parlano di
  ciò che l'utente controlla ("Nuovo slot", "Elimina slot") e gli stati vuoti
  dicono cosa fare.

### Struttura della pagina

```
┌───────────────────────────────────────────────────────────────┐
│ Calendario                                   [ Nuovo slot ]   │  h1 + azione (solo istruttore)
│ ‹  Oggi  ›   14 – 20 dicembre 2026     [Giorno|Settimana]  [Istruttore ▾] (admin)
├──────┬────────┬────────┬────────┬────────┬────────┬────────┬───────┤
│      │ lun 14 │ mar 15 │ mer 16 │ gio 17 │ ven 18 │ sab 19 │ dom 20│
├──────┼────────┼────────┼────────┼────────┼────────┼────────┼───────┤
│ 9:00 │        │┌──────┐│        │        │        │        │       │
│      │        ││9:00–10:00                                         │
│ 10:00│        ││Agility│        │        │        │        │       │
│      │        ││Rossi, Bianchi  │        │        │        │       │
└──────┴────────┴────────┴────────┴────────┴────────┴────────┴───────┘
```

- La barra dei comandi è nostra (stili di `ui.ts`), non quella di FullCalendar
  (`headerToolbar: false`): così bottoni e selettori sono gli stessi del resto
  dell'app.
- **Blocco dello slot**: orario in cifre tabulari, poi il titolo in grassetto,
  poi i soci (istruttore e admin). Il titolo è il cognome dell'istruttore
  seguito dall'attività, "Bruni · Agility", per l'admin e per il socio; per
  l'istruttore sui propri slot la sola attività. Un blocco da 15 minuti
  mostra una riga sola, orario e attività. Colore dell'istruttore (vedi
  [Colori degli istruttori](#colori-degli-istruttori)); gli slot passati più
  tenui. Per l'admin anche il nome dell'istruttore.
- I colori di FullCalendar si legano al tema con le sue variabili CSS, prese
  da `theme.ts`: niente tema predefinito della libreria in vista.

### Telefono (sotto `MOBILE_BREAKPOINT`)

```
┌──────────────────────────────┐
│ Calendario        [Nuovo slot]│
│ ‹  dicembre 2026  ›           │
│ L  M  M  G  V  S  D           │  striscia dei giorni
│ 14 15 16 17 18 19 20          │  il giorno scelto pieno,
│    •     ••       •           │  un punto per ogni slot
├──────────────────────────────┤
│ 9:00 ┌──────────────────────┐ │  FullCalendar, vista Giorno
│      │ 9:00–10:00  Agility   │ │
│      │ Rossi, Bianchi        │ │
│ 10:00└──────────────────────┘ │
└──────────────────────────────┘
```

La **striscia dei giorni** è l'elemento caratteristico della pagina: sette
bottoni da 44 px con il numero del giorno e un punto per ogni slot, nel
colore del suo istruttore (al più
tre), che fanno vedere a colpo d'occhio la settimana; il tocco porta
FullCalendar su quel giorno (`gotoDate`), ‹ › cambiano settimana. Sotto la
striscia, **Mostra il mese** la apre sull'intero mese, con lo stesso aspetto
(R30-ter): è la vista mese del telefono, come in Google Calendar, e il giorno
scelto resta visibile sotto. I punti vengono dalla stessa chiamata
`GET /api/calendario` del mese visibile. Il selettore delle viste non c'è:
sette colonne con gli orari non stanno in 390 px, e il mese è la striscia
aperta. La striscia è un componente nostro (una griglia CSS di 7 colonne),
non una vista di FullCalendar.

```
┌──────────────────────────────┐
│ ‹      Dicembre 2026      ›   │
│ lun mar mer gio ven sab dom   │
│ 30   1   2   3   4   5   6    │  striscia aperta:
│      •      ••       •        │  stesso aspetto della settimana,
│  7   8   9  10  11  12  13    │  per tutto il mese
│         ••   •      ••        │
│ 14 [15] 16  17  18  19  20    │
│  •  ••     •••   •  ••        │
│ ...                           │
│      Mostra la settimana ⌃    │
├──────────────────────────────┤
│ Martedì 15 dicembre           │  il giorno scelto, sotto
└──────────────────────────────┘
``` Su
telefono la selezione per trascinamento è scomoda: FullCalendar la attiva con
una pressione lunga, e resta il bottone Nuovo slot.

### Colori degli istruttori

Ogni istruttore ha un colore suo, lo stesso per tutti e dappertutto: l'admin
distingue gli istruttori, il socio che va da più istruttori li riconosce, e
l'istruttore vede i suoi slot sempre di quel colore. Il colore non è mai
l'unica informazione: il nome dell'istruttore è scritto nel blocco (admin e
socio) e nel nome accessibile.

La tavolozza è fissa, 12 colori scelti perché siano distinti fra loro anche
per chi non distingue rosso e verde, e leggibili sia col testo bianco sopra
(barre di tutto il giorno) sia come testo sulla loro tinta chiara (blocchi
nell'orario), con contrasto almeno 4,5:1 in entrambi i casi:

| Nome | Colore | Contrasto col bianco | Contrasto sulla tinta |
|---|---|---|---|
| Blu | `#192DFD` | 7,4:1 | 5,7:1 |
| Arancio | `#B83B07` | 5,7:1 | 4,6:1 |
| Petrolio | `#00544D` | 8,8:1 | 6,9:1 |
| Fucsia | `#AC31A1` | 5,6:1 | 4,5:1 |
| Indaco | `#1800B8` | 12,1:1 | 9,0:1 |
| Mattone | `#862108` | 9,3:1 | 7,3:1 |
| Viola | `#6F4CC5` | 5,9:1 | 4,8:1 |
| Lampone | `#C20C67` | 5,9:1 | 4,6:1 |
| Oceano | `#105B88` | 7,3:1 | 5,8:1 |
| Oliva | `#36430A` | 10,6:1 | 8,3:1 |
| Verde | `#22683B` | 6,7:1 | 5,4:1 |
| Ocra | `#82510D` | 6,7:1 | 5,4:1 |

L'ordine conta: chi diventa istruttore prende il primo colore libero, e quasi
tutti i club hanno pochi istruttori, quindi i primi colori sono i più lontani
fra loro. La tavolozza è stata cambiata il 2026-12-17 su richiesta di Luca
(«colori più diversi tra loro»): quella della prima versione aveva coppie
quasi uguali (Verde e Oliva, Rosso e Arancio; Arancio e Ocra identici per chi
non distingue rosso e verde). Distanza minima fra due colori, misurata in
OKLab e anche con la deuteranopia simulata: da 0,006 a 0,059 (0,045 → 0,083
a vista normale). Un colore salvato che la tavolozza non ha più conta come
assente: l'istruttore riceve il primo colore libero la volta dopo, senza
migrazioni. Confronto prima/dopo nei file del progetto:
`spec-023-calendario/tavolozza-2026-12-17/`.

Il blocco usa il colore pieno per bordo e orario, e una tinta chiara dello
stesso colore come sfondo (calcolata, non salvata). Chi diventa istruttore
riceve il primo colore libero nell'ordine della tavolozza; l'admin lo cambia
dalla card **Abilitazioni degli istruttori** di Impostazioni, con un selettore
che mostra i 12 colori e spegne quelli già presi (col nome di chi li ha). Un
club con più di 12 istruttori: il tredicesimo resta senza colore proprio
(grigio `#6b7280`) finché l'admin non ne libera uno, e la card lo segnala.

Anteprime della simulazione (due istruttori alle 16:00 dello stesso giorno),
nei file del progetto: `spec-023-calendario/simulazione-istruttori/`.

### Vista mese su computer

Come nel mese di Google Calendar (screenshot mandato da Luca il 15/12): ogni
casella ha il numero del giorno in alto, al centro; sotto, prima gli slot di
**tutto il giorno** come barre piene nel colore dello slot, poi una riga per
ogni altro slot, senza sfondo: un pallino nel colore dell'istruttore
(grigio per i passati), la sola **ora di inizio** in evidenza e l'attività
("● **16:00** Agility"; per l'admin e per il socio "● **16:00** Bruni ·
Agility"), tagliata
se non ci sta. Al più tre righe in tutto, poi "+N". Il clic sul giorno
apre la vista Giorno su quella data, dove si vedono orari e partecipanti. Nel
mese non si crea trascinando: si apre il giorno, o si usa Nuovo slot.

### Per ruolo

- **Selettore delle viste**: Giorno · Settimana · Mese su computer; su
  telefono nessun selettore (il mese è la striscia aperta). La vista scelta
  resta finché si cambia pagina.
- **Istruttore**: clic su un orario libero → finestra con un'ora proposta;
  clic nella riga "tutto il giorno" → finestra con la casella **Tutto il
  giorno** spuntata (che nasconde Inizio e Fine);
  trascinamento → finestra con quell'intervallo; **Nuovo slot** → finestra con
  la prossima mezz'ora libera da adesso. Finestra: Data, Inizio, Fine
  (`type="time"` con `step="900"`), Attività (solo le sue abilitate), Soci
  (ricerca come `SocioSelect`, scelti come etichette con ×). In basso **Elimina
  slot** (con Conferma). Un 409 per soci in conflitto: R34.
- **Socio**: nessuna selezione né bottone; il blocco mostra orario, attività e
  istruttore; il clic apre il dettaglio in sola lettura.
- **Admin**: filtro **Istruttore** (tutti / uno); il dettaglio mostra i
  partecipanti. Se è anche istruttore, i suoi slot si comportano come sopra.

### Testi

- Vuoto, istruttore: "Nessuno slot in questa settimana. Seleziona un orario
  libero o usa Nuovo slot."
- Vuoto, socio: "Nessun incontro in programma in questa settimana."
- Vuoto, admin: "Nessuno slot in questa settimana."
- Bottoni: "Nuovo slot", "Salva", "Elimina slot"; la conferma ripete l'azione
  ("Slot eliminato").
- Slot di oggi aperto dall'istruttore: "Oggi lo slot non si modifica più: puoi
  solo eliminarlo."

### Manuale

Sezioni in `frontend/src/manuale/sezioni.tsx`: calendario del socio, calendario
dell'istruttore (creare, spostare, eliminare, regola del giorno prima),
calendario dell'admin, notifiche del calendario.

## Manuale d'uso

Controllato il 2026-12-17, su richiesta di Luca, ruolo per ruolo contro
quello che la pagina fa davvero. Sezioni di `frontend/src/manuale/sezioni.tsx`:

| Ruolo | Sezione | Cosa dice |
|---|---|---|
| Socio | *Il calendario dei tuoi incontri* | Cosa vede (solo i propri incontri, colore dell'istruttore), viste su computer e striscia su telefono, pallini, barre di tutto il giorno; frecce, **Oggi** e **+N** del mese (aggiunti il 17/12) |
| Socio, istruttore, admin | *Le notifiche del calendario* | Attivazione nella card **Notifiche**, prova, dispositivi, promemoria (socio) e riepilogo del giorno (istruttore); l'avviso "notifiche spente" con **Riattivale** (aggiunto il 17/12) |
| Istruttore | *Programmare gli incontri: il Calendario* | Creare, modificare fino al giorno prima, eliminare, sovrapposizioni, avvisi ai soci; cosa c'è scritto nei blocchi, trascinamento solo in Giorno e Settimana, pressione lunga sul telefono, spostamento solo da domani (aggiunti il 17/12) |
| Admin | *Calendario e colori degli istruttori* | Tutti gli slot in sola lettura, filtro **Tutti gli istruttori**, scelta del colore, soci e attività non eliminabili con slot futuri |
| Admin | *Impostazioni* | Card **Notifiche** e colonna **Colore** |

Nello stesso controllo è emerso che la 022 era arrivata in main senza la
parte di manuale che chiedeva (R32), e senza l'ultimo giro di modifiche
(Impostazioni, Soci, Ricevute): recuperati su questo branch il 17/12, vedi la
022 › *Test dell'utente*. Da qui la regola nuova in AGENTS.md e la sezione
*Manuale d'uso* nel template delle spec.

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Slot e incontro | Entità separate (`calendario_slot`), nessun effetto su voucher e Resoconti | Scelta di Luca (punto 4); l'incontro è contabilità a posteriori |
| Un'attività per slot | `attivita_id` NOT NULL | Richiesta di Luca |
| Socio in conflitto | Non inserito, 409 con l'elenco, nulla salvato | Scelta di Luca (punto 1): il socio resta dove era già |
| Data e ore | `DATE` + `TIME` da muro, fuso solo per "oggi" e per le 9:00 | Convenzione di `schema.sql` |
| Modifica ed eliminazione | Modifica fino al giorno prima, eliminazione fino al giorno stesso, poi sola lettura | Scelta di Luca (punto 10) |
| Titolare | Sempre il `sub` del token | Come gli incontri |
| Permessi dell'admin | Legge tutto, scrive solo i propri se è istruttore | Richiesta di Luca; ruolo e privilegio admin indipendenti (AGENTS.md) |
| Rifiuto di accesso | 404 a chi non vede lo slot, 403 all'admin che lo vede | Non rivelare slot altrui; all'admin dire perché non può |
| Canale e priorità | Solo push, `urgency: 'normal'`, solo col modulo Calendario | Scelte di Luca |
| Ora delle notifiche programmate | 9:00 fisse, batch giornaliero con timer nel backend | Scelta di Luca (punto 11); il timer evita manifest per club e recupera un giro saltato |
| Componente | FullCalendar 7 (MIT) | Scelta di Luca (punti 9, 12 e 14): ha già viste giorno, settimana e mese, selezione e trascinamento a scatti |
| Colore degli istruttori | Tavolozza fissa di 12, unico nel club (vincolo `UNIQUE`), scelto dall'admin, primo libero in automatico | Scelta di Luca (punto 16); una tavolozza fissa garantisce colori distinti e leggibili, cosa che un selettore libero non fa |
| Vista mese | Su computer `dayGridMonth` con righe brevi e "+N"; su telefono la striscia dei giorni che si apre sull'intero mese | Richiesta di Luca (punto 13): su telefono la riga della settimana si espande e mostra il mese allo stesso modo |
| Regola sui browser | Rimessa in `AGENTS.md` su questo branch (R41) | Nella 022 era un requisito (R31), ma nel merge in `main` era andata persa |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Creare gli slot come `incontro` con data futura | Un incontro addebita il voucher e finisce nei Resoconti; uno slot programmato non deve |
| Salvare inizio e fine come `TIMESTAMPTZ` | Contro la convenzione di `schema.sql`; lo slot scivolerebbe al cambio d'ora |
| Socio in conflitto inserito con conferma dell'istruttore (prima proposta) | Luca: il socio non va inserito, resta nello slot in cui è già |
| Slot ricorrenti e Duplica | Luca: per ora no |
| Notifiche programmate a orario scelto dall'utente e timer ogni minuto (prima proposta) | Luca: ora fissa 9:00 per tutti, batch una volta al giorno |
| CronJob Kubernetes per il batch | Un manifest per club da generare in pipeline, e un giro saltato non si recupera da solo |
| Componente calendario scritto da noi (prima proposta) | Luca preferisce un componente pronto; FullCalendar copre tutto |
| FullCalendar 6, react-big-calendar, Schedule-X | Vedi la tabella in [Il componente](#il-componente-fullcalendar-7) |
| `Temporal` nel nostro codice | Non Baseline (manca Safari); la regola di AGENTS.md esclude i polyfill |
| `popover` e anchor positioning per il dettaglio | Non Baseline widely available; il dettaglio usa il `Modal` della 022 |
| Colore scelto dall'istruttore, o solo automatico | Luca: lo sceglie l'admin, che vede tutti gli istruttori insieme |
| Selettore di colore libero (qualunque esadecimale) | Due colori quasi uguali passerebbero il vincolo di unicità; il contrasto col testo non sarebbe garantito |
| Vincolo `EXCLUDE` per le sovrapposizioni | Richiede `btree_gist` e non elenca i soci in conflitto |
| Navigazione a frecce fra i blocchi scritta da noi | Andrebbe costruita sopra il DOM di FullCalendar, che cambia fra versioni |
| Vista Settimana su telefono con scorrimento laterale | Sette colonne in 390 px sono illeggibili; c'è la striscia dei giorni |
| `dayGridMonth` di FullCalendar anche su telefono, con l'attività accorciata in ogni casella | Luca preferisce la striscia della settimana che si apre sul mese con lo stesso aspetto; caselle da 50 px con testo a 11 px si leggono male |

## Letture confermate

Tre punti in cui le risposte del 15/12 andavano lette; Luca le ha confermate la
sera stessa.

1. **Push e moduli** (punto 7): le notifiche del calendario esistono solo con
   `ENABLE_MODULE_CALENDARIO=true`. Le push delle ricevute (019) restano legate
   al modulo Ricevute come oggi; le rotte di iscrizione dei dispositivi sono
   attive con l'uno **o** l'altro modulo.
2. **`temporal-polyfill` dentro FullCalendar 7**: lo usa la libreria al suo
   interno, senza toccare l'oggetto globale; non va contro la regola "niente
   polyfill" (punto 14, R41).
3. **"Tutte le notifiche alle 9"** (punto 11): vale per le notifiche
   **programmate** (riepilogo e promemoria). Le **immediate** (nuovo, spostato,
   tolto, annullato) partono subito. Il riepilogo dell'istruttore si attiva o
   si spegne, spento per default. Uno slot si crea anche per oggi; uno passato
   è in sola lettura.

## Rischi e impatti

- **Rotte push con due moduli**: la condizione di `/api/push/*` cambia (punto 1
  di Letture confermate); da ricontrollare il test "ogni modulo spento con tutte le
  sue rotte a 404" della 014.
- **Eliminazione di soci e attività**: un nuovo 409 (R18), da spiegare nel
  frontend come per gli incontri.
- **Batch nel backend**: un errore non deve fermare le API (R29).
- **Dimensione del frontend**: FullCalendar (viste timegrid e daygrid, interaction) più
  il polyfill interno pesano qualche decina di KB compressi. La pagina
  Calendario si carica comunque col resto dell'app (la 022 ha scartato
  `React.lazy` per rotta per via della cache del service worker).
- **Aggiornamenti di FullCalendar**: si aggiorna con le altre dipendenze;
  `eventContent` e le opzioni usate sono API pubbliche, non il suo DOM.
- **Docs e configurazione**: `funzionalita.md`, `ruoli-e-permessi.md`,
  `api.md`, `variabili-e-secret.md` (`ENABLE_MODULE_CALENDARIO`,
  `CLUB_TIMEZONE`), `.github/README.md` e i workflow di deploy per la Variable
  nuova (consegnati come patch per `.github`), seed con qualche slot di esempio.

## Test dell'utente

Da compilare durante la prova.

Cosa provare (con `bash scripts/seed-demo-data.sh`, che crea otto slot attorno
a oggi; vedi `scripts/seed/README.md`):

1. Da **Bianchi** (istruttore), su computer: Settimana e Mese; creare uno slot
   trascinando sulla griglia, spostarne uno di domani trascinandolo, provare a
   inserire Moretti domani alle 16:30 (è già con Bianchi alle 16: 409 con il
   suo orario) e a cambiare lo slot di oggi di Ferrari (non si può: solo
   eliminarlo, da Ferrari).
2. Da **admin**: tutti gli slot nei due colori, il filtro per istruttore, il
   mese con la barra dello stage; Impostazioni › Abilitazioni degli
   istruttori › Colore.
3. Da **Moretti** (socio), sul telefono: la striscia dei giorni, Mostra il
   mese, il dettaglio di uno slot senza gli altri partecipanti; Impostazioni ›
   Notifiche: attivazione con la prova, promemoria il giorno prima.
4. Le push: dall'app installata, con le notifiche attive su Moretti, Bianchi
   che sposta o elimina lo slot di domani.

## Verifica

Da compilare dopo il test dell'utente.

Fatto al 2026-12-15, prima del test dell'utente:

- Suite delle API completa **370/370** verde (Node 26, Testcontainers), con
  quattro file nuovi (`calendario.test.ts` 32, `calendario-notifiche.test.ts`
  6, `calendario-promemoria.test.ts` 9, `istruttori-colore.test.ts` 5) e il
  test dei moduli spenti; `calendario.test.ts` e `calendario-promemoria.test.ts`
  rilanciati dopo le ultime modifiche (41/41).
- Frontend: `tsc -b` e build ok, lint 0 errori (16 warning già presenti su
  `main`).
- App completa avviata nel container (migrazioni, authorizer, backend col
  modulo acceso, frontend, seed): screenshot da istruttore, admin e socio su
  computer e telefono, finestra di modifica, scelta del colore, card Notifiche.
- `redocly lint` di `backend/docs/openapi.yaml`: nessun errore nuovo (restano i
  quattro `nullable` già presenti).
