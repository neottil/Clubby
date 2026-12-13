# 020 — Card voucher e tessera allineate, movimenti a tutta larghezza; ricevuta per email anche dopo una notifica

## Stato

- [ ] Draft
- [x] Approvata (Luca, 2026-12-12)
- [x] In test (utente)
- [x] Completata (Luca, 2026-12-13)

**Versioni**: `frontend 2.19.2`. Le parti 1 e 2 sono arrivate in `main` con
`frontend 2.19.1` (2.19.0 alzata da 2.18.0, più un patch); 2.19.2 è il menu
*Invia la notifica* / *Invia per email* al posto del link. Backend e authorizer
non si toccano.

La spec ha due parti indipendenti. La seconda (R10–R16) è stata aggiunta da
Luca il 2026-12-13, con la prima già in test: una correzione al flusso di
invio della spec 019, messa qui invece che in una spec nuova per sua scelta.

## Problema

Nella pagina **Voucher**, chi ha una scheda socio vede in cima due card
affiancate (spec 007, R11): **Il tuo voucher** a sinistra e **La tua tessera**
a destra, in due colonne di uguale larghezza sopra `MOBILE_BREAKPOINT`
(640 px). Le card stanno allineate in alto (`alignItems: 'flex-start'`), quindi
ognuna è alta quanto il proprio contenuto: le due card hanno altezze diverse e
la riga sembra disordinata.

Quando il socio apre **Mostra i tuoi movimenti** (o l'admin apre **Ricarica il
tuo voucher**), il pannello si apre *dentro* la card del voucher, che si
allunga solo nella colonna di sinistra. La tabella dei movimenti, che ha cinque
o sei colonne, resta stretta in metà pagina e scorre di lato, mentre a destra,
sotto la tessera, resta un grande vuoto bianco.

Il problema c'è solo con il modulo tesseramento attivo (senza, la card del
voucher è da sola e occupa già tutta la larghezza) e solo su schermo largo (sul
telefono le card stanno già una sopra l'altra, a tutta larghezza).

### Parte 2 — la notifica "inviata" che il socio non vede

Con la spec 019 una ricevuta va al socio come ha scelto lui: per email o come
notifica nell'app. Se la notifica **non viene consegnata** (i servizi push la
rifiutano, nessun dispositivo), l'admin vede l'errore e sceglie fra
**Riprova la notifica** e **Invia per email** (S3 della 019).

Ma "consegnata" vuol dire solo che i servizi push di Apple o Google l'hanno
accettata. Il socio può non vederla lo stesso: notifiche silenziate, telefono
spento, app disinstallata senza che il servizio lo sappia ancora. In quel caso
per Clubby l'invio è riuscito, e l'admin non ha più modo di mandare la
ricevuta per email:

- dalla riga di **Ricevute emesse**, la finestra **Invia** propone solo una
  seconda notifica;
