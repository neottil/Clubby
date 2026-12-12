# 017 — Invio delle ricevute per email

## Stato

- [x] Draft
- [x] Approvata (Luca, 2026-12-08)
- [x] In test (utente) (2026-12-08)
- [ ] Completata

**Versioni**: `backend 3.3.0`, `frontend 2.17.0`. L'authorizer non si tocca; il
deploy del backend passa un Secret in più, facoltativo (`SECRETS_ENCRYPTION_KEY`).

## Problema

Oggi una ricevuta emessa si consegna fuori da Clubby. Alla conferma il PDF si
scarica da solo nel browser dell'admin, che poi lo inoltra con la propria posta,
lo stampa o lo manda in chat. Clubby non ha un servizio di posta
(`docs/readme/account-e-accessi.md` lo dice a proposito della password
dimenticata).

Chi ne soffre:

- **l'admin**, che per ogni ricevuta fa a mano un secondo lavoro (aprire la
  posta, allegare il file giusto, scrivere l'indirizzo) e non ha traccia in
  Clubby di quali ricevute ha già consegnato;
- **il socio senza account** (scheda "solo gestionale") e **l'intestatario di
  una ricevuta libera**, che non hanno un'area dove ritrovarla: la ricevono
  solo se l'admin si ricorda di mandarla;
- **chi emette da telefono**: il download parte dopo l'attesa della risposta del
  server e non da un tocco, e lascia comunque un file nella cartella Download
  anche quando l'admin non ne ha bisogno.

## Obiettivo

L'admin configura da Impostazioni la casella del club e manda una ricevuta
all'intestatario per email da Clubby: alla creazione, con **Crea e invia**,
oppure dopo, dall'elenco delle ricevute emesse, una alla volta o più insieme.
L'elenco mostra quali sono già state inviate, e dopo l'emissione il PDF si
scarica solo se l'admin lo chiede.

## Fuori perimetro

| Cosa | Perché |
|---|---|
| Ricevuta al socio come notifica push | Domanda posta da Luca il 2026-12-08, da valutare a parte: le notifiche push sono state rimandate dalla spec 012, e richiedono service worker, consenso e un servizio di invio che oggi non ci sono |
| Recupero della password via email | È un flusso dell'authorizer, con token e scadenze propri. Questa spec introduce la posta solo nel backend; usarla anche lì sarà una spec a sé |
| Avvisi per email di altro genere (incontri, saldo, scadenze) | Una cosa alla volta: qui si consegna un documento che esiste già |
| Rimbalzi e conferme di lettura | Con SMTP si sa solo che il server di posta ha accettato il messaggio, non che è arrivato |
| Coda persistente e nuovi tentativi automatici | Con qualche ricevuta al giorno l'invio nella richiesta basta; un invio fallito si rifà dall'elenco |
| Email in HTML con grafica del club | Testo semplice con il PDF allegato: il documento è l'allegato, il messaggio lo accompagna |
| Segnaposto nel testo dell'email (`{intestatario}`, `{importo}`…) | Il testo è uguale per tutte le ricevute; numero e data sono nell'oggetto, il resto nell'allegato. Si aggiungono dopo se servono |
| Il socio che si rimanda la ricevuta da solo | Dalla sua area la scarica già (spec 004) |
| Cambiare l'email di un socio collegato | Resta la regola attuale: è l'email del suo account. L'indirizzo modificato all'invio non si salva |

## Analisi dei punti critici

### 1. La libreria per l'invio

Tre strade realistiche per un backend Node 24 + TypeScript senza framework, che
gira in un container su k3s:

| Opzione | Come funziona | A favore | Contro |
|---|---|---|---|
| **Nodemailer**, trasporto SMTP | Si collega al server SMTP della casella del club e consegna il messaggio con il PDF allegato | È lo standard di fatto in Node, mantenuto da anni, **senza dipendenze** a runtime (tipi con `@types/nodemailer`). Funziona con **qualunque** casella: Gmail o Google Workspace (con password per le app), Aruba, Register, OVH, Microsoft 365, e anche con l'SMTP di un servizio transazionale (Brevo, Amazon SES, Postmark) | La consegna dipende dalla reputazione della casella. Va aperta in uscita una porta SMTP dalla VPS (587 o 465). Un errore del server arriva durante la richiesta |
| **SDK HTTP di un servizio transazionale** (Resend, Postmark, Brevo, Amazon SES) | Una chiamata HTTPS all'API del servizio | Niente porte SMTP. Consegna di solito migliore. Webhook per rimbalzi | Un account e la verifica del dominio **per ogni club**, costi, codice legato a un fornitore, il club non usa la casella che già legge |
| **Client SMTP scritto a mano** su `node:tls`, o una libreria minore | Come la prima | Nessuna dipendenza nuova, o una più piccola | MIME, allegati, STARTTLS e autenticazione da reinventare o da affidare a un progetto molto meno usato |

**Scelta (S1, Luca): Nodemailer con trasporto SMTP**, dietro un modulo nostro
(`backend/src/service/email/`) con una sola funzione `inviaEmail(config,
messaggio)`: è l'unico file che importa la libreria. Un club che avrà problemi di
consegna potrà usare l'SMTP di un servizio transazionale cambiando solo i
parametri in Impostazioni.

Cose da sapere sulla casella, da riportare anche nel manuale:

- **Gmail personale o Workspace**: serve la verifica in due passaggi e una
  "password per le app" (la password normale non è accettata). Ha un limite di
  invio giornaliero, nell'ordine delle centinaia di destinatari al giorno per un
  account personale.
- **Il mittente deve essere la casella con cui ci si autentica**, o un suo alias
  autorizzato: un mittente su un altro dominio fallisce i controlli SPF e DMARC
  del destinatario e finisce nello spam.
- **Porte in uscita dalla VPS**: alcuni provider bloccano la 25 e a volte la
  465. La 587 con STARTTLS di solito passa. **Da verificare sulla VPS** con una
  prova di connessione prima dell'implementazione.

