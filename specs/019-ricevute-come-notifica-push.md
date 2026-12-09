# 019 — Ricevute come notifica push

## Stato

- [x] Draft
- [ ] Approvata
- [ ] In test (utente)
- [ ] Completata

**Versioni**: da compilare alla chiusura. Previsti `backend` minor e `frontend`
minor, sopra le versioni portate dalla 017. L'authorizer non si tocca.

**Dipende da**: spec [012](012-app-installabile-pwa.md) (app installabile,
service worker) e spec [017](017-invio-ricevute-email.md) (invio delle ricevute,
registro `documento_invio`, chiave di cifratura nel Secret). Si implementa
**dopo** che la 017 è in `main`: ne estende tabelle, rotte e bottoni.

## Problema

Con la spec 017 l'admin manda una ricevuta per email, sempre e solo per email.
Per il socio che usa Clubby come app sul telefono (spec 012) la posta è un
giro in più: la ricevuta arriva in una casella che magari legge di rado, mentre
l'app è già lì e la ricevuta, dentro, c'è già (spec 004).

Oggi il socio non ha nessun modo di dire come preferisce riceverla, e Clubby non
sa mandare nessun avviso al telefono: le notifiche push sono state rimandate
dalla spec 012 perché mancavano chiavi, iscrizioni dei dispositivi e invio dal
backend.

Chi ne soffre: il **socio con l'app installata**, che vorrebbe un avviso
nell'app e non un'email; e l'**admin**, che non deve dover ricordare la
preferenza di ciascuno.

## Obiettivo

Il socio sceglie da **Impostazioni** se ricevere le ricevute come **notifica
push** o per **email**; la notifica si può scegliere solo dall'app installata, e
Clubby lo guida ad attivarla su iPhone e Android verificando che arrivi davvero.
Quando l'admin usa **Crea e invia**, o reinvia dall'elenco, il canale lo decide
la scelta del socio: l'admin non lo sceglie e non deve conoscerlo, e interviene
solo se una notifica non viene consegnata.

## Fuori perimetro

| Cosa | Perché |
|---|---|
| Notifiche di altro genere (incontro registrato, saldo basso, tesseramento in scadenza) | Una cosa alla volta. Chiavi, iscrizioni e invio di questa spec le rendono possibili dopo, ciascuna con la sua spec |
| Il PDF dentro la notifica | Il contenuto di una push sta in circa 4 KB. La notifica avvisa e apre la ricevuta nell'app, che la scarica come oggi |
| Notifica al socio senza account (scheda "solo gestionale") e all'intestatario di una ricevuta libera | Senza account non c'è un'app in cui entrare né un dispositivo da iscrivere: per loro resta l'email della 017 |
| Scelta del canale da parte dell'admin, al posto del socio | Luca (2026-12-08): la modalità si prende automaticamente dalla scelta del socio |
| Push dal sito aperto in una scheda del browser | Luca (2026-12-08): senza app installata la push non si può scegliere. Su iPhone comunque non funzionerebbe |
| App sugli store (Capacitor) e notifiche native | Scartate dalla 012; questa spec usa la Web Push standard della PWA |
| Conferma che il socio ha **letto** la notifica | Il servizio push dice solo di aver accettato il messaggio. La verifica di questa spec riguarda la configurazione del dispositivo, non la lettura di ogni ricevuta |

## Analisi dei punti critici

### 1. Come funziona una notifica push in una PWA

Quattro pezzi, tutti da costruire:

1. **Una coppia di chiavi VAPID** per club. La pubblica la usa il browser per
   iscriversi, la privata firma ogni invio: il servizio push accetta solo
   messaggi firmati dalla chiave con cui il dispositivo si è iscritto.
2. **L'iscrizione del dispositivo**. Dall'app, dopo il consenso del socio,
   `pushManager.subscribe()` restituisce un *endpoint* (un URL del servizio push
   del produttore: Google per Chrome e Android, Apple per iPhone, Mozilla per
   Firefox) e due chiavi per cifrare il contenuto. L'app li manda al backend,
   che li salva legati all'account.
3. **L'invio dal backend**: un `POST` cifrato all'endpoint, firmato con la
   chiave privata. Lo consegna il servizio push quando il telefono è
   raggiungibile, anche ad app chiusa, entro il TTL indicato.
4. **Il service worker** riceve il messaggio (evento `push`), **mostra** la
   notifica e, al tocco (evento `notificationclick`), apre l'app sulla ricevuta.

Regola comune a tutte le piattaforme: **ogni push deve mostrare una
notifica** (`userVisibleOnly: true`). Le push silenziose non sono ammesse, e
Safari revoca l'iscrizione a chi ne manda.

### 2. iPhone e iPad

Verificato sulla documentazione WebKit e dei fornitori di push:

- serve **iOS/iPadOS 16.4 o successivo**;
- funziona **solo nell'app aggiunta alla schermata Home** e aperta dalla sua
  icona, con `display: standalone` nel manifest (già così dalla 012). Una scheda
  di Safari, Chrome o Firefox non può chiedere il permesso;
- il permesso si può chiedere **solo in risposta a un tocco** dell'utente su un
  bottone dell'app ("Attiva le notifiche"), mai all'apertura;
- se il socio rifiuta, iOS **non ripropone** la richiesta: la notifica si
  riattiva da **Impostazioni › Notifiche › <nome del club>**, e se l'app non è
  in elenco bisogna rimuoverla dalla Home e aggiungerla di nuovo;
- le modalità **Full immersione / Non disturbare** possono silenziare le
  notifiche senza che l'app lo sappia;
- iOS tiene separati i dati di Safari e dell'app installata (già detto nella
  012): l'accesso, e quindi l'iscrizione, si fa dentro l'app;
- il servizio push di Apple rifiuta (403 `BadJwtToken`) una firma VAPID il cui
  *subject* non è un `mailto:` o un URL `https:` ben formato: si usa
  `https://<APP_DOMAIN>`.

Da iOS 18.4 esiste anche la *Declarative Web Push* (notifica descritta nel
contenuto, senza service worker): non serve qui, vedi Alternative scartate.

### 3. Android

- **Chrome** (e gli altri browser Chromium, Firefox, Samsung Internet) supporta
  la push anche senza installazione; per la regola di Luca la si offre solo
  nell'app installata.
- L'app installata da Chrome diventa un'app Android a sé (WebAPK), con la sua
  voce in **Impostazioni › App** e il suo interruttore delle notifiche. Da
  Android 13 il permesso di notifica è un permesso di sistema: può essere spento
  per l'app, o per Chrome, anche se il sito risulta "consentito", e Chrome può
  accorgersene in ritardo.