- dopo **Riprova la notifica** riuscita, la finestra si chiude da sola (dalla
  riga) o mostra solo "Inviata come notifica" (nel passo finale
  dell'emissione), e l'opzione email sparisce.

Il backend invece lo permette già: `POST /api/documenti/:id/invio` con
`canale: "email"` è accettato qualunque sia stato l'ultimo invio.

## Obiettivo

Le due card hanno sempre la stessa altezza, e la lista dei movimenti (o la
ricarica) del proprio voucher si apre a tutta larghezza, sotto entrambe le
card, restando visivamente parte della card del voucher.

Parte 2: per una ricevuta che va come notifica, l'admin può sempre mandarla
anche per email, per quella volta, sia dalla riga di Ricevute emesse sia dopo
**Riprova la notifica**, anche quando la notifica risulta consegnata.

## Fuori perimetro

- **Il pannello dei movimenti di un altro socio** (admin e istruttore, dalla
  tabella dei voucher): si apre già sotto la tabella, a tutta larghezza.
- **La soglia delle due colonne**: resta `MOBILE_BREAKPOINT` (640 px), come
  deciso nella spec 007 (R11). Non si sposta a `MD_BREAKPOINT` (768 px).
- **Il contenuto delle card** (dati, etichette, bottoni): non cambia.
- **Schermo stretto** (sotto 640 px): card una sopra l'altra, tessera sopra,
  pannello dentro la card del voucher, come oggi.
- **Modulo tesseramento spento**: la card del voucher è da sola e il pannello
  resta al suo interno, come oggi.
- **Parte 2, backend e API**: non cambiano. Il canale `email` è già accettato
  dopo qualunque invio; si aggiunge solo un test che lo fissi (R16).
- **Parte 2, invio multiplo**: resta com'è. Una notifica consegnata conta come
  inviata; per mandare per email una ricevuta che il socio non ha visto si
  passa dalla sua riga.
- **Parte 2, nessun ripiego automatico** sull'email e nessuna conferma di
  lettura dal telefono: resta l'admin a decidere (S3 della 019).

## Requisiti

| # | Requisito | Test |
|---|---|---|
| R1 | Sopra `MOBILE_BREAKPOINT`, con la card La tua tessera visibile, le due card hanno la **stessa altezza**: quella della più alta delle due, a pannello chiuso | Controllo manuale: pagina Voucher da socio con voucher e tessera (seed), finestra larga; il bordo inferiore delle due card è alla stessa altezza |
| R2 | Restano due colonne di uguale larghezza (spec 007, R11), Il tuo voucher a sinistra e La tua tessera a destra | Controllo manuale: finestra larga, le due card hanno la stessa larghezza |
| R3 | Sopra `MOBILE_BREAKPOINT`, con la card La tua tessera visibile, il pannello **Movimenti** del proprio voucher si apre sotto le due card e occupa **entrambe le colonne** | Controllo manuale: da socio, Mostra i tuoi movimenti; la tabella parte dal bordo sinistro della card del voucher e arriva al bordo destro della card della tessera |
| R4 | Il pannello aperto è unito alla card del voucher: il bordo azzurro della card scende dalla colonna di sinistra e si allarga sotto la card della tessera, in un unico contorno a "L rovesciata"; la card della tessera resta staccata, con lo stesso spazio di 16 px che la separa dal voucher | Controllo manuale: con i movimenti aperti il bordo azzurro è continuo dal titolo Il tuo voucher fino al fondo della tabella, senza linee interne fra card e pannello; fra la tessera e il pannello c'è uno spazio bianco |
| R5 | Il pannello **Ricarica** del proprio voucher (solo admin con scheda socio) si apre nello stesso modo dei movimenti (R3, R4) | Controllo manuale: da admin con voucher proprio, Ricarica il tuo voucher; il form si apre sotto le due card, a tutta larghezza, unito alla card del voucher |
| R6 | Aprendo il pannello la card della tessera non cambia altezza; la card del voucher scende fino al pannello, nello spazio di 16 px sotto la tessera, e lì si allarga | Controllo manuale: aprendo e chiudendo i movimenti il fondo della tessera non si sposta; a pannello aperto il bordo superiore del pannello, sotto la tessera, è 16 px più in basso del fondo della tessera |
| R7 | Sotto `MOBILE_BREAKPOINT` nulla cambia: tessera sopra, voucher sotto, pannello dentro la card del voucher | Controllo manuale: preset mobile del browser (ricaricando la pagina), movimenti aperti dentro la card del voucher |
| R8 | Con il modulo tesseramento spento (o per l'admin senza scheda socio, che non vede le card) nulla cambia | Controllo manuale: `ENABLE_MODULE_TESSERAMENTO` diverso da `true`, la card del voucher è da sola a tutta larghezza e il pannello resta dentro |
| R9 | Il manuale (`frontend/src/manuale/sezioni.tsx`, sezione Il tuo voucher e i movimenti) dice che, su schermo largo, l'elenco dei movimenti si apre a tutta larghezza sotto le due card | Controllo manuale: apertura del manuale da socio con il modulo tesseramento attivo |
| R10 | Ricevute emesse › **Invia** della riga, ricevuta che va come notifica (`canale_invio` `push`): il bottone della finestra è un **bottone con menu**, come Crea e invia / Crea nella creazione, con **Invia la notifica** (proposta) e **Invia per email**. Scegliendo Invia per email compare il campo **Invia a** con l'email della scheda (modificabile) e il bottone diventa Invia per email. Vale con ultimo invio assente, riuscito o non consegnato | Controllo manuale da admin: ricevuta di un socio con notifiche attive già inviata come notifica; Invia della riga, freccia del bottone, Invia per email, invio; l'email arriva all'indirizzo scritto e la colonna Invio mostra l'invio per email |
| R11 | Ricevute emesse › **Invia** della riga, ultima notifica **non consegnata**: la voce proposta del menu si chiama **Riprova la notifica**; Invia per email resta nel menu | Controllo manuale da admin: socio con notifiche attive e nessun dispositivo raggiungibile; Invia della riga mostra l'errore in rosso e il bottone Riprova la notifica con la freccia |
| R12 | Dopo **Riprova la notifica** l'email resta a portata: nella finestra della riga una Riprova riuscita chiude la finestra come ogni invio riuscito, e riaprendola il menu offre ancora Invia per email (R10); nel passo finale il bottone con menu resta, con Invia la notifica proposta | Controllo manuale da admin: notifica non consegnata, poi dispositivo raggiungibile; Riprova la notifica dal passo finale; il bottone con menu resta e Invia per email manda la ricevuta |
| R13 | Passo finale dell'emissione (**Crea e invia**), ricevuta partita come notifica, consegnata o no: sotto l'esito c'è lo stesso bottone con menu (Invia la notifica, o Riprova la notifica se non consegnata, / Invia per email); con l'email partita il bottone sparisce e resta "Inviata per email a …" | Controllo manuale da admin: Crea e invia per un socio con notifiche attive; nel passo finale la freccia, Invia per email, invio; il messaggio diventa Inviata per email |
| R14 | L'invio per email da R10–R13 vale **solo per quella volta**: la preferenza del socio resta la notifica, come nella 019 | `push-invio.test.ts` › "dopo una notifica consegnata l'admin la manda comunque per email" (la preferenza resta `push`) |
| R15 | Senza casella email configurata la voce **Invia per email** del menu è spenta e dice perché, come le voci spente di Crea e invia | Controllo manuale da admin con la card Invio email delle Impostazioni vuota: nel menu Invia per email è grigia, con il motivo sotto |
| R16 | `POST /api/documenti/:id/invio` con `canale: "email"` è accettato anche dopo una notifica **consegnata**, e risponde con `canale` `email` e l'email della scheda come destinatario | `push-invio.test.ts` › "dopo una notifica consegnata l'admin la manda comunque per email" |

Coinvolti: chiunque abbia una scheda socio collegata (socio, istruttore, admin
socio), nella pagina **Voucher**. La ricarica (R5) riguarda solo l'admin.
R10–R16 riguardano solo l'admin, in **Ricevute** (Ricevute emesse e passo
finale dell'emissione), con il modulo ricevute attivo.

## Modello dati

Nessuna variazione di schema.

## API

Nessuna variazione. Parte 2: `POST /api/documenti/:id/invio` accetta già
`canale: "email"` dopo qualunque invio; R16 aggiunge solo il test.

## Interfaccia

Solo `frontend/src/pages/VouchersPage.tsx`.

- Il contenitore delle due card passa da `flex` a **CSS grid** a due colonne
  (`1fr 1fr`, gap 16 px). Gli elementi di una riga di grid si allungano da soli
  all'altezza della riga (`align-items: stretch`), e questo dà R1 senza
  misurare niente in JavaScript.
- A pannello aperto la grid ha due righe separate da 16 px: le card (riga 1)
  e il pannello (riga 2, `grid-column: 1 / -1`). La card del voucher perde il
  bordo inferiore e gli angoli inferiori arrotondati e, con un margine
  inferiore negativo di 16 + 2 px, scende nello spazio fra le righe e copre il
  bordo superiore del pannello nel tratto della colonna di sinistra: ne nasce
  il contorno unico a "L rovesciata" di R4. Un padding inferiore uguale al
  margine negativo tiene la riga 1 alta come a pannello chiuso (R6). Il
  pannello ha bordo azzurro su tutti i lati, con l'angolo in alto a sinistra
  vivo. L'ombra della card è tagliata in basso (`clip-path`), altrimenti
  cadrebbe sul pannello come una riga grigia.
- Sotto `MOBILE_BREAKPOINT`, o senza la card della tessera, il pannello resta
  dentro la card del voucher come oggi (`sezioneInCard`).

Su schermo stretto la tabella dei movimenti scorre di lato come oggi
(`TableScroll`).

Parte 2: `frontend/src/components/InvioRicevute.tsx` e `RicevutaEmessa.tsx`,
con il `BottoneConMenu` già usato da Crea e invia / Crea (spec 017, S3).

- `ModaleInvio`, ricevuta che va come notifica: nel piede, al posto di
  **Invia**, il bottone con menu **Invia la notifica** (o **Riprova la
  notifica** dopo una non consegnata) / **Invia per email**. Con l'email
  scelta il corpo mostra il campo **Invia a** con la nota "Solo per questa
  volta" (R10, R11). La finestra a sé per la notifica non consegnata della 019
  sparisce: è la stessa finestra, con l'errore in rosso.
- `RicevutaEmessa`: con la ricevuta partita come notifica, consegnata o no,
  sotto l'esito lo stesso bottone con menu, nel corpo (il piede ha già Chiudi
  e Scarica il PDF) (R12, R13).
- Il componente `AzioniNotificaNonConsegnata` della 019 (bottone Riprova più
  campo email sempre aperto) è sostituito da `InvioNotificaOEmail`.

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Disposizione (approvata da Luca il 2026-12-12) | Due colonne uguali alte uguali, pannello a tutta larghezza unito alla card del voucher a "L rovesciata" (R1–R6) | Risolve entrambi i problemi: le card allineate e la tabella dei movimenti larga quanto la pagina. Non cambia le proporzioni decise con la spec 007, e la "L" lascia chiaro che il pannello appartiene al voucher e non alla tessera |
| Come si ottiene l'altezza uguale | CSS grid, non misure in JavaScript | Lo fa il browser, anche al ridimensionamento e al cambio di contenuto, senza render aggiuntivi |
| Soglia delle due colonne | Resta `MOBILE_BREAKPOINT` (640 px) | È quella della spec 007 (R11); spostarla non è stato chiesto e cambierebbe cosa vede chi usa un tablet in verticale |
| Parte 2 nella spec 020 | Correzione della 019 scritta qui | Luca (2026-12-13): "inseriamo questa fix nella spec 20". La 019 non si tocca |
| Email quando la notifica risulta consegnata | Sempre disponibile | "Consegnata" dice solo che Apple o Google l'hanno presa in carico, non che il socio l'abbia vista: solo l'admin, parlando col socio, lo sa |
| Come si sceglie l'email | Bottone con menu, notifica proposta ed email nel menu, ovunque (riga, passo finale, dopo Riprova) | Luca (2026-12-13), dopo aver visto il link: "metti una dropbox su invia con la doppia scelta, come c'è anche durante la creazione della ricevuta". Stesso gesto di Crea e invia / Crea |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| La card della tessera a **3/12** della larghezza, il voucher a 9/12 (alternativa proposta da Luca, scartata da lui il 2026-12-12 dopo gli screenshot) | Allarga la tabella dei movimenti solo in parte (9/12 invece di 12/12): il vuoto sotto la tessera resta, più stretto. Fra 640 e circa 1000 px la tessera a 3/12 sarebbe larga 150–250 px, troppo poco per numero, stato e due date senza andare a capo, e servirebbe una seconda soglia. Cambia anche la decisione della spec 007 (due colonne uguali) |
| Pannello a tutta larghezza come **card a sé**, staccata sotto le due card | Funziona, ma il pannello non sembra più del voucher: potrebbe essere letto come dettaglio della tessera. Il contorno unito (R4) lo evita |
| Altezza uguale misurando le card in JavaScript (`ResizeObserver`) | Più codice e un render in più per ottenere ciò che la grid fa da sola |
| Parte 2: link "La notifica non è arrivata? Mandala per email" che apre il campo (prima implementazione, 2026-12-13) | Scartato da Luca dopo averlo provato: vuole la doppia scelta sul bottone Invia, come nella creazione della ricevuta. Un link sotto il testo è un secondo modo di fare la stessa scelta che altrove si fa dal menu del bottone |
| Parte 2: campo email sempre aperto anche con la notifica consegnata | Nel caso normale (notifica arrivata) aggiunge un campo e un bottone a ogni invio, e l'email sembra un'alternativa alla pari della notifica che il socio ha scelto |
| Parte 2: ripiego automatico sull'email dopo un tempo senza apertura della notifica | Servirebbe sapere se la notifica è stata aperta (un ritorno dall'app al backend) e manderebbe email che il socio non ha chiesto: già scartato con la S3 della 019 |