### 2. La configurazione della casella, da Impostazioni

**Scelta (S2, Luca): la casella si configura dall'interfaccia**, in una card
**Invio email** della pagina Impostazioni, con il bottone per l'email
di prova (S9). Negli Environment di GitHub c'è un solo valore nuovo, la chiave
con cui il backend cifra la password (S10, sotto): non dice niente della
casella e non cambia quando cambia la casella.

I campi, salvati nella tabella `impostazione` come gli altri testi delle
ricevute:

| Campo | Chiave | Esempio | Note |
|---|---|---|---|
| Server SMTP | `smtp_host` | `smtp.gmail.com` | Vuoto = invio non configurato |
| Porta | `smtp_porta` | `587` | Default `587` |
| Sicurezza | `smtp_sicurezza` | `starttls` | `starttls` (porta 587, default) o `ssl` (porta 465). STARTTLS è obbligatorio: nessuna connessione in chiaro |
| Utente | `smtp_utente` | `segreteria@asdroma.it` | Di solito l'indirizzo stesso |
| Password | `smtp_password` | *(password per le app)* | **Solo scrittura**: mai restituita dalle API (vedi sotto) |
| Nome del mittente | `email_mittente_nome` | `ASD Roma` | Il nome mostrato nel campo Da. Default: il nome del club |
| Indirizzo del mittente | `email_mittente_indirizzo` | `segreteria@asdroma.it` | Default: l'utente. Le risposte arrivano qui |
| Testo dell'email | `ricevuta_email_testo` | vedi punto 7 | Il corpo di ogni email di ricevuta. Si scrive nella card **Ricevute**, non in *Invio email* |

**La password**. È l'unico dato sensibile, e sta nel database:

- `GET /api/impostazioni` non la restituisce mai: riporta solo
  `smtp_password_impostata: true|false`. Nel form il campo è vuoto, e
  l'etichetta diventa "Password (salvata)"; lasciarlo vuoto non la cambia.
- `PATCH /api/impostazioni` la scrive solo se il campo è presente: omesso =
  invariata, `null` = cancellata.
- Non compare in log, messaggi d'errore, registro degli invii.
- **È cifrata nel database (S10, Luca)**, con AES-256-GCM (`node:crypto`, nessuna
  dipendenza). La chiave è il Secret di Environment `SECRETS_ENCRYPTION_KEY`
  (32 byte in base64, generati con `openssl rand -base64 32`), che il deploy
  del backend scrive nel Secret k8s `clubby-secrets` come `DB_PASSWORD`. Nel
  database resta `v1:<iv>:<tag>:<testo cifrato>`, ciascuno in base64: un
  backup da solo non basta a leggerla.
- **Senza la chiave** (Secret non impostato o non valido) la casella non si
  configura: la card in Impostazioni lo dice e indica chi deve farlo, il
  salvataggio di una password risponde 409, e l'invio non parte. Il deploy
  **non** si ferma: un club che non usa l'invio non deve configurare niente.
- **Chiave cambiata o persa**: la password salvata non si decifra più, l'invio
  e l'email di prova rispondono 409 "La password salvata non si legge con la
  chiave attuale: reinseriscila", e basta reinserirla. Per questo la chiave non
  si rigenera a ogni deploy.

### 3. A chi va la ricevuta

- **Ricevuta di un socio (S4, Luca)**: l'indirizzo proposto è l'email della
  scheda socio (`socio.email`), letta al momento dell'invio, ed è
  **modificabile** per quell'invio senza salvarlo sulla scheda (ad esempio per
  mandarla al genitore). Per un socio "solo gestionale" quell'indirizzo l'ha
  digitato un admin e nessuno l'ha verificato: per questo è sempre mostrato
  prima di inviare.
- **Ricevuta libera (S6, Luca)**: si invia come le altre. Non avendo una scheda,
  se l'admin sceglie di inviarla Clubby **chiede l'indirizzo**.
- **Socio senza email**: come la libera, l'indirizzo si chiede.
- **Reinvio**: si propone l'email della scheda socio; per una libera, l'ultimo
  indirizzo usato per quella ricevuta.
- Un solo destinatario per invio, niente copia conoscenza.

L'indirizzo usato resta nel registro degli invii (Modello dati), insieme
all'esito: è ciò che risponde a "a chi l'ho mandata?".

### 4. Crea e invia, oppure Crea

**Scelta (S3, Luca)**: nel passo di conferma, dopo l'anteprima, il bottone
**Conferma ed emetti** diventa un bottone con menu a due voci:

- **Crea e invia** (predefinita): sopra il bottone compare il campo **Invia a**,
  precompilato con l'email del socio e modificabile; vuoto per una ricevuta
  libera o per un socio senza email, e in quel caso obbligatorio;
- **Crea**: emette senza inviare, il campo sparisce.

Il bottone mostra la voce scelta; la freccia accanto apre il menu con l'altra.
Non serve un'impostazione "proponi l'invio": la scelta si fa ogni volta, con
l'invio come default.