- Il risparmio energetico di alcuni produttori (Xiaomi, Huawei, Oppo, e
  "app in sospensione" su Samsung) può **ritardare** le notifiche di app poco
  usate: va esclusa l'app (o Chrome) dall'ottimizzazione della batteria.
- Anche qui il permesso si chiede da un tocco su "Attiva le notifiche": Chrome
  blocca in silenzio le richieste fatte all'apertura dai siti che le fanno
  spesso.

Conseguenza per la verifica (punto 10): `Notification.permission` e
l'iscrizione dicono se il browser *permetterebbe* la notifica, non se il telefono
la mostra. L'unica prova vera è mandarne una e vederla arrivare.

### 4. Le chiavi VAPID

Le iscrizioni sono legate alla chiave pubblica con cui sono nate: **se la
coppia cambia, tutte le iscrizioni del club smettono di funzionare** e ogni
socio deve riattivare le notifiche. Chiavi e iscrizioni devono quindi viaggiare
insieme.

**Scelta S1 (Luca, 2026-12-08): A.**

| Opzione | Come | A favore | Contro |
|---|---|---|---|
| **A (scelta)** Generate dal backend, nel database | Al primo bisogno il backend crea la coppia (P-256) e la salva in `impostazione`: pubblica in chiaro, privata **cifrata con la chiave della spec 017** | Nessun passo per club; chiavi e iscrizioni stanno nello stesso database e nello stesso backup, quindi un ripristino le riporta insieme; il secret è già quello introdotto dalla 017, nessuno nuovo | La privata è leggibile da chi ha database **e** chiave della 017, cioè lo stesso perimetro della password SMTP |
| B Negli Environment di GitHub | Variable `VAPID_PUBLIC_KEY` e Secret `VAPID_PRIVATE_KEY` per club, generate a mano (`npx web-push generate-vapid-keys`), portate nel Secret k8s dal deploy come `DB_PASSWORD` | Nessuna chiave nel database | Due valori da generare e copiare per ogni club; una chiave rigenerata per errore spegne tutte le iscrizioni senza che nessuno se ne accorga; un database ripristinato da un altro ambiente ha iscrizioni con chiavi diverse; tocca `.github/` (patch da applicare a mano) |

Con A si riusa la cifratura della 017, che sta già in un modulo comune:
`backend/src/util/cifratura.ts` (`cifra`, `decifra`, `cifraturaDisponibile`),
AES-256-GCM con la chiave `SECRETS_ENCRYPTION_KEY` (Secret di Environment, 32 byte in
base64, scritta dal deploy nel Secret k8s `clubby-secrets`). Nella 017 la
chiave è facoltativa; qui vale lo stesso: **senza `SECRETS_ENCRYPTION_KEY`** il
backend non genera le chiavi VAPID, `GET /api/push/chiave` risponde 409 "Notifiche
non disponibili: manca la chiave di cifratura", e nella card del socio
*Notifica nell'app* è disattivata con lo stesso motivo. Se la chiave cambia e
`decifra` restituisce null, il backend non rigenera da solo la coppia (spegnerebbe
le iscrizioni in silenzio): risponde 409 allo stesso modo finché l'admin non
rimette la chiave giusta.

### 5. La libreria per l'invio

**Scelta S2 (Luca, 2026-12-08): A.**

| Opzione | A favore | Contro |
|---|---|---|
| **A (scelta)** `web-push` (npm) dietro un modulo nostro `backend/src/service/push/`, unico file che la importa, come Nodemailer nella 017 | La libreria di riferimento della Web Push in Node, circa 190 mila download a settimana; fa firma VAPID, cifratura `aes128gcm` (RFC 8291) e generazione delle chiavi | Ultima versione 3.6.7 di gennaio 2024: stabile ma ferma; licenza MPL-2.0 (va bene per l'uso come dipendenza non modificata); qualche dipendenza propria |
| B Implementazione nostra su `node:crypto` e `jose` (già dipendenza del backend) | Nessuna dipendenza nuova | Circa 150 righe di crittografia (ECDH, HKDF, cifratura del contenuto) da scrivere, provare e mantenere: è il genere di codice che nessuno qui vuole possedere |

Il modulo `service/push/` espone `inviaPush(chiavi, iscrizione, contenuto)` e
restituisce l'esito per iscrizione, così cambiare libreria tocca un file.

### 6. Il service worker

Oggi il service worker lo genera `vite-plugin-pwa` in modalità `generateSW` da
una configurazione: non c'è un posto dove scrivere il codice degli eventi
`push` e `notificationclick`.

**Decisione**: passare a `injectManifest`, con un `frontend/src/sw.ts`
in TypeScript che rifà **le stesse cose di oggi** (precache degli asset statici,
`index.html` per le navigazioni con le stesse esclusioni, cache dei loghi
`branding/`, pulizia delle cache vecchie, `clientsClaim`, attivazione su
"Aggiorna") e aggiunge i due eventi. Il file finisce nel bundle con il resto, è
tipizzato e passa da lint e build.

Il rischio è rompere un comportamento della 012: per questo i controlli manuali
della 012 (R7, R8, R9, R13) si ripetono in questa spec (R30).

### 7. La scelta del socio, e "app installata"

**Dove**: in **Impostazioni**, come chiede Luca. Oggi la pagina è solo
dell'admin (`ImpostazioniPage` rimanda a `/soci` chi non lo è, e il menu non la
mostra). Diventa visibile a **chiunque abbia una scheda socio collegata**, con
il modulo Ricevute attivo:

- un socio o un istruttore vede **solo** la card *Le tue ricevute*;
- un admin con una scheda socio la vede in cima, sopra le card del club;
- un admin senza scheda (l'admin iniziale) vede la pagina come oggi.

**La card *Le tue ricevute***: due opzioni, **Email** (predefinita) e
**Notifica nell'app**.

- *Email* mostra l'indirizzo a cui arrivano (quello della scheda) e, se la
  scheda non ne ha, lo dice: "L'admin ti chiederà un indirizzo a ogni invio".
- *Notifica nell'app* è selezionabile **solo nell'app installata**
  (`display-mode: standalone`, la stessa funzione `inAppInstallata()` della
  012) e su un dispositivo che supporta la Web Push. Altrimenti è disattivata
  con il motivo e il rimedio: "Installa l'app per ricevere le notifiche" con il
  bottone **Installa l'app** (quello del menu, spec 012), oppure "Il tuo iPhone
  va aggiornato a iOS 16.4 o successivo".

Il backend non può sapere se l'app è installata: lo controlla il frontend. Il
backend controlla quello che può: la preferenza `push` si salva solo se
l'account ha **almeno un dispositivo iscritto** (R6).

**Il computer** (scelta **S5**, Luca 2026-12-08): Chrome ed Edge installano
Clubby anche su Windows e Mac, in finestra propria. Vale come app installata,
con la stessa regola; la notifica arriva sul computer finché è acceso.

**Più dispositivi**: la preferenza è del socio, le iscrizioni sono dei
dispositivi. Con *Notifica nell'app* la ricevuta va a **tutti** i dispositivi
iscritti del suo account. La card li elenca ("iPhone, attivato il 08/12/2026",
"Android, …", "Questo dispositivo") con un bottone per toglierne uno.

### 8. L'invio dall'admin

**All'admin non interessa quale canale ha scelto il socio** (Luca,
2026-12-08): il passo di conferma non lo nomina, e il bottone resta quello della
017. Il canale lo decide il backend al momento dell'invio.