## Rischi e impatti

- **Solo la pagina Voucher, solo le card in cima**: la tabella dei voucher e il
  pannello dei movimenti degli altri soci non cambiano.
- **Contorno a "L"**: dipende dalla sovrapposizione di 2 px fra card e pannello.
  Se cambia lo spessore del bordo della card (`mioVoucher`) va cambiata anche
  la sovrapposizione: le costanti `BORDO_CARD` e `SPAZIO_CARD` stanno in un
  posto solo, accanto agli stili.
- **Dispositivi intermedi** (640–768 px): le due colonne restano strette come
  oggi; il pannello invece guadagna larghezza.
- **Parte 2**: l'admin potrebbe mandare una ricevuta due volte (notifica e
  email). È voluto, ed è lo stesso caso del reinvio della 017; la colonna Invio
  mostra comunque l'ultimo.

## Test dell'utente

Provata da Luca in ambiente dev (2026-12-13).

- **Parte 1** accettata com'è dopo gli screenshot: scelta la "L" su due colonne,
  scartata la tessera a 3/12.
- **Parte 2**: la prima versione, con il link "La notifica non è arrivata?
  Mandala per email", è stata scartata da Luca; sostituita dal bottone con menu
  *Invia la notifica* / *Riprova la notifica* / *Invia per email* (frontend
  2.19.2), accettata.

## Verifica

- **R1–R9**: controlli manuali di Luca in dev sulla pagina Voucher (schermo
  largo, telefono, modulo tesseramento attivo).
- **R10–R13 e R15**: controlli manuali di Luca in dev in Ricevute (finestra
  Invia della riga, passo finale di Crea e invia).
- **R14 e R16**: coperti da `tests/api/push-invio.test.ts` > "dopo una notifica
  consegnata l'admin la manda comunque per email" (13/13 verdi con Podman il
  2026-12-13).
- Build del frontend e lint senza errori.