Se il modulo Ricevute è attivo ma la casella **non è ancora configurata** (S7),
**Crea e invia** resta visibile ma disabilitata, con il motivo ("Configura
l'invio in Impostazioni › Invio email"), e il bottone parte su
**Crea**. Così l'admin sa che la funzione esiste e dove attivarla.

L'invio parte **dopo** che l'emissione è confermata nel database, mai dentro la
sua transazione: se il server di posta non risponde la ricevuta resta emessa,
con il suo numero, e l'esito dice che l'invio non è riuscito e che si può
rifare dall'elenco.

### 5. Il segno "inviata" nell'elenco e il reinvio

Nella scheda **Ricevute emesse** una colonna **Email** con un'icona
(lucide-react, come da spec 016):

| Stato | Icona | Titolo al passaggio |
|---|---|---|
| Mai inviata | nessuna | — |
| Ultimo invio riuscito | busta con spunta | "Inviata a mario.rossi@example.com il 12/11/2026 alle 18:04" |
| Ultimo tentativo fallito | busta con avviso, nel colore di errore | "Invio non riuscito il 12/11/2026: <messaggio del server>" |

Conta l'**ultimo tentativo**: una ricevuta inviata e poi reinviata senza
successo mostra l'avviso, perché è l'informazione su cui l'admin deve agire.

Accanto, un bottone a icona **Invia** (aereo di carta) apre una piccola finestra
con l'indirizzo proposto e modificabile e il bottone **Invia**. Per una ricevuta
già inviata la finestra lo dice ("già inviata a … il …"), così un secondo invio
è una scelta e non un doppio clic. Con la casella non configurata il bottone è
disabilitato con lo stesso motivo del punto 4.

### 6. L'invio multiplo

**Scelta (S5, Luca): sì, contenuto**, sulla strada della spec 010: **N chiamate
dal frontend** all'endpoint di invio singolo, una dopo l'altra, con
l'avanzamento a schermo ("3 di 12") e l'esito per riga. Nessun endpoint in più.

- Caselle di selezione nella scheda Ricevute emesse, sulle righe caricate.
- **Invia selezionate (N)** apre una conferma che elenca: quante partono, quali
  **non hanno un indirizzo** e verranno saltate (libere mai inviate, soci senza
  email), quali sono **già state inviate** (escluse, a meno di spuntare "includi
  anche le già inviate").
- Nell'invio multiplo l'indirizzo non si modifica: si usa quello della scheda
  socio, o per una libera l'ultimo usato.
- In sequenza, non in parallelo; al più **50 ricevute** per volta, per stare
  lontani dai limiti giornalieri delle caselle personali.
- A fine giro: quante sono partite e quante no; le non riuscite restano
  selezionate per riprovare.

### 7. Oggetto e testo dell'email

**Scelta (S8, Luca)**:

- **Oggetto** automatico: `Ricevuta numero <numero> del <gg/mm/aaaa>`, con il
  numero della ricevuta e la sua data di emissione, ad esempio *Ricevuta numero
  12 del 08/12/2026*.
- **Corpo**: il testo di `ricevuta_email_testo`, impostato dall'admin nella card
  Ricevute di Impostazioni, sotto intestazione e piè di pagina. La migrazione lo inizializza con un testo neutro, così
  la prima email non parte vuota:

  > Buongiorno,
  > in allegato la ricevuta.
  >
  > Cordiali saluti

- **Allegato**: il PDF conservato, con il nome di file delle tabelle.

### 8. Il download dopo l'emissione

Oggi `conferma()` in `RicevutePage.tsx` chiama `scaricaBlob` appena il server
risponde, sia per la ricevuta di un socio sia per la libera. Con questa spec la
finestra non si chiude alla conferma ma passa a un ultimo passo:

> **Ricevuta n. 12/2026 emessa** per 50,00 €.
> Inviata a mario.rossi@example.com. *(oppure: "Invio per email non riuscito:
> … Puoi riprovare da Ricevute emesse.")*
> Vuoi scaricare il PDF?
> **[Scarica il PDF]** **[Chiudi]**

Il PDF è già nella risposta dell'emissione (`pdf_base64`): Scarica non fa una
seconda richiesta. Il download parte da un tocco dell'utente, e questo lo rende
più affidabile sui telefoni. Chiudere senza scaricare non perde niente: la
ricevuta si riapre dal suo codice nell'elenco. Vale anche con **Crea**.

### 9. Invio nella richiesta, non in una coda

L'invio avviene **nella richiesta HTTP**, dopo il commit, con un timeout (10 s
per la connessione, 30 s in tutto): l'admin vede subito l'esito. Una coda con un
processo che invia e riprova sarebbe un secondo componente da far girare e
sorvegliare, sproporzionato per qualche ricevuta al giorno. Il registro degli
invii permette di introdurla dopo senza cambiare lo schema.

### 10. Ambiente locale e test

- **In locale** il `docker-compose.yml` riceve un servizio **Mailpit**
  (`axllent/mailpit`): un server SMTP finto che trattiene tutte le email e le
  mostra su `http://localhost:8025`. In Impostazioni si configura
  `localhost`, porta `1025`, e nessuna email di prova esce davvero.
- **Nella suite**, `avvia.ts` avvia anche un container Mailpit con
  Testcontainers. I test configurano la casella **dalle API**
  (`PATCH /api/impostazioni`), come farebbe l'admin, e verificano gli invii
  interrogando l'API HTTP di Mailpit (destinatario, oggetto, allegato con i byte
  della ricevuta conservata): la suite resta black-box. Un database appena
  azzerato non ha casella configurata, come un club che non l'ha ancora fatto.
- Il seed punta la casella su Mailpit (vedi [Implementazione](#implementazione)).

## Scelte

Le scelte S1–S10 le ha decise Luca il 2026-12-08 approvando la spec: sono nella
tabella [Decisioni](#decisioni), con il motivo.

## Requisiti

Tutti per il ruolo **admin**, nelle pagine Ricevute e Impostazioni, con il modulo
Ricevute attivo. Socio e istruttore non vedono niente di nuovo.

| # | Requisito | Test |
|---|---|---|
| R1 | Con il modulo Ricevute spento `POST /api/documenti/:id/invio` e `POST /api/impostazioni/email-prova` rispondono 404 come le altre rotte del modulo, `GET /api/impostazioni` non riporta i campi della casella e `PATCH` li ignora | `moduli-spenti.test.ts` › "a modulo Ricevute spento le rotte dei documenti rispondono 404" (con le due rotte nuove in `moduli.ts`) e "a modulo Ricevute spento le impostazioni non hanno la casella di posta" |
| R2 | Con il modulo attivo e la casella non configurata (`smtp_host` vuoto), `POST /api/documenti/:id/invio` e `POST /api/impostazioni/email-prova` rispondono 409 "Invio email non configurato", senza registrare niente | `documenti-invio-non-configurato.test.ts` › "senza casella l'invio risponde 409 e non registra" |
| R3 | Con la casella non configurata, un'emissione con `invia_email: true` emette comunque la ricevuta (201) con `invio.esito = "errore"` e il messaggio "Invio email non configurato", e registra il tentativo | `documenti-invio-non-configurato.test.ts` › "Crea e invia senza casella: ricevuta emessa, invio in errore" |
| R4 | `PATCH /api/impostazioni` salva i campi della casella e `ricevuta_email_testo`; `GET` li restituisce tutti **tranne la password**, al posto della quale riporta `smtp_password_impostata`; una password omessa resta invariata, `null` la cancella | `impostazioni-email.test.ts` › "salva la casella e non restituisce la password" e "password omessa invariata, null la cancella" |
| R5 | `PATCH` rifiuta con 400 una porta fuori da 1–65535, una sicurezza diversa da `starttls`/`ssl` (`nessuna` è ammessa solo con `EMAIL_CONSENTI_SENZA_TLS=true`, vedi sotto), un indirizzo del mittente non valido, un testo oltre 2000 caratteri | `impostazioni-email.test.ts` › "rifiuta porta, sicurezza, indirizzi e testo non validi, senza scrivere niente" |
| R6 | `POST /api/documenti/:id/invio` manda all'indirizzo indicato un'email con oggetto `Ricevuta numero <numero> del <gg/mm/aaaa>` (data di emissione), corpo uguale a `ricevuta_email_testo`, mittente dalla casella e nessun Reply-To (le risposte vanno al mittente), e in allegato il PDF **conservato** con il suo nome di file | `documenti-invio.test.ts` › "invia la ricevuta con oggetto, testo e allegato" (byte dell'allegato in Mailpit confrontati con `GET /api/documenti/:id`) |
| R7 | Senza `destinatario` nel corpo, l'invio di una ricevuta di un socio usa l'email attuale della scheda socio; di una libera, l'ultimo indirizzo usato per quella ricevuta | `documenti-invio.test.ts` › "senza destinatario usa l'email del socio" e "senza destinatario una libera usa l'ultimo indirizzo" |
| R8 | Un `destinatario` diverso dall'email del socio si usa per quell'invio e **non** cambia la scheda socio | `documenti-invio.test.ts` › "un indirizzo modificato non cambia la scheda socio" |
| R9 | Senza indirizzo utilizzabile (socio senza email o libera mai inviata, e corpo senza `destinatario`) l'invio risponde 400 con un messaggio che chiede l'indirizzo, e non registra niente | `documenti-invio.test.ts` › "socio senza email: 400 e nessun invio registrato" |
| R10 | Un `destinatario` che non è un singolo indirizzo email valido (vuoto, con virgole o a capo, senza @) risponde 400 | `documenti-invio.test.ts` › "rifiuta un destinatario non valido" |
| R11 | Ogni tentativo, riuscito o no, scrive una riga in `documento_invio` con destinatario, esito, messaggio d'errore (al più 500 caratteri) e chi l'ha fatto; un tentativo fallito risponde 502 con il messaggio del server di posta | `documenti-invio.test.ts` › "server di posta irraggiungibile: 502 e tentativo registrato con l'errore" (casella su una porta chiusa) |
| R12 | `GET /api/documenti` riporta per ogni ricevuta l'ultimo tentativo di invio (`ultimo_invio`: data, destinatario, esito, errore) o `null` se mai inviata | `documenti-invio.test.ts` › "l'elenco riporta l'ultimo tentativo, anche quando è fallito dopo un invio riuscito" |
| R13 | `POST /api/documenti` con `invia_email: true` emette la ricevuta e poi la invia a `email` del corpo, o se assente all'email del socio; la risposta (201) riporta `invio` con esito e destinatario. Per una libera, o un socio senza email, senza `email` nel corpo risponde 400 **prima** di emettere | `documenti-invio.test.ts` › "Crea e invia: ricevuta emessa e inviata al socio", "Crea e invia a un indirizzo modificato", "ricevuta libera: inviata all'indirizzo chiesto" e "libera con invia_email senza email: 400 e nessuna ricevuta emessa" |
| R14 | Un invio fallito alla creazione **non** annulla l'emissione: la ricevuta resta emessa con il suo numero, la risposta è 201 con `invio.esito = "errore"`, e il tentativo è registrato | `documenti-invio.test.ts` › "server di posta irraggiungibile all'emissione: ricevuta emessa, invio in errore" |
| R15 | Si può inviare una ricevuta di un anno chiuso (spec 015): l'invio non è una scrittura datata in quell'anno | `documenti-invio.test.ts` › "invia una ricevuta di un anno chiuso" |
| R16 | Socio e istruttore ricevono 403 su `POST /api/documenti/:id/invio` e `POST /api/impostazioni/email-prova`, e non vedono i campi della casella | `documenti-invio.test.ts` › "socio e istruttore non possono inviare"; `impostazioni-email.test.ts` › "socio e istruttore non leggono né scrivono la casella" |
| R17 | `POST /api/impostazioni/email-prova` manda con la casella salvata un messaggio all'indirizzo indicato e risponde 200, o 502 con il messaggio del server | `impostazioni-email.test.ts` › "l'email di prova arriva all'indirizzo indicato", "email di prova: destinatario non valido 400, casella non configurata 409" e "con il server irraggiungibile risponde 502 con il messaggio" |
| R18 | La password non compare mai in risposte, log, messaggi d'errore o registro degli invii | `impostazioni-email.test.ts` › "la password non torna in nessuna risposta"; `documenti-invio.test.ts` › "autenticazione rifiutata: l'errore registrato non contiene la password" |
| R19 | In Impostazioni, con il modulo Ricevute attivo, la card *Invio email* ha i campi della casella, tutti della stessa altezza, la password in sola scrittura (etichetta "Password (salvata)" quando c'è, campo vuoto = invariata) e **Invia un'email di prova** con l'esito a schermo; la prova è disponibile solo senza modifiche da salvare. Il **testo dell'email** sta nella card *Ricevute*, sotto intestazione e piè di pagina, e si salva con loro. Con il modulo spento non ci sono né la card né il campo | Controllo manuale in locale con Mailpit: configurazione, prova riuscita, prova con password sbagliata, testo dell'email salvato dalla card Ricevute e assente da Invio email, modulo spento |
| R20 | Dopo l'anteprima il bottone di conferma ha il menu **Crea e invia** (predefinita) / **Crea**; con Crea e invia compare **Invia a**, precompilato con l'email del socio e modificabile, vuoto e obbligatorio per una libera o un socio senza email | Controllo manuale: socio con email, con indirizzo modificato, socio senza email, ricevuta libera, scelta Crea |
| R21 | Con la casella non configurata Crea e invia è visibile ma disabilitata con il motivo, e il bottone parte su Crea | Controllo manuale con `smtp_host` vuoto |
| R22 | Dopo la conferma il PDF **non** si scarica da solo: la finestra mostra numero, importo, esito dell'invio e chiede se scaricare il PDF, con Scarica il PDF e Chiudi; Scarica non fa una nuova richiesta | Controllo manuale su desktop e su iPhone, con Crea e con Crea e invia: nessun download automatico, download al tocco, nome del file come dalle tabelle |
| R23 | In Ricevute emesse la colonna Email mostra l'icona dell'ultimo tentativo (inviata o fallita) con data, destinatario o errore nel titolo; niente per le mai inviate | Controllo manuale: una ricevuta inviata, una con invio fallito (password sbagliata), una mai inviata, titolo al passaggio del mouse e su telefono |
| R24 | Il bottone Invia di una riga apre una finestra con l'indirizzo proposto e modificabile; per una ricevuta già inviata dice a chi e quando; l'esito si aggiorna sulla riga senza ricaricare la pagina | Controllo manuale con Mailpit: invio all'indirizzo proposto, a uno modificato, reinvio di una già inviata |
| R25 | Invio multiplo: con N righe selezionate, **Invia selezionate (N)** apre una conferma con quante partono, quali senza indirizzo saranno saltate e quali sono già inviate (escluse se non si spunta "includi anche le già inviate"); al più 50 per volta | Controllo manuale: selezione mista (con email, senza email, già inviata), conteggi nella conferma, tetto a 50 |
| R26 | L'invio multiplo procede una ricevuta alla volta, mostra l'avanzamento e l'esito per riga; a fine giro dice quante sono partite e quante no, e le non riuscite restano selezionate per riprovare | Controllo manuale con Mailpit fermato a metà giro: esito parziale e nuovo tentativo sulle sole rimaste |
| R27 | La password è salvata cifrata: il valore di `smtp_password` nella tabella `impostazione` ha la forma `v1:…` e non contiene la password in chiaro; l'invio la decifra e si autentica | `impostazioni-email.test.ts` › "la password è cifrata nel database" (lettura diretta della riga) e `documenti-invio.test.ts` › "invia la ricevuta con oggetto, testo e allegato" (Mailpit con autenticazione) |
| R28 | Senza `SECRETS_ENCRYPTION_KEY` valida, `GET /api/impostazioni` riporta `email_cifratura_disponibile: false`, `PATCH` con `smtp_password` risponde 409 e non salva niente, e l'invio risponde 409 | `email-senza-chiave.test.ts` › "senza chiave la password non si salva e l'invio risponde 409" |
| R29 | Una password salvata con un'altra chiave non si decifra: invio ed email di prova rispondono 409 chiedendo di reinserirla, e il tentativo di invio non manda niente | `impostazioni-email.test.ts` › "password cifrata con un'altra chiave: 409, va reinserita" (riga scritta direttamente nel database) |
| R30 | Il deploy del backend scrive `SECRETS_ENCRYPTION_KEY` nel Secret `clubby-secrets` e non si ferma se manca | Controllo manuale su `development`: run con il Secret (la card permette di salvare la password) e senza (la card dice che manca la chiave, il deploy passa) |

## Modello dati

Migrazione `backend/src/db/migrations/007_invio_ricevute.sql`, solo aggiunte.

```sql
-- Un tentativo di invio di una ricevuta per email, riuscito o no.
CREATE TABLE IF NOT EXISTS documento_invio (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id  UUID NOT NULL REFERENCES documento(id),
  -- L'indirizzo usato davvero: la scheda socio può cambiare dopo.
  destinatario  TEXT NOT NULL,
  esito         VARCHAR(10) NOT NULL CHECK (esito IN ('inviato', 'errore')),
  errore        TEXT,
  -- `sub` dell'admin, come documento.emesso_da.
  inviato_da    VARCHAR(255),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- L'elenco legge l'ultimo tentativo di ogni ricevuta.
CREATE INDEX IF NOT EXISTS idx_documento_invio_documento
  ON documento_invio(documento_id, created_at DESC);

-- La casella del club e il testo dell'email (spec 017). Vuote: invio non
-- configurato finché l'admin non le compila.
INSERT INTO impostazione (chiave, valore) VALUES
  ('smtp_host', ''), ('smtp_porta', '587'), ('smtp_sicurezza', 'starttls'),
  -- smtp_password è cifrata dal backend (v1:iv:tag:testo, base64), mai in chiaro.
  ('smtp_utente', ''), ('smtp_password', ''),
  ('email_mittente_nome', ''), ('email_mittente_indirizzo', ''),
  ('ricevuta_email_testo', E'Buongiorno,\nin allegato la ricevuta.\n\nCordiali saluti')
  ON CONFLICT (chiave) DO NOTHING;
```

Nessuna colonna nuova su `documento`: l'indirizzo di una ricevuta libera vive
nel registro degli invii, che è anche dove il reinvio lo ritrova. La release
precedente ignora tabella e chiavi nuove.

**Attenzione in implementazione**: oggi `leggiImpostazioni()` potrebbe
restituire tutte le chiavi della tabella. Va resa una whitelist in lettura
oltre che in scrittura, o la password uscirebbe da `GET /api/impostazioni` (R4,
R18).

## API

Tutte riservate all'admin, a 404 con il modulo Ricevute spento (R1).

**`POST /api/documenti/:id/invio`** (nuova)

- Corpo: `{ "destinatario"?: string }`
- 200: `{ "esito": "inviato", "destinatario": "…", "inviato_il": "…" }`
- 400: indirizzo non valido o assente; 404: ricevuta inesistente; 409: casella
  non configurata; 502: il server di posta ha rifiutato o non ha risposto, con
  il messaggio

**`POST /api/documenti`** (modificata)

- Corpo: in più `invia_email?: boolean` e `email?: string` (per una ricevuta di
  un socio sostituisce l'email della scheda; per una libera è obbligatoria se
  `invia_email`)
- 201: in più `invio: null | { esito, destinatario, errore? }`

**`GET /api/documenti`** (modificata)

- Ogni riga in più: `ultimo_invio: null | { inviato_il, destinatario, esito, errore }`

**`GET /api/impostazioni`** e **`PATCH /api/impostazioni`** (modificate)

- In lettura, in più: `smtp_host`, `smtp_porta`, `smtp_sicurezza`,
  `smtp_utente`, `smtp_password_impostata`, `email_mittente_nome`,
  `email_mittente_indirizzo`, `ricevuta_email_testo`, e
  `email_configurata` (vero se `smtp_host` non è vuoto, la password è
  impostata e la chiave c'è), che il frontend usa per abilitare Crea e invia,
  ed `email_cifratura_disponibile`. Mai `smtp_password`.
- In scrittura, aggiunti alla whitelist gli stessi campi più `smtp_password`.

**`POST /api/impostazioni/email-prova`** (nuova)

- Corpo: `{ "destinatario": string }`; 200, 409 o 502 come l'invio

Da allineare nello stesso passaggio: `backend/docs/openapi.yaml` e le richieste
in `bruno/clubby/documenti/` e `bruno/clubby/impostazioni/`.

## Interfaccia

**Ricevute › Crea ricevuta**, finestra di emissione per un socio e ricevuta
libera:

- passo di conferma: bottone con menu Crea e invia / Crea, campo Invia a (R20,
  R21);
- dopo la conferma: passo finale con esito e domanda di download (R22).

**Ricevute › Ricevute emesse**:

- colonna di selezione a sinistra e bottone **Invia selezionate (N)** sopra la
  tabella (R25, R26);
- colonna **Email** con l'icona di stato e il bottone a icona Invia (R23, R24),
  con `aria-label` e `title` per esteso come da spec 016;
- su schermo stretto la colonna Email resta stretta (due icone) e la tabella
  scorre come le altre in `TableScroll`.

**Impostazioni**: card *Invio email*, solo con il modulo Ricevute
attivo (R19), con una nota su Gmail e la password per le app; il testo
dell'email nella card *Ricevute*.

**Manuale** (`frontend/src/manuale/sezioni.tsx`): la sezione delle ricevute
spiega il download a richiesta e rimanda a due sezioni nuove, solo per l'admin
con il modulo Ricevute: **Email e notifiche per le ricevute**
(`admin-email-ricevute`: Crea e invia, stato, reinvio, invio multiplo, testo
dell'email) e **Invio email** (`admin-invio-email`: la card della casella, con
l'esempio passo passo di Gmail e il link alla pagina delle password per le
app). Icone accanto ai nomi dei bottoni. Le notifiche push si aggiungeranno
alla prima con la spec 019.

## Decisioni

Le scelte S1–S10 di Luca (2026-12-08) e quelle prese scrivendo la spec.

| Tema | Scelta | Motivo |
|---|---|---|
| S1 Libreria | Nodemailer con trasporto SMTP, dietro `service/email/` | Lo standard in Node, senza dipendenze proprie, e funziona con la casella che il club ha già (Analisi, punto 1) |
| S2 Chi configura la casella | L'admin, dalla card *Invio email* in Impostazioni | Luca: la casella è del club, la configura chi lo amministra e non chi fa il deploy |
| S3 Invio alla creazione | Bottone con menu **Crea e invia** (predefinita) / **Crea** dopo l'anteprima | Luca: la scelta si fa ricevuta per ricevuta, con l'invio come default |
| S4 Indirizzo | Proposto dalla scheda socio, modificabile, non salvato | Luca. Per un socio collegato l'email è quella dell'account e non si cambia da qui |
| S5 Invio multiplo | Sì, N chiamate dal frontend, al più 50, in sequenza | Consegna lo storico e rifà gli invii falliti senza un endpoint in più (spec 010) |
| S6 Ricevute libere | Si inviano come le altre, chiedendo l'indirizzo | Luca: non hanno una scheda da cui prenderlo |
| S7 Visibilità | Modulo Ricevute attivo: card e Crea e invia visibili (Crea e invia disabilitata finché la casella non è pronta). Modulo spento: niente | Luca: la configurazione spetta all'admin, che deve vedere che la funzione esiste |
| S8 Testo | Oggetto automatico "Ricevuta numero <n> del gg/mm/aaaa", corpo da Impostazioni | Luca |
| S9 Email di prova | Da Impostazioni, con la casella salvata | Si scopre una configurazione sbagliata prima della prima ricevuta |
| S10 Password | Cifrata nel database con AES-256-GCM, chiave nel Secret `SECRETS_ENCRYPTION_KEY` | Luca: un backup o un accesso al database da soli non devono bastare a leggerla. La chiave è un valore fisso per club, che non cambia con la casella. Nome in inglese come le altre variabili del backend, e generico perché cifrerà anche i segreti della spec 019 (Luca, 8/12: rinominata da `CHIAVE_CIFRATURA`) |
| Momento dell'invio alla creazione | Dopo il commit dell'emissione, mai dentro la transazione | Dentro, un server di posta lento terrebbe il lock della numerazione, e un rollback dopo l'invio lascerebbe in giro un'email con un numero che non esiste |
| Indirizzo mancante con Crea e invia | 400 **prima** di emettere | Una ricevuta non si annulla: meglio fermarsi e chiedere l'indirizzo che emettere e poi non sapere a chi mandarla |
| Allegato | Il PDF conservato in `documento.contenuto`, non rigenerato | Il documento inviato deve essere identico a quello scaricabile e archiviato |
| Stato mostrato nell'elenco | L'ultimo tentativo, non "almeno una volta inviata" | Un invio fallito dopo uno riuscito è ciò su cui l'admin deve agire |
| Anni chiusi | L'invio è ammesso | Non è una scrittura datata nell'anno della ricevuta: è una consegna, datata oggi |
| Chiave di cifratura mancante | Il deploy non si ferma, la card lo dice | Un club che non usa l'invio non deve configurare niente per continuare a fare deploy |
| Casella non configurata | 409 sulle rotte di invio, non 404 | Il 404 resta il segnale "modulo spento" (AGENTS.md); qui il modulo c'è e manca un passo dell'admin, che il messaggio dice |
| Nome della card | *Invio email*, non "Email delle ricevute" | Luca, 8/12, durante il test |
| Testo dell'email | Nella card *Ricevute*; *Invio email* è solo la configurazione generale della casella | Luca, 9/12, durante il test: la casella potrà servire anche ad altre email, il testo è delle ricevute |
| Rispondi a | Tolto: le risposte vanno all'indirizzo del mittente | Luca, 8/12, durante il test: un campo in meno da capire |
| Dipendenza isolata | Solo `service/email/` importa Nodemailer | Cambiare trasporto o fornitore tocca un file |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Casella configurata negli Environment di GitHub (Variables `SMTP_*`, Secret `SMTP_PASSWORD`, scritti nel Secret k8s dal deploy) | Proposta nella prima stesura; Luca (2026-12-08) vuole che la configuri l'admin dall'interfaccia, con un'email di prova, senza passare dalla pipeline |
| Impostazione "Proponi l'invio a ogni emissione" più una casella nel passo di conferma | Proposta nella prima stesura; Luca (2026-12-08) preferisce un bottone con menu Crea e invia / Crea, con l'invio come default: la scelta si fa ogni volta e non serve un'impostazione |
| Rotte di invio a 404 e funzione nascosta senza casella configurata | Luca (2026-12-08): con il modulo Ricevute attivo la configurazione spetta all'admin, quindi card e Crea e invia devono vedersi, per far sapere che la funzione c'è |
| Password della casella in chiaro nel database, solo in scrittura dalle API | Proposta come S10-A; Luca (2026-12-08) la vuole cifrata, con la chiave in un Secret dell'Environment |
| Campo *Rispondi a* (`email_rispondi_a`) separato dal mittente | Implementato e tolto durante il test; Luca (2026-12-08): si usa l'indirizzo del mittente |
| Testo di aiuto dentro il campo password ("Impostata: lascia vuoto per non cambiarla") e dentro l'indirizzo del mittente ("Se vuoto, l'utente") | Implementati e tolti durante il test; Luca (2026-12-08): niente aiuto nella password, e nel mittente un esempio di indirizzo come in Utente |
| Testo dell'email nella card *Invio email*, insieme alla casella | Implementato e spostato durante il test; Luca (2026-12-09): la card della casella deve restare generale |
| Testo dell'email fisso nel codice | Luca (2026-12-08): il corpo lo imposta l'admin |
| SDK HTTP di un servizio transazionale come strada predefinita | Un account e la verifica del dominio per ogni club, costi e un fornitore nel codice. Resta raggiungibile via SMTP senza cambiare codice |
| Client SMTP scritto a mano su `node:tls` | MIME, allegati, STARTTLS e autenticazione sono codice di protocollo da mantenere per risparmiare una dipendenza matura e senza dipendenze proprie |
| OAuth2 di Google al posto della password per le app | Refresh token, consenso e un progetto Google Cloud per club, per una casella che con la password per le app funziona allo stesso modo |
| Coda persistente con un processo che invia e riprova | Un secondo componente da far girare e sorvegliare per qualche ricevuta al giorno. Il registro `documento_invio` permette di introdurla dopo senza cambiare lo schema |
| Invio dentro la transazione di emissione | Vedi Decisioni: lock della numerazione tenuto durante l'SMTP e rischio di email con un numero annullato |
| Invio multiplo con un endpoint unico che riceve N id | Precedente della spec 010: N chiamate dal frontend danno avanzamento, esito per riga e nuovo tentativo sulle sole fallite senza API in più |
| Download automatico mantenuto, con in più un bottone | Luca chiede di non scaricare senza chiedere; tenere il download automatico lascerebbe il file indesiderato e il problema su telefono |
| Salvare sulla scheda socio l'indirizzo modificato all'invio | Luca (S4): modificabile senza salvataggio. E per un socio collegato l'email è quella dell'account, che non si cambia da qui |

## Rischi e impatti

| Rischio | Mitigazione |
|---|---|
| Password della casella nel database e nei suoi backup | Cifrata con una chiave che sta fuori dal database (R27); mai restituita dalle API né scritta nei log (R4, R18); password per le app revocabile |
| Chiave di cifratura cambiata o persa | La password si reinserisce dalla card (R29); la chiave si genera una volta e non si rigenera a ogni deploy |
| Secret k8s cambiato senza riavvio del pod | Le variabili di `envFrom` si leggono all'avvio: la chiave nuova vale dal deploy successivo, che con un'immagine nuova riavvia il pod. Documentato in `variabili-e-secret.md` |
| `GET /api/impostazioni` che restituisce la password per una chiave dimenticata | Whitelist anche in lettura e test dedicato (R18) |
| Email nello spam | Mittente uguale alla casella autenticata; nota nella card e nel manuale |
| Porte SMTP chiuse in uscita dalla VPS | Prova di connessione sulla 587 prima dell'implementazione; errore leggibile nell'email di prova (R17) e nel registro |
| Ricevuta mandata all'indirizzo sbagliato (email del socio digitata e non verificata) | L'indirizzo è sempre mostrato prima di inviare, anche nell'invio multiplo |
| Invio doppio per un doppio clic | Bottone disabilitato durante l'invio; reinvio di una già inviata solo dopo l'avviso (R24) |
| Password per le app revocata o cambiata | Gli invii falliscono con il messaggio del server, visibili nell'elenco (R23) e riproducibili con l'email di prova |
| Dati personali nel registro (indirizzi) | Gli stessi già sulla scheda socio; nessun contenuto del messaggio salvato oltre al riferimento alla ricevuta |
| Cambia il flusso di conferma per tutti gli admin | Default Crea e invia, e casella non configurata = Crea: un club che non configura niente vede solo il passo finale al posto del download automatico |
| Nuova dipendenza nel backend | Nodemailer non ha dipendenze proprie; `npm audit` al momento dell'implementazione |

Documentazione da allineare all'implementazione:
`docs/readme/voucher-tesseramento-ricevute.md`, `docs/readme/funzionalita.md`,
`docs/readme/account-e-accessi.md` (la frase "il progetto non ha un servizio di
posta"), `docs/developer/sviluppo-locale.md` (Mailpit),
`docs/developer/operazioni-cluster.md` (la porta 587 in uscita e la password nel
database), `backend/src/db/migrations/README.md` se serve, `AGENTS.md` (stack,
tabella degli endpoint, Mailpit nella suite), `README.md` (Mailpit nell'avvio
rapido), il manuale, `docs/readme/variabili-e-secret.md` e `.github/README.md`
(il Secret `SECRETS_ENCRYPTION_KEY`), `backend/k8s/secret.yaml` e
`.github/workflows/deploy-backend.yml` (consegnato come patch).

## Implementazione

Note su ciò che la spec non fissava, decise implementando:

- **Sicurezza "Nessuna" solo in locale.** Mailpit, la casella finta di
  `docker-compose.yml` e della suite, non ha TLS. `smtp_sicurezza` accetta
  quindi anche `nessuna`, ma solo se il backend ha
  `EMAIL_CONSENTI_SENZA_TLS=true` (scritto da `init-local.sh` e dalla suite,
  mai in cluster). Senza, `PATCH` la rifiuta con 400 e una casella salvata
  così risponde 409 all'invio. La card la mostra solo dove è consentita.
- **Nome del mittente**: vuoto di partenza; vuoto, il mittente è il solo
  indirizzo. L'indirizzo del mittente vuoto vale l'utente della casella.
- **Timeout**: 10 secondi per la connessione e il saluto, 30 per l'invio. Gli
  errori di Nodemailer si traducono in un messaggio leggibile
  (autenticazione rifiutata, server irraggiungibile, timeout), senza mai la
  password.
- **Test in più** rispetto alla tabella dei requisiti:
  `documenti-invio.test.ts` › "una ricevuta inesistente risponde 404", "Crea senza invio:
  nessuna email e invio null"; `impostazioni-email.test.ts` › "all'inizio la
  casella non è configurata e il testo ha un valore di partenza".
- **Frontend**: `BottoneConMenu` (bottone con menu, riusabile),
  `SceltaInvio` + `useSceltaInvio` (Crea e invia / Crea), `RicevutaEmessa`
  (passo finale), `InvioRicevute` (stato, reinvio, invio multiplo),
  `CardEmailRicevute` (Impostazioni).
- **Emissione senza socio nel filtro**, se le voci spuntate sono di un solo
  socio (bug segnalato da Luca, 8/12). Con voci di soci diversi **Emetti
  ricevuta** resta spento, con il motivo nel titolo. Chiudendo la finestra di
  emissione l'indirizzo di **Invia a** torna quello proposto: uno scritto a mano
  non passa alla ricevuta di un altro socio.
- **Locale**: `scripts/init-local.sh` scrive in `backend/.env`
  `SECRETS_ENCRYPTION_KEY` (generata la prima volta, poi riusata) ed
  `EMAIL_CONSENTI_SENZA_TLS=true`; `scripts/seed/10-casella-email.sh` punta la
  casella su Mailpit, con la password cifrata con quella chiave, così dopo il
  seed l'invio funziona senza configurare niente.
- **Deploy**: `backend/k8s/secret.yaml` ha la chiave `SECRETS_ENCRYPTION_KEY`; il
  workflow `deploy-backend.yml` la passa a `envsubst` (patch a parte, per la
  `.github` protetta). Senza la patch il placeholder resta letterale nel
  Secret, che il backend tratta come chiave assente: l'invio resta spento e
  niente si rompe.

## Test dell'utente

Da fare in locale con Mailpit (`docker compose up -d`, posta su
http://localhost:8025), poi su `development` con una casella vera:

1. Impostazioni › *Invio email*: dopo il seed è già su Mailpit;
   altrimenti server `localhost`, sicurezza *Nessuna*, porta 1025, utente e
   password a piacere. Salva, poi email di prova (R19).
2. Crea ricevuta per un socio con email: Crea e invia, indirizzo proposto,
   poi con un indirizzo cambiato; e con Crea. Nessun download automatico, PDF
   al tocco (R20, R22).
3. Ricevuta libera con Crea e invia: l'indirizzo va scritto (R20).
4. Ricevute emesse: icone di stato, reinvio dalla riga, invio multiplo con una
   selezione mista e Mailpit fermato a metà (R23–R26).
5. Casella svuotata: Crea e invia spento con il motivo (R21).
6. Su `development`: Secret `SECRETS_ENCRYPTION_KEY` impostato, casella vera
   (porta 587 in uscita dalla VPS), email di prova e una ricevuta (R30).

## Verifica

Da compilare dopo il test dell'utente.