Il **canale effettivo** di una ricevuta:

| Caso | Canale |
|---|---|
| Ricevuta libera, socio senza account, socio con preferenza Email | Email, come la 017 |
| Socio con preferenza *Notifica nell'app* e almeno un dispositivo iscritto | Push a tutti i suoi dispositivi |
| Socio con preferenza *Notifica nell'app* e nessun dispositivo iscritto (tutti tolti o scaduti) | Push non consegnata: vedi sotto |

**Il bottone** nel passo di conferma:

- **Crea e invia** / **Crea**, come nella 017, quando la ricevuta **si può
  inviare**: il socio ha la push attiva, oppure la casella email è configurata;
- solo **Crea** quando non si può inviare in nessun modo (casella non
  configurata e socio senza push). Con la 019 questo prende il posto della 017
  R21, che mostrava Crea e invia disabilitato: la card *Invio email*
  in Impostazioni resta il posto dove l'admin scopre che l'invio esiste.

Il nome resta **Crea e invia** e non "Crea e notifica": vale per entrambi i
canali e non dice all'admin quale verrà usato.

Il campo **Invia a** della 017 compare solo quando l'invio andrà per email
(precompilato e modificabile come nella 017). Quando andrà come notifica non
c'è niente da scrivere, e il passo di conferma non mostra niente in più.

Nel codice della 017 la scelta si fa in un punto solo:
`backend/src/service/documenti/invio.service.ts` (`inviaRicevuta`,
`inviaDopoEmissione`), che oggi chiama `inviaEmail` di
`service/email/invio.ts`. La 019 vi aggiunge il calcolo del canale effettivo e
la chiamata a `service/push/`.

Il **reinvio** da Ricevute emesse e l'**invio multiplo** seguono la stessa
regola, ricevuta per ricevuta, senza dire all'admin il canale.

**Esito di un invio push**: riuscito se **almeno un** dispositivo è stato
accettato dal servizio push. Un dispositivo che risponde 404 o 410 non esiste
più (app rimossa, permesso revocato, iscrizione scaduta): si cancella
dall'elenco. Gli altri errori si registrano.

**Se la notifica non parte** (scelta **S3**, Luca 2026-12-08: decide l'admin).
Nessun dispositivo, o tutti rifiutati: la ricevuta resta emessa, il tentativo si
registra come fallito e l'admin lo **vede**, con due strade:

- **Riprova**: un nuovo tentativo di notifica (utile se il servizio push era
  irraggiungibile, o se nel frattempo il socio ha riattivato le notifiche);
- **Invia per email**: apre il campo **Invia a** della 017, precompilato con
  l'email della scheda e modificabile, e manda la ricevuta per email **questa
  volta**, senza cambiare la preferenza del socio. Disabilitato con il motivo se
  la casella non è configurata.

Dove compare:

| Punto | Cosa vede l'admin |
|---|---|
| Passo finale dopo **Crea e invia** (017, punto 8) | "Ricevuta n. 12/2026 emessa. La notifica al socio non è stata consegnata." con **Riprova** e **Invia per email**, oltre a Scarica il PDF e Chiudi |
| Ricevute emesse, colonna di stato | L'icona di invio fallito della 017, con il titolo "Notifica non consegnata il …" |
| Ricevute emesse, bottone **Invia** di quella riga | La finestra propone **Riprova** e **Invia per email** |
| Invio multiplo | Le non consegnate restano selezionate come gli altri fallimenti della 017; il riepilogo dice "N notifiche non consegnate". **Invia selezionate** le riprova; per l'email si usa il bottone della riga |

### 9. La notifica e il tocco

Come per l'email della 017 (oggetto automatico, corpo scritto dall'admin):

- **Titolo**, automatico (scelta **S4**, Luca 2026-12-08): "Ricevuta numero
  12/2026 disponibile", con numero e anno della ricevuta, **senza importo**. La
  notifica si vede anche a telefono bloccato: il numero basta a riconoscerla,
  l'importo si vede aprendola. Il nome del club non serve nel titolo: iPhone e
  Android mostrano già, sopra la notifica, il nome dell'app installata.
- **Testo**, impostato dall'admin (Luca, 2026-12-09) nella card **Ricevute** di
  Impostazioni, accanto al testo dell'email delle ricevute che la 017 sposta lì
  (la card *Invio email* resta solo la configurazione della casella). Chiave
  `ricevuta_notifica_testo`, al più **200 caratteri** (oltre, iPhone e Android
  lo tagliano), testo semplice senza segnaposto, come quello dell'email. Vuoto
  vuol dire notifica con il solo titolo. La migrazione lo inizializza con
  "Tocca per aprirla nell'app."
- **Icona**: quella del club generata dalla 012.
- **Al tocco**: si apre l'app (o la si porta in primo piano se è già aperta)
  su una rotta nuova **`/ricevuta/:id`**, per ogni ruolo, che scarica il PDF da
  `GET /api/documenti/:id` (che già permette al socio intestatario) e lo apre
  come fa `ApriRicevuta`. Senza sessione si passa dall'accesso e poi si torna
  lì. La card suggerisce "Resta collegato" (spec 012) per evitare l'accesso a
  ogni tocco.
- **TTL**: 7 giorni. Un telefono spento per una settimana non riceve la
  notifica, ma la ricevuta resta nell'app.

Il contenuto viaggia cifrato fino al dispositivo: il servizio push non lo legge.

### 10. Guida e verifica

Il percorso nella card, quando il socio sceglie *Notifica nell'app*:

1. **Controlli automatici** sul dispositivo: app installata, Web Push
   supportata, `Notification.permission`. Per ogni controllo non superato, la
   card mostra **le istruzioni della sua piattaforma** (iPhone o Android, punto
   2 e 3) e non va avanti.
2. **Attiva le notifiche**: un bottone, perché iOS e Chrome vogliono un tocco.
   Il sistema chiede il permesso; se è concesso il dispositivo si iscrive e
   l'iscrizione va al backend.
3. **Prova automatica**: subito dopo, il backend manda una **notifica di
   prova** a questo dispositivo. Il service worker, ricevendola, la mostra e
   avvisa la pagina aperta. La card scrive "Notifica di prova arrivata" e
   chiede **"L'hai vista comparire?"**:
   - **Sì**: la preferenza si salva su *Notifica nell'app*. Fine.
   - **No**: il dispositivo la riceve ma il telefono non la mostra. La card
     mostra le cause tipiche della piattaforma (Non disturbare / Full
     immersione, notifiche dell'app spente nelle impostazioni di sistema, su
     Android anche Chrome e la batteria) e il bottone **Riprova**.
   - **Non arriva entro 30 secondi**: "La notifica non è arrivata", con le
     stesse istruzioni e **Riprova**. La preferenza resta *Email*.
4. **Invia una notifica di prova**: resta nella card anche dopo, per
   ricontrollare quando si vuole.

**A ogni apertura dell'app installata** con preferenza *Notifica nell'app* il
frontend ricontrolla permesso e iscrizione di **questo** dispositivo:

- permesso revocato: un avviso "Le notifiche sono spente: le ricevute non
  arrivano su questo dispositivo" con il link alla card;
- iscrizione cambiata o persa (succede: il browser la può rinnovare, e il
  service worker non ha il token per riferirlo lui): se il permesso c'è, si
  iscrive di nuovo da solo e lo comunica al backend, senza chiedere niente.

Il socio vede sempre nella card se **nessun dispositivo** è attivo: in quel
caso le notifiche delle ricevute non gli arrivano, finché non le riattiva o
finché l'admin non gliele manda per email (S3).

### 11. Uscire, scollegare, scadere

- **Esci** su un dispositivo toglie la sua iscrizione **prima** di revocare la
  sessione: su un telefono condiviso le ricevute di un socio non devono
  continuare ad arrivare dopo che è uscito. Rientrando, l'iscrizione si rifà da
  sola se il permesso c'è e la preferenza è push (punto 10).
- Le iscrizioni sono legate all'**account** (`sub`), non alla scheda: se
  l'admin scollega l'account dalla scheda, l'invio cerca i dispositivi
  dell'account collegato **in quel momento**, quindi non trova più quelli
  vecchi.
- Al più **10 dispositivi** per account; il più vecchio lascia il posto al
  nuovo.

### 12. Sicurezza dell'endpoint

L'endpoint lo manda il frontend, quindi lo può inventare chiunque abbia un
account: un endpoint come `http://backend-interno:5432/` farebbe fare al backend
richieste verso la rete interna del cluster (SSRF). Il backend accetta solo
endpoint `https` sui **servizi push noti** (`fcm.googleapis.com`,
`*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`)
e rifiuta il resto con 400. La lista è nel codice; la variabile
`PUSH_HOST_AMMESSI` la sostituisce solo per la suite di test.

### 13. Ambiente locale e test

- **Nella suite** (`tests/api/`) un **servizio push finto** (`pushFinto.ts`):
  un piccolo server HTTP che registra le richieste ricevute. Il test crea
  un'iscrizione con chiavi sue, la registra dalle API con un endpoint verso il
  servizio finto (ammesso via `PUSH_HOST_AMMESSI`), e verifica firma VAPID,
  TTL e contenuto **decifrandolo** con le proprie chiavi. Può anche rispondere
  410 per provare la cancellazione. La suite resta black-box.
- **In locale** la push vera funziona su `localhost` (contesto sicuro) con
  Chrome desktop e l'app installata da `npm run build && npm run preview`; dal
  telefono serve l'ambiente `development` in https.
- **Uscita dalla VPS**: il backend deve raggiungere in https i servizi push
  (Google, Apple, Mozilla, Microsoft). La 443 in uscita è normalmente aperta, a
  differenza della 587 della 017; da verificare comunque.

## Scelte

Decise da Luca il 2026-12-08; passano in Decisioni all'approvazione.

| # | Scelta | Deciso |
|---|---|---|
| S1 | Dove stanno le chiavi VAPID | Generate dal backend e salvate nel database, la privata cifrata con `SECRETS_ENCRYPTION_KEY` della 017 |
| S2 | Libreria per l'invio | `web-push` dietro `service/push/` |
| S3 | Notifica non consegnata | L'admin lo vede e sceglie se riprovare o mandare per email; nessun ripiego automatico |
| S4 | Testo della notifica | Titolo automatico "Ricevuta numero 12/2026 disponibile", senza importo; sotto, un testo impostato dall'admin nella card Ricevute (aggiunto il 2026-12-09) |
| S5 | App installata sul computer | Vale come installata |

## Requisiti

Ruoli: **socio** (anche istruttore o admin con una scheda collegata) in
Impostazioni e nell'app installata; **admin** in Ricevute. Tutto con il modulo
Ricevute attivo.

| # | Requisito | Test |
|---|---|---|
| R1 | Con il modulo Ricevute spento tutte le rotte nuove (`/api/push/*`, `/api/preferenze`) rispondono 404 | `moduli-spenti.test.ts` › "ricevute: tutte le rotte rispondono 404" con le rotte nuove aggiunte in `moduli.ts` |
| R2 | `GET /api/push/chiave` restituisce la chiave pubblica VAPID del club a ogni ruolo autenticato; due chiamate danno la stessa chiave, anche dopo un riavvio del backend | `push-iscrizioni.test.ts` › "la chiave pubblica è stabile fra le chiamate e dopo un riavvio" |
| R2-bis | Senza `SECRETS_ENCRYPTION_KEY`, o con una chiave che non decifra quella salvata, `GET /api/push/chiave` e `POST /api/push/prova` rispondono 409 "Notifiche non disponibili" e non viene generata né sostituita nessuna coppia di chiavi (con S1 = A) | `push-iscrizioni.test.ts` › "senza chiave di cifratura: 409 e nessuna chiave generata" e "con una chiave diversa: 409 e la coppia salvata resta" (servizi avviati con `usaAmbiente({ SECRETS_ENCRYPTION_KEY })`) |
| R3 | La chiave privata VAPID non compare in nessuna risposta né nei log, e nel database è cifrata (con S1 = A) | `push-iscrizioni.test.ts` › "la chiave privata non esce dalle API e nel database non è in chiaro" (lettura diretta della riga di `impostazione` dal container della suite) |
| R4 | `POST /api/push/iscrizioni` registra endpoint e chiavi del dispositivo per l'account che chiama; ripetuta con lo stesso endpoint aggiorna la riga invece di duplicarla | `push-iscrizioni.test.ts` › "registra un dispositivo e non lo duplica" |
| R5 | `POST /api/push/iscrizioni` rifiuta con 400 un endpoint non `https` o fuori dai servizi push ammessi, e chiavi mancanti o malformate | `push-iscrizioni.test.ts` › "rifiuta endpoint verso host non ammessi e chiavi non valide" |
| R6 | `PATCH /api/preferenze` con `invio_ricevute: "push"` risponde 409 se l'account non ha dispositivi iscritti; con almeno uno salva | `preferenze.test.ts` › "push senza dispositivi: 409; con un dispositivo: salvata" |
| R7 | `GET` e `PATCH /api/preferenze` agiscono sulla scheda socio collegata a chi chiama; senza scheda rispondono 409 "Nessuna scheda socio collegata" | `preferenze.test.ts` › "account senza scheda: 409" |
| R8 | `GET /api/preferenze` riporta la preferenza, l'email della scheda e l'elenco dei dispositivi dell'account (id, descrizione, data), senza endpoint né chiavi | `preferenze.test.ts` › "elenca i dispositivi senza endpoint né chiavi" |
| R9 | `DELETE /api/push/iscrizioni/:id` toglie un dispositivo del proprio account; uno di un altro account risponde 404 | `push-iscrizioni.test.ts` › "toglie solo i propri dispositivi" |
| R10 | `DELETE /api/push/iscrizioni` con l'endpoint nel corpo toglie l'iscrizione di questo dispositivo (usata da Esci) | `push-iscrizioni.test.ts` › "toglie il dispositivo dal suo endpoint" |
| R11 | Oltre 10 dispositivi per account, il più vecchio viene tolto | `push-iscrizioni.test.ts` › "all'undicesimo dispositivo il più vecchio sparisce" |
| R12 | `POST /api/push/prova` manda a un dispositivo dell'account (endpoint nel corpo) una notifica di prova con un codice che il service worker riporta alla pagina; risponde con l'esito del servizio push | `push-invio.test.ts` › "la notifica di prova arriva al servizio finto, firmata e decifrabile" |
| R13 | L'invio di una ricevuta di un socio con preferenza push e dispositivi iscritti (`POST /api/documenti/:id/invio`, e `POST /api/documenti` con l'invio) manda a **ogni** dispositivo dell'account collegato una push firmata VAPID con subject `https://<APP_DOMAIN>`, TTL 7 giorni, e contenuto con titolo, testo e `url` `/ricevuta/<id>`; nessuna email parte | `push-invio.test.ts` › "ricevuta a un socio con due dispositivi: due push, nessuna email in Mailpit" |
| R14 | Il destinatario nel corpo della richiesta (`destinatario`, `email`) è ignorato quando il canale è push e il corpo non chiede `canale: "email"` | `push-invio.test.ts` › "con canale push un indirizzo nel corpo non manda email" |
| R15 | Un dispositivo a cui il servizio push risponde 404 o 410 viene tolto; l'invio è riuscito se almeno un dispositivo è stato accettato | `push-invio.test.ts` › "un dispositivo scaduto (410) sparisce, l'invio riesce sull'altro" |
| R16 | Con preferenza push e nessun dispositivo accettato (nessuno iscritto, o tutti rifiutati) l'invio fallisce: nessuna email parte, il tentativo si registra con canale `push` ed esito `errore`, `POST /api/documenti/:id/invio` risponde 502 con il motivo e `POST /api/documenti` risponde 201 con `invio.esito = "errore"` | `push-invio.test.ts` › "nessun dispositivo: errore registrato e nessuna email in Mailpit" e "tutti i dispositivi rifiutano: errore all'emissione, ricevuta emessa" |
| R16-bis | `POST /api/documenti/:id/invio` con `canale: "email"` manda per email anche a un socio con preferenza push, all'indirizzo del corpo o a quello della scheda, **senza** cambiare la preferenza; con la casella non configurata risponde 409 come nella 017. Senza `canale`, un nuovo tentativo riprova la notifica | `push-invio.test.ts` › "dopo una notifica non consegnata l'admin la manda per email e la preferenza resta push" e "senza canale il nuovo tentativo riprova la push" |
| R17 | Ricevute libere, soci senza account e soci con preferenza email si inviano per email come nella 017, senza nessuna push | `push-invio.test.ts` › "libera, socio senza account e preferenza email: solo email" |
| R18 | Ogni tentativo scrive in `documento_invio` anche il canale (`email` o `push`) e, per la push, il numero di dispositivi raggiunti; `GET /api/documenti` riporta il canale in `ultimo_invio`, e le risposte di invio lo riportano in `invio` | `push-invio.test.ts` › "il registro e l'elenco riportano canale e dispositivi" |
| R19 | L'anteprima di una ricevuta di un socio dice se si può inviare (`invio.possibile`: push attiva o casella configurata) e se serve il campo indirizzo (`invio.indirizzo`: l'invio andrà per email), **senza** riportare il canale né la preferenza del socio | `push-invio.test.ts` › "l'anteprima dice se si può inviare e se serve l'indirizzo, senza il canale" |
| R19-bis | `PATCH /api/impostazioni` salva `ricevuta_notifica_testo` (admin, modulo Ricevute attivo) e rifiuta con 400 un testo oltre 200 caratteri; `GET` lo restituisce; la push di una ricevuta ha come titolo `Ricevuta numero <numero>/<anno> disponibile` e come testo quel valore, o nessun testo se è vuoto | `push-invio.test.ts` › "titolo automatico e testo dalle impostazioni" e "testo vuoto: notifica con il solo titolo"; `impostazioni-email.test.ts` › "rifiuta un testo della notifica oltre 200 caratteri" |
| R20 | Un account scollegato dalla scheda non riceve più le push delle ricevute di quel socio | `push-invio.test.ts` › "dopo lo scollegamento le push non vanno più ai vecchi dispositivi" |
| R21 | Il menu mostra **Impostazioni** a chiunque abbia una scheda socio collegata, con il modulo Ricevute attivo; un socio o un istruttore vi vede solo la card *Le tue ricevute*, un admin con scheda la vede sopra le card del club, un admin senza scheda vede la pagina come oggi | Controllo manuale con un socio, un istruttore, un admin con scheda, l'admin iniziale, e con il modulo Ricevute spento (nessuna voce per il socio) |
| R22 | Nella card, *Notifica nell'app* è disattivata fuori dall'app installata o su un dispositivo senza Web Push, con il motivo e il rimedio (Installa l'app, aggiornare iOS) | Controllo manuale: Safari su iPhone non installato, Chrome Android non installato, computer nel browser |
| R23 | Scegliendo *Notifica nell'app*, la card fa i controlli del dispositivo, chiede il permesso solo al tocco su **Attiva le notifiche**, iscrive il dispositivo e manda la notifica di prova; la preferenza si salva solo dopo che il socio conferma di averla vista | Controllo manuale su iPhone (iOS ≥ 16.4) e Android con l'app installata |
| R24 | Con permesso rifiutato, notifica di prova non arrivata entro 30 secondi o non vista, la card mostra le istruzioni della piattaforma (iPhone: Impostazioni › Notifiche › club, reinstallare se manca, Full immersione; Android: notifiche dell'app e di Chrome, batteria, Non disturbare) e **Riprova**, e la preferenza resta Email | Controllo manuale: rifiutare il permesso su entrambi i telefoni; Non disturbare attivo; seguire le istruzioni e riprovare |
| R25 | All'apertura dell'app installata con preferenza push, se il permesso di questo dispositivo è stato revocato compare un avviso con il link alla card; se l'iscrizione è cambiata e il permesso c'è, si rinnova da sola senza chiedere niente | Controllo manuale: spegnere le notifiche dalle impostazioni di sistema e riaprire; togliere l'iscrizione da DevTools e riaprire |
| R26 | La card elenca i dispositivi con le notifiche attive, segna "Questo dispositivo", ne toglie uno a richiesta, e ha **Invia una notifica di prova** | Controllo manuale con due dispositivi |
| R27 | **Esci** toglie l'iscrizione di questo dispositivo prima di chiudere la sessione; rientrando con preferenza push l'iscrizione si rifà da sola | Controllo manuale: uscire, far emettere una ricevuta, nessuna notifica su quel telefono; rientrare, la successiva arriva |
| R28 | La notifica mostra il titolo "Ricevuta numero N/AAAA disponibile", il testo di `ricevuta_notifica_testo` e l'icona del club; il tocco apre l'app su `/ricevuta/:id`, che apre il PDF (passando dall'accesso se la sessione non c'è) | Controllo manuale ad app chiusa e aperta, su iPhone e Android, con e senza "Resta collegato" |
| R29 | Admin: il passo di conferma non nomina il canale; offre **Crea e invia** / **Crea** se la ricevuta si può inviare e solo **Crea** altrimenti; il campo **Invia a** compare solo quando l'invio andrà per email; con un socio con push attiva Crea e invia c'è anche con la casella email non configurata | Controllo manuale: socio con push e casella non configurata, socio con email, ricevuta libera, casella non configurata e socio senza push (solo Crea) |
| R29-bis | Admin: una notifica non consegnata compare nel passo finale, nella colonna di stato e nella finestra Invia della riga con **Riprova** e **Invia per email** (indirizzo della scheda, modificabile; disabilitato con il motivo se la casella non è configurata); nell'invio multiplo le non consegnate restano selezionate e il riepilogo le conta | Controllo manuale: socio con preferenza push e dispositivo tolto; Riprova dopo aver riattivato le notifiche; Invia per email; invio multiplo con una notifica non consegnata |
| R29-ter | In Impostazioni, card **Ricevute** (modulo Ricevute attivo, solo admin): il campo *Testo della notifica* accanto al *Testo dell'email*, con il conteggio dei caratteri e il titolo automatico mostrato come anteprima ("Ricevuta numero 12/2026 disponibile") | Controllo manuale: modificare il testo, salvare, mandare una ricevuta a un socio con la push e ritrovare il testo nella notifica; testo vuoto |
| R30 | Il service worker riscritto mantiene il comportamento della 012: solo asset statici in cache, mai API né `config.json`, avviso "Aggiorna" dopo un deploy, avviso offline, `no-cache` su `sw.js` | Ripetere i controlli manuali di R7, R8, R9 e R13 della spec 012 |
| R31 | Il manuale spiega, per il socio, come scegliere il canale e attivare le notifiche su iPhone e Android, e per l'admin che il canale lo decide il socio | Rilettura delle sezioni nella pagina Manuale, con un socio e con un admin |

## Modello dati

Migrazione `backend/src/db/migrations/008_notifiche_push.sql` (la 007 è della
017), solo aggiunte.

```sql
-- La scelta del socio (spec 019). 'email' per tutti finché non cambiano.
ALTER TABLE socio ADD COLUMN IF NOT EXISTS invio_ricevute VARCHAR(10)
  NOT NULL DEFAULT 'email' CHECK (invio_ricevute IN ('email', 'push'));

-- Un dispositivo iscritto alle notifiche. Legato all'account e non alla
-- scheda: scollegando l'account, i suoi dispositivi non ricevono più.
CREATE TABLE IF NOT EXISTS push_iscrizione (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_viewer    VARCHAR(255) NOT NULL,     -- `sub` dell'account
  endpoint     TEXT NOT NULL UNIQUE,
  chiave_p256dh TEXT NOT NULL,
  chiave_auth  TEXT NOT NULL,
  descrizione  VARCHAR(100),               -- "iPhone", "Android", "Windows"
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ultimo_uso   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_iscrizione_viewer ON push_iscrizione(id_viewer);

-- Canale di ogni tentativo; le righe della 017 sono tutte email.
ALTER TABLE documento_invio ADD COLUMN IF NOT EXISTS canale VARCHAR(10)
  NOT NULL DEFAULT 'email' CHECK (canale IN ('email', 'push'));
ALTER TABLE documento_invio ADD COLUMN IF NOT EXISTS dispositivi INTEGER;

-- Il testo sotto il titolo della notifica, impostato dall'admin (card Ricevute).
INSERT INTO impostazione (chiave, valore) VALUES
  ('ricevuta_notifica_testo', 'Tocca per aprirla nell''app.')
  ON CONFLICT (chiave) DO NOTHING;
```

Per una push, `documento_invio.destinatario` riporta l'email dell'account
raggiunto, così la colonna resta `NOT NULL` e leggibile.

Con S1 = A le chiavi VAPID stanno in `impostazione` (`vapid_pubblica`,
`vapid_privata` cifrata), create dal backend al primo bisogno e **mai** nella
whitelist di `GET`/`PATCH /api/impostazioni`.

La release precedente ignora colonne e tabella nuove.

## API

Tutte autenticate, a 404 con il modulo Ricevute spento.

| Endpoint | Metodo | Chi | Corpo / risposta |
|---|---|---|---|
| `/api/push/chiave` | GET | ogni ruolo | `{ chiave: "<VAPID pubblica, base64url>" }` |
| `/api/push/iscrizioni` | POST | ogni ruolo | `{ endpoint, keys: { p256dh, auth }, descrizione? }` → 201 `{ id }`; 400 per endpoint o chiavi non valide |
| `/api/push/iscrizioni` | DELETE | ogni ruolo | `{ endpoint }` → 204 (anche se non c'era: Esci non deve fallire) |
| `/api/push/iscrizioni/:id` | DELETE | ogni ruolo, solo i propri | 204; 404 se non è dell'account |
| `/api/push/prova` | POST | ogni ruolo | `{ endpoint }` → 200 `{ esito, codice }` o 502 con il messaggio del servizio push |
| `/api/preferenze` | GET | chi ha una scheda | `{ invio_ricevute, email, dispositivi: [{ id, descrizione, created_at }] }`; 409 senza scheda |
| `/api/preferenze` | PATCH | chi ha una scheda | `{ invio_ricevute: "email" \| "push" }`; 409 per push senza dispositivi o senza scheda |

Modificate:

- `POST /api/documenti/:id/invio` e `POST /api/documenti` (con l'invio): il
  canale lo decide il backend; la risposta `invio` ha in più `canale` e
  `dispositivi`, che il frontend usa solo per il titolo della colonna di stato
  e per proporre Riprova / Invia per email. `POST /api/documenti/:id/invio`
  accetta in più `canale?: "email"`, la scelta dell'admin dopo una notifica non
  consegnata (R16-bis).
- `GET /api/documenti`: `ultimo_invio.canale` e `ultimo_invio.dispositivi`.
- `GET` e `PATCH /api/impostazioni` (admin): in più `ricevuta_notifica_testo`,
  nella whitelist di lettura e scrittura; a modulo Ricevute spento non compare
  ed è ignorato, come i campi della 017.
- L'anteprima (`POST /api/documenti/anteprima`) di una ricevuta di un socio
  riporta `invio: { possibile, indirizzo, email }`: se offrire Crea e invia, se
  mostrare il campo Invia a, e con che cosa precompilarlo (R19). Niente canale
  né preferenza del socio.

Da allineare nello stesso passaggio: `backend/docs/openapi.yaml`, `bruno/`
(cartelle `push/` e `preferenze/` nuove, `documenti/`) e la tabella degli
endpoint in `AGENTS.md`.

## Interfaccia

**Impostazioni** (R21–R26): voce di menu per chi ha una scheda; card *Le tue
ricevute* con le due opzioni, il percorso di attivazione, l'elenco dei
dispositivi e la notifica di prova. Le istruzioni per piattaforma sono testi
del frontend, scritti una volta e usati sia nella card sia nel manuale.

**Avviso all'apertura** (R25): nello stesso componente degli avvisi della 012
(`AvvisiApp.tsx`).

**Rotta `/ricevuta/:id`** (R28): per tutti i ruoli, apre il PDF e torna alla
home.

**Ricevute** (admin, R29, R29-bis): passo di conferma senza il canale, con
Crea e invia / Crea o solo Crea; colonna di stato della 017 con le stesse icone
(inviata o fallita), e il canale solo nel titolo al passaggio ("Inviata come
notifica nell'app il …", "Inviata a … il …", "Notifica non consegnata il …");
**Riprova** e **Invia per email** dove una notifica non è stata consegnata.

**Impostazioni, card Ricevute** (admin, R29-ter): *Testo della notifica* sotto
il *Testo dell'email*, con l'anteprima del titolo automatico.

**Manuale** (R31): sezione socio "Ricevere le ricevute sul telefono" e nota
nella sezione delle ricevute per l'admin.

## Configurazione e pipeline

- Con S1 = A: **nessuna Variable né Secret nuovi**; si usa `SECRETS_ENCRYPTION_KEY`
  introdotta dalla 017, già portata nel Secret k8s `clubby-secrets`.
- `backend/k8s/deployment.yaml`: nuova variabile `APP_DOMAIN` (la Variable c'è
  già nell'Environment e la usa l'ingress), per il subject VAPID e l'URL nella
  notifica. Nessun file sotto `.github/` cambia (con S1 = A).
- `frontend/vite.config.ts`: `strategies: 'injectManifest'` e `src/sw.ts`.
- Dipendenze: `web-push` nel backend (con S2 = A); nel frontend `workbox-*`
  diventano dipendenze dirette del service worker.

Documentazione da allineare: `docs/readme/funzionalita.md`,
`docs/readme/voucher-tesseramento-ricevute.md`, `docs/readme/account-e-accessi.md`
(Esci toglie il dispositivo), `docs/readme/variabili-e-secret.md` (`APP_DOMAIN`
nel backend), `docs/readme/architettura.md` (servizi push in uscita),
`docs/developer/sviluppo-locale.md` (provare la push in locale),
`docs/developer/operazioni-cluster.md` (uscita verso i servizi push; cosa
succede alle iscrizioni se si ripristina il database o si perde la chiave),
`AGENTS.md`, `specs/README.md`, il manuale.

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Chi sceglie il canale | Il socio, da Impostazioni; l'admin non lo sceglie | Luca (2026-12-08). Il socio sa dove legge; l'admin non deve ricordarlo per ciascuno |
| Push solo dall'app installata | Opzione disattivata, con il rimedio, fuori dall'app installata | Luca (2026-12-08); su iPhone è anche un limite di iOS |
| Bottoni dell'admin | **Crea e invia** / **Crea** della 017 se la ricevuta si può inviare, solo **Crea** altrimenti; il canale non si mostra | Luca (2026-12-08): all'admin non interessa il canale scelto dal socio. "Crea e invia" vale per entrambi i canali |
| Chiavi VAPID (S1) | Generate dal backend, nel database, la privata cifrata con `SECRETS_ENCRYPTION_KEY` | Luca (2026-12-08). Chiavi e iscrizioni restano insieme, nessun secret nuovo per club |
| Libreria (S2) | `web-push` dietro `service/push/` | Luca (2026-12-08) |
| Notifica non consegnata (S3) | La decide l'admin: Riprova o Invia per email, per quella volta | Luca (2026-12-08). Nessuna email che il socio non ha chiesto senza che l'admin lo decida |
| Testo della notifica (S4) | Titolo automatico "Ricevuta numero 12/2026 disponibile", senza importo | Luca (2026-12-08): la notifica si legge a telefono bloccato |
| Testo sotto il titolo | Impostato dall'admin nella card Ricevute, accanto al testo dell'email | Luca (2026-12-09): i testi delle ricevute stanno nella card Ricevute; *Invio email* resta la configurazione generale della posta |
| App sul computer (S5) | Vale come installata | Luca (2026-12-08) |
| Preferenza salvata | Sulla scheda socio, con default email | La ricevuta è intestata alla scheda; il default lascia tutti come nella 017 |
| Iscrizioni | Sull'account, non sulla scheda | Il dispositivo è di chi è entrato; scollegando l'account i vecchi dispositivi smettono di ricevere |
| Push salvata solo con un dispositivo | `PATCH` a 409 senza dispositivi | Una preferenza push senza dove consegnarla sarebbe una ricevuta che non arriva |
| Preferenza salvata dopo la prova | Solo dopo "Sì, l'ho vista" | È l'unica verifica che copre le impostazioni di sistema che il browser non vede |
| Service worker | `injectManifest` con `src/sw.ts` | Serve codice per `push` e `notificationclick`; in TypeScript, nel bundle e sotto lint, invece di uno script a parte |
| Esci | Toglie il dispositivo | Su un telefono condiviso le ricevute di chi è uscito non devono continuare ad arrivare |
| Endpoint ammessi | Solo i servizi push noti | Un endpoint scelto dal client farebbe chiamare al backend la rete interna (SSRF) |
| Esito della push | Riuscita se almeno un dispositivo è accettato; 404/410 tolgono il dispositivo | È quello che il servizio push sa dire; i dispositivi morti si puliscono da soli |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Push dal sito in una scheda del browser (Android e computer la permetterebbero) | Luca (2026-12-08): solo dall'app installata. Su iPhone non funziona comunque, e un comportamento diverso per piattaforma sarebbe da spiegare |
| L'admin sceglie il canale a ogni invio | Luca (2026-12-08): la modalità si prende dalla scelta del socio |
| Push **e** email insieme per ogni ricevuta | Il socio ha scelto un canale: mandarle entrambe ignora la scelta e raddoppia i messaggi |
| Ripiego automatico sull'email quando la notifica non parte | Proposto nella prima stesura (S3 A); Luca (2026-12-08) vuole che sia l'admin a scegliere se riprovare o mandare per email |
| Mostrare all'admin il canale nel passo di conferma ("riceve le ricevute come notifica nell'app, 2 dispositivi") | Proposto nella prima stesura; Luca (2026-12-08): all'admin non interessa il metodo scelto dal socio |
| Bottone **Crea e notifica** al posto di Crea e invia | Ipotizzato da Luca (2026-12-08); "invia" vale per email e notifica senza dire quale, "notifica" sarebbe sbagliato per i soci con l'email |
| Crea e invia visibile ma disabilitato quando non si può inviare (017 R21) | Luca (2026-12-08): se l'invio non è possibile resta solo Crea |
| Chiavi VAPID negli Environment di GitHub (S1 B) | Due valori per club da generare e copiare, chiavi separate dalle iscrizioni che firmano: una chiave rigenerata spegne tutte le notifiche in silenzio. Luca ha scelto A |
| Firma e cifratura della push scritte da noi su `node:crypto` (S2 B) | Codice crittografico da mantenere per risparmiare una dipendenza. Luca ha scelto `web-push` |
| Importo nel testo della notifica (S4) | Visibile a telefono bloccato; Luca (2026-12-08) lo toglie |
| Nome del club come titolo della notifica | iPhone e Android mostrano già il nome dell'app installata sopra la notifica; il titolo serve a dire quale ricevuta |
| Segnaposto (`{numero}`, `{data}`) nel testo della notifica | Come per l'email (017): il numero sta nel titolo automatico, il testo resta uguale per tutte |
| Icona della notifica impostabile | È l'icona del club generata dalla 012, la stessa dell'app: un'altra la renderebbe meno riconoscibile |
| Una pagina "Il mio profilo" a sé invece di Impostazioni | Luca ha indicato Impostazioni; una pagina con una card sola sarebbe una voce di menu in più per lo stesso contenuto |
| Chiedere il permesso di notifica all'apertura dell'app | iOS lo vieta senza un tocco, Chrome blocca in silenzio i siti che lo fanno |
| Declarative Web Push (iOS 18.4+, macOS) senza service worker | Solo Safari: per Android il service worker serve comunque, e con il service worker funziona anche su iPhone da iOS 16.4 |
| `importScripts` di uno script statico nel service worker generato, invece di `injectManifest` | Uno script fuori dal bundle, senza tipi né lint, con la sua cache da governare in nginx: per due eventi il guadagno è solo non toccare la configurazione della 012 |
| Servizi push di terze parti (OneSignal, Firebase SDK) | Un account per club, uno script di terzi nella pagina e i dati dei soci a un fornitore, per fare ciò che la Web Push standard fa da sola |
| Verifica solo dei controlli automatici (permesso e iscrizione) | Non vedono Non disturbare, le notifiche spente a livello di sistema su Android, la batteria: risulterebbe "tutto a posto" con notifiche che non si vedono |
| PDF nel contenuto della notifica | Limite di circa 4 KB del servizio push |

## Rischi e impatti

| Rischio | Mitigazione |
|---|---|
| Riscrittura del service worker che rompe la 012 (cache, aggiornamento, offline) | Stesse regole riportate in `sw.ts`, controlli della 012 ripetuti (R30) |
| Chiavi VAPID perse o cambiate: tutte le iscrizioni muoiono | Stanno nel database con le iscrizioni (S1); i 410 tolgono i dispositivi, l'admin vede le notifiche non consegnate e può mandarle per email (S3); la card del socio mostra "nessun dispositivo attivo" |
| Socio con push e nessun dispositivo: ogni ricevuta fallisce finché non riattiva | L'admin lo vede a ogni invio e può mandare per email; il socio lo vede nella card e all'apertura dell'app (R25) |
| Perdita o cambio di `SECRETS_ENCRYPTION_KEY` | La chiave privata VAPID non si legge più: le notifiche rispondono 409 (R2-bis) invece di rigenerare in silenzio. Se la chiave è davvero persa, si cancella la coppia salvata, il backend ne crea una nuova e i soci riattivano le notifiche. Da scrivere in `operazioni-cluster.md` insieme alla password SMTP |
| Notifiche che arrivano ma non si vedono (Non disturbare, batteria, impostazioni di sistema) | Prova con conferma dell'utente (R23, R24) e notifica di prova sempre disponibile (R26) |
| Ricevuta "inviata" che il socio non apre | Come per l'email: si sa solo che il servizio l'ha accettata. La ricevuta resta comunque nella sua area (spec 004) |
| Dati personali sulla schermata di blocco | Testo senza importo (S4) |
| Telefono condiviso | Esci toglie il dispositivo (R27) |
| SSRF tramite endpoint inventati | Lista dei servizi ammessi (R5) |
| iPhone con iOS precedente al 16.4 | Opzione disattivata con l'indicazione di aggiornare (R22); la ricevuta va per email |
| Impostazioni aperta ai non admin | La pagina mostra ai non admin solo la loro card; le rotte del club restano riservate all'admin nel backend, che è il controllo vero |
| Implementazione prima che la 017 sia in `main` | Dipendenza dichiarata in testa: la 019 si implementa dopo il merge della 017 |

## Test dell'utente

Da compilare dopo l'implementazione.

## Verifica

Da compilare dopo il test dell'utente.
