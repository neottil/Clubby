# 017 — Invio delle ricevute per email

## Stato

- [x] Draft
- [ ] Approvata
- [ ] In test (utente)
- [ ] Completata

**Versioni**: da compilare alla chiusura. Previsti `backend` minor (3.3.0) e
`frontend` minor (2.17.0); l'authorizer non si tocca.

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

L'admin manda una ricevuta all'intestatario per email da Clubby: alla creazione,
con una casella, oppure dopo, dall'elenco delle ricevute emesse, una alla volta
o più insieme. L'elenco mostra quali sono già state inviate, e dopo l'emissione
il PDF si scarica solo se l'admin lo chiede.

## Fuori perimetro

| Cosa | Perché |
|---|---|
| Recupero della password via email | È un flusso dell'authorizer, con token e scadenze propri. Questa spec introduce il servizio di posta solo nel backend; usarlo anche lì sarà una spec a sé |
| Avvisi per email di altro genere (incontri, saldo, scadenze) | Una cosa alla volta: qui si consegna un documento che esiste già |
| Rimbalzi e conferme di lettura | Con SMTP si sa solo che il server di posta ha accettato il messaggio, non che è arrivato. Seguire i rimbalzi richiede un servizio con webhook (vedi Analisi, punto 1) |
| Coda persistente e nuovi tentativi automatici | Con qualche ricevuta al giorno l'invio nella richiesta basta; un invio fallito si rifà dall'elenco (vedi Alternative scartate) |
| Email in HTML con grafica del club | Testo semplice con il PDF allegato: il documento è l'allegato, il messaggio lo accompagna |
| Il socio che si rimanda la ricevuta da solo | Dalla sua area la scarica già (spec 004) |
| Cambiare l'email di un socio collegato | Resta la regola attuale: è l'email del suo account |

## Analisi dei punti critici

### 1. La libreria per l'invio

Tre strade realistiche per un backend Node 24 + TypeScript senza framework, che
gira in un container su k3s:

| Opzione | Come funziona | A favore | Contro |
|---|---|---|---|
| **Nodemailer**, trasporto SMTP | Si collega al server SMTP della casella del club e consegna il messaggio con il PDF allegato | È lo standard di fatto in Node, mantenuto da anni, **senza dipendenze** a runtime (tipi con `@types/nodemailer`). Funziona con **qualunque** casella: Gmail o Google Workspace (con password per le app), Aruba, Register, OVH, Microsoft 365, e anche con l'SMTP di un servizio transazionale (Brevo, Amazon SES, Postmark) se un club ne vuole uno. Ogni club usa la casella che ha già | La consegna dipende dalla reputazione della casella. Va aperta in uscita una porta SMTP dalla VPS (587 o 465). Un errore del server arriva durante la richiesta |
| **SDK HTTP di un servizio transazionale** (Resend, Postmark, Brevo, Amazon SES) | Una chiamata HTTPS all'API del servizio, che consegna | Niente porte SMTP (passa dalla 443). Consegna di solito migliore. Webhook per rimbalzi e aperture | Un account sul servizio e la verifica del dominio (SPF, DKIM) **per ogni club**. Costo oltre la soglia gratuita. Il codice si lega a un fornitore. Il club non usa la casella che già legge, e le risposte vanno gestite a parte |
| **Client SMTP scritto a mano** su `node:tls`, o una libreria minore (es. `emailjs`) | Come la prima | Nessuna dipendenza nuova, o una più piccola | MIME, allegati, STARTTLS e autenticazione sono da reinventare o da affidare a un progetto molto meno usato. È codice di protocollo che nessuno qui vuole mantenere |

**Consiglio: Nodemailer con trasporto SMTP.** È una dipendenza come `pdfkit`, e
lo SMTP lascia ogni club libero di usare la sua casella, che è il caso normale
per un'associazione. Se un club avrà problemi di consegna potrà passare
all'SMTP di un servizio transazionale **cambiando solo le variabili**, senza
toccare il codice. Per non legarsi comunque a Nodemailer, l'invio passa da un
modulo nostro (`backend/src/service/email/`) con una sola funzione
`inviaEmail(messaggio)`: è l'unico file che importa la libreria.

Cose da sapere sulla casella:

- **Gmail personale o Workspace**: serve la verifica in due passaggi e una
  "password per le app" (la password normale non è accettata). Ha un limite di
  invio giornaliero, nell'ordine delle centinaia di destinatari al giorno per un
  account personale: largo per un club, da tenere presente per l'invio
  multiplo.
- **Il mittente deve essere la casella con cui ci si autentica**, o un suo alias
  autorizzato. Un mittente su un altro dominio fallisce i controlli SPF e DMARC
  del destinatario e finisce nello spam.
- **Porte in uscita dalla VPS**: alcuni provider bloccano la 25 e a volte la
  465 per gli account nuovi (Hetzner, per esempio). La 587 con STARTTLS di
  solito passa. **Da verificare sulla VPS** con una prova di connessione prima
  dell'implementazione.

### 2. La casella da cui inviare e le credenziali

I parametri che servono a Nodemailer, per club:

| Nome | Tipo su GitHub | Esempio | Note |
|---|---|---|---|
| `SMTP_HOST` | Variable | `smtp.gmail.com` | Vuota o assente: invio per email **non disponibile** in quel club |
| `SMTP_PORT` | Variable | `587` | Default `587` |
| `SMTP_SECURE` | Variable | `false` | `true` solo per la 465 (TLS dall'inizio); con la 587 resta `false` e si usa STARTTLS, che è comunque obbligatorio |
| `SMTP_USER` | Variable | `segreteria@asdroma.it` | Di solito l'indirizzo stesso. In chiaro perché aiuta a capire quale casella è configurata, e da solo non dà accesso |
| `SMTP_PASSWORD` | **Secret** | *(password per le app)* | L'unico valore sensibile |
| `EMAIL_MITTENTE` | Variable | `ASD Roma <segreteria@asdroma.it>` | Il nome mostrato e l'indirizzo del campo Da. Default: `SMTP_USER` |
| `EMAIL_RISPONDI_A` | Variable | `presidente@asdroma.it` | Facoltativa: dove arrivano le risposte, se diverso dal mittente |

**Consiglio: le credenziali stanno negli Environment di GitHub, come
`DB_PASSWORD`.** La password è un Environment Secret; il deploy del backend la
scrive nel Secret Kubernetes `clubby-secrets` (`backend/k8s/secret.yaml`, con
`envsubst` come oggi) e gli altri valori nel ConfigMap `clubby-config`. Nel
repository non c'è niente: il file renderizzato sta in `k8s/rendered/`, già
ignorato da git. In locale i valori stanno in `backend/.env`, anch'esso
ignorato, e `backend/.env.example` riporta i nomi con i valori per Mailpit
(punto 10).

Il deploy controlla la coerenza: se `SMTP_HOST` è impostata, `SMTP_USER` e
`SMTP_PASSWORD` sono obbligatori e il deploy si ferma con l'elenco di ciò che
manca. Senza `SMTP_HOST` non si chiede niente.

Così **la casella la censisce chi fa il deploy** (oggi Luca), non l'admin del
club. All'admin restano le cose che cambiano senza rilascio, in Impostazioni: il
testo dell'email e la casella "proponi l'invio" (punto 4). Se invece si vuole
che sia l'admin del club a inserire host e password dall'interfaccia, vedi
l'alternativa scartata corrispondente: è fattibile, ma la password finirebbe nel
database e nei suoi backup.

Le modifiche ai workflow (`.github/`) si consegnano come patch da applicare con
`git apply`, perché quella cartella non si scrive da remoto.

### 3. A chi va la ricevuta

- **Ricevuta di un socio**: all'email della scheda socio (`socio.email`), letta
  **al momento dell'invio**. Per un socio collegato è l'email del suo account;
  per uno "solo gestionale" è quella digitata dall'admin, che **nessuno ha
  verificato**. Per questo l'indirizzo è sempre mostrato prima di inviare.
- **Ricevuta libera**: oggi non ha un indirizzo. Il form della ricevuta libera
  riceve un campo **Email** facoltativo, usato per l'invio alla creazione.
- **Reinvio singolo**: la finestra di invio propone l'indirizzo (quello della
  scheda socio, o per una libera l'ultimo usato) e lo lascia **modificare**, ad
  esempio per mandarla al genitore. L'indirizzo modificato vale per quell'invio
  e non cambia la scheda socio.
- **Senza indirizzo** l'invio non è possibile e la finestra dice dove
  aggiungerlo (scheda socio).
- Un solo destinatario per invio, niente copia conoscenza.

L'indirizzo usato resta nel registro degli invii (Modello dati), insieme
all'esito: è ciò che risponde a "a chi l'ho mandata?".

### 4. Invio automatico alla creazione e la casella

La richiesta "una checkbox che abilita la funzione" si può leggere in due modi:
un'impostazione del club ("invia sempre") o una casella al momento
dell'emissione. **Proposta: entrambe, con ruoli diversi.**

- In **Impostazioni**, nella nuova card *Email delle ricevute*, la casella
  **"Proponi l'invio per email a ogni emissione"** (spenta di default: dopo il
  rilascio non parte nessuna email finché l'admin non lo decide).
- Nel passo di **conferma** dell'emissione (socio e libera), la casella **"Invia
  per email a mario.rossi@example.com"**, spuntata in partenza se l'impostazione
  è accesa e c'è un indirizzo. L'admin la può togliere per la singola ricevuta
  (es. un socio che la vuole su carta).
- Senza indirizzo la casella è spenta, con il motivo accanto.

L'invio parte **dopo** che l'emissione è confermata nel database, mai dentro la
sua transazione: se il server di posta non risponde la ricevuta resta emessa,
con il suo numero, e l'esito dice che l'invio non è riuscito e che si può
rifare dall'elenco.

### 5. Il segno "inviata" nell'elenco

Nella scheda **Ricevute emesse** una colonna **Email** con un'icona
(lucide-react, come da spec 016):

| Stato | Icona | Titolo al passaggio |
|---|---|---|
| Mai inviata | nessuna | — |
| Ultimo invio riuscito | busta con spunta | "Inviata a mario.rossi@example.com il 12/11/2026 alle 18:04" |
| Ultimo tentativo fallito | busta con avviso, nel colore di errore | "Invio non riuscito il 12/11/2026: <messaggio del server>" |

Conta l'**ultimo tentativo**: una ricevuta inviata e poi reinviata senza successo
mostra l'avviso, perché è l'informazione che serve a chi deve agire. Il
registro completo resta nel database.

### 6. Il reinvio dall'elenco

Accanto all'icona di stato, un bottone a icona **Invia** (aereo di carta) apre
una piccola finestra con l'indirizzo proposto e modificabile e il bottone
**Invia**. Per una ricevuta già inviata la finestra lo dice ("già inviata a … il
…"), così un secondo invio è una scelta e non un doppio clic.

### 7. L'invio multiplo (da valutare)

A cosa serve, con l'invio alla creazione disponibile:

- consegnare le ricevute emesse **prima** di questa spec, o emesse con la
  casella tolta;
- rifare gli invii **falliti** durante un guasto della casella o dopo una
  password per le app revocata.

Quanto costa: poco se si segue la strada della spec 010 (incontro di gruppo),
cioè **N chiamate dal frontend** all'endpoint di invio singolo, una dopo l'altra,
con l'avanzamento a schermo ("3 di 12") e l'esito per riga. Nessun endpoint in
più, e un fallimento a metà lascia inviate quelle già partite e permette di
riprovare solo le altre.

**Consiglio: farlo, ma contenuto.**

- Caselle di selezione nella scheda Ricevute emesse, sulle righe caricate.
- **Invia selezionate (N)** apre una conferma che elenca: quante partono, quali
  **non hanno un indirizzo** e verranno saltate, quali sono **già state
  inviate** e partirebbero una seconda volta (con una casella "includi anche le
  già inviate", spenta di default).
- Nell'invio multiplo l'indirizzo non si modifica: si usa quello della scheda
  socio, o per una libera l'ultimo usato.
- In sequenza, non in parallelo: non si satura il limite della casella e
  l'ordine dell'esito è quello dell'elenco.
- Un tetto di **50 ricevute** per volta, per stare lontani dai limiti giornalieri
  delle caselle personali.

Se Luca preferisce aspettare di vedere se serve davvero, si può togliere senza
toccare il resto: R14–R16 sono gli unici requisiti che lo riguardano.

### 8. Il download dopo l'emissione

Oggi `conferma()` in `RicevutePage.tsx` chiama `scaricaBlob` appena il server
risponde, sia per la ricevuta di un socio sia per la libera. **Proposta**: la
finestra non si chiude alla conferma ma passa a un ultimo passo:

> **Ricevuta n. 12/2026 emessa** per 50,00 €.
> Inviata a mario.rossi@example.com. *(oppure: "Invio per email non riuscito:
> … Puoi riprovare da Ricevute emesse.")*
> Vuoi scaricare il PDF?
> **[Scarica il PDF]** **[Chiudi]**

Il PDF è già nella risposta dell'emissione (`pdf_base64`): Scarica non fa una
seconda richiesta. Il download parte da un tocco dell'utente, e questo lo rende
più affidabile sui telefoni. Chiudere senza scaricare non perde niente: la
ricevuta si riapre dal suo codice nell'elenco.

Vale anche quando l'invio per email non è configurato.

### 9. Invio nella richiesta o in una coda

L'invio avviene **nella richiesta HTTP**, dopo il commit, con un timeout (10 s
per la connessione, 30 s in tutto): l'admin vede subito l'esito. Una coda con un
processo che invia e riprova sarebbe più robusta, ma è un secondo componente da
far girare e da sorvegliare, sproporzionato per qualche ricevuta al giorno. Il
registro degli invii permette di introdurla dopo senza cambiare lo schema.

### 10. Ambiente locale e test

- **In locale** il `docker-compose.yml` riceve un servizio **Mailpit**
  (`axllent/mailpit`): un server SMTP finto che trattiene tutte le email e le
  mostra in un'interfaccia web su `http://localhost:8025`. Con `SMTP_HOST=localhost`
  e `SMTP_PORT=1025` in `backend/.env` nessuna email di prova esce davvero, e si
  vede com'è fatta ognuna, allegato compreso.
- **Nella suite**, `avvia.ts` avvia anche un container Mailpit con
  Testcontainers, e un file che prova l'invio lo chiede a `usaAmbiente({ EMAIL:
  true })`. I test verificano gli invii interrogando l'API HTTP di Mailpit
  (destinatario, oggetto, allegato con i byte della ricevuta conservata): resta
  una suite black-box. Senza `EMAIL` l'ambiente non ha `SMTP_HOST`, come un club
  che non l'ha configurata.

## Scelte aperte

Le scelte su cui serve il parere di Luca, con la proposta che la spec segue
finché non dice altrimenti.

| # | Scelta | Proposta | In alternativa |
|---|---|---|---|
| S1 | Libreria | Nodemailer, SMTP, dietro `service/email/` | SDK HTTP di un servizio transazionale (Brevo, Resend, Postmark, SES) |
| S2 | Chi configura la casella | Chi fa il deploy, negli Environment di GitHub (password come Secret) | L'admin del club da Impostazioni, con la password cifrata nel database |
| S3 | La "checkbox" | Impostazione "Proponi l'invio" in Impostazioni **e** casella nel passo di conferma, precompilata dall'impostazione | Solo l'impostazione (invio sempre, senza scelta per ricevuta) oppure solo la casella (sempre spenta in partenza) |
| S4 | Indirizzo nel reinvio singolo | Proposto e modificabile, non salvato sulla scheda | Solo quello della scheda socio |
| S5 | Invio multiplo | Sì, contenuto (punto 7), con N chiamate dal frontend | Rimandato a una spec successiva |
| S6 | Ricevute libere | Campo Email facoltativo nel form, invio come le altre | Niente invio per le libere |
| S7 | Club senza casella configurata | Rotte di invio a 404, colonna e bottoni nascosti, card in Impostazioni che dice "non configurato" | Tutto visibile ma disabilitato |
| S8 | Testo dell'email | Oggetto e prima riga automatici, poi un testo libero del club da Impostazioni (es. saluti e firma) | Testo fisso nel codice |
| S9 | Email di prova | Un bottone in Impostazioni che manda un'email di prova a un indirizzo scelto, per verificare la configurazione | Nessuna prova: si scopre alla prima ricevuta |

## Requisiti

Tutti per il ruolo **admin**, nelle pagine Ricevute e Impostazioni, con il modulo
Ricevute attivo. Socio e istruttore non vedono niente di nuovo.

| # | Requisito | Test |
|---|---|---|
| R1 | Con `SMTP_HOST` assente o vuota l'invio non è disponibile: `POST /api/documenti/:id/invio` e `POST /api/impostazioni/email-prova` rispondono 404, `GET /api/impostazioni` riporta `email_disponibile: false`, e un'emissione con `invia_email: true` emette la ricevuta senza inviarla (`invio: null`) | `documenti-invio-non-configurato.test.ts` › "senza SMTP le rotte di invio rispondono 404" e "l'emissione con invia_email emette senza inviare" |
| R2 | Con il modulo Ricevute spento le rotte di invio rispondono 404 come le altre del modulo, anche con la casella configurata | `moduli-spenti.test.ts` › "ricevute: tutte le rotte rispondono 404" (con le due rotte nuove aggiunte in `moduli.ts`) |
| R3 | `POST /api/documenti/:id/invio` manda all'indirizzo indicato un'email con oggetto "Ricevuta n. <numero>/<anno>", la prima riga "Gentile <intestatario>, in allegato la ricevuta n. <numero>/<anno> di <importo>.", poi il testo di `ricevuta_email_testo`, e in allegato il PDF **conservato** con il suo nome di file | `documenti-invio.test.ts` › "invia la ricevuta con oggetto, testo e allegato" (confronto dei byte dell'allegato in Mailpit con `GET /api/documenti/:id`) |
| R4 | Senza `destinatario` nel corpo, l'invio di una ricevuta di un socio usa l'email attuale della scheda socio; di una libera, l'ultimo indirizzo usato per quella ricevuta | `documenti-invio.test.ts` › "senza destinatario usa l'email del socio" e "senza destinatario una libera usa l'ultimo indirizzo" |
| R5 | Senza indirizzo utilizzabile (socio senza email, libera mai inviata e corpo senza `destinatario`) l'invio risponde 400 con un messaggio che dice dove aggiungerlo, e non registra niente | `documenti-invio.test.ts` › "socio senza email: 400 e nessun invio registrato" |
| R6 | Un `destinatario` che non è un singolo indirizzo email valido (vuoto, con virgole o a capo, senza @) risponde 400 | `documenti-invio.test.ts` › "rifiuta un destinatario non valido" |
| R7 | Ogni tentativo, riuscito o no, scrive una riga in `documento_invio` con destinatario, esito, messaggio d'errore (al più 500 caratteri) e chi l'ha fatto; un tentativo fallito risponde 502 con il messaggio del server di posta | `documenti-invio.test.ts` › "server di posta irraggiungibile: 502 e tentativo registrato con l'errore" (SMTP su una porta chiusa) |
| R8 | `GET /api/documenti` riporta per ogni ricevuta l'ultimo tentativo di invio (`ultimo_invio`: data, destinatario, esito, errore) o `null` se mai inviata | `documenti-invio.test.ts` › "l'elenco riporta l'ultimo tentativo, anche quando è fallito dopo un invio riuscito" |
| R9 | `POST /api/documenti` con `invia_email: true` emette la ricevuta e poi la invia; la risposta (201) riporta `invio` con esito e destinatario. Per una libera l'indirizzo è il campo `email` del corpo | `documenti-invio.test.ts` › "emissione con invio: ricevuta emessa e inviata al socio" e "ricevuta libera con email: inviata all'indirizzo del form" |
| R10 | Un invio fallito alla creazione **non** annulla l'emissione: la ricevuta resta emessa con il suo numero, la risposta è 201 con `invio.esito = "errore"`, e il tentativo è registrato | `documenti-invio.test.ts` › "server di posta irraggiungibile all'emissione: ricevuta emessa, invio in errore" |
| R11 | Si può inviare una ricevuta di un anno chiuso (spec 015): l'invio non è una scrittura datata in quell'anno | `documenti-invio.test.ts` › "invia una ricevuta di un anno chiuso" |
| R12 | Socio e istruttore ricevono 403 su `POST /api/documenti/:id/invio` e `POST /api/impostazioni/email-prova` | `documenti-invio.test.ts` › "socio e istruttore non possono inviare" |
| R13 | In Ricevute emesse la colonna Email mostra l'icona dell'ultimo tentativo (inviata o fallita) con data, destinatario o errore nel titolo; niente per le mai inviate | Controllo manuale: una ricevuta inviata, una con invio fallito (casella con password sbagliata in locale), una mai inviata, titolo al passaggio del mouse e su telefono |
| R14 | Il bottone Invia di una riga apre una finestra con l'indirizzo proposto e modificabile; per una ricevuta già inviata dice a chi e quando; l'esito si aggiorna sulla riga senza ricaricare la pagina | Controllo manuale in locale con Mailpit: invio a indirizzo proposto, a indirizzo modificato, reinvio di una già inviata |
| R15 | Invio multiplo: con N righe selezionate, **Invia selezionate (N)** apre una conferma con quante partono, quali senza indirizzo saranno saltate e quali sono già inviate (escluse se non si spunta "includi anche le già inviate"); al più 50 per volta | Controllo manuale: selezione mista (con email, senza email, già inviata), conteggi nella conferma, tetto a 50 |
| R16 | L'invio multiplo procede una ricevuta alla volta, mostra l'avanzamento e l'esito per riga; a fine giro dice quante sono partite e quante no, e le non riuscite restano selezionate per riprovare | Controllo manuale con Mailpit fermato a metà giro: esito parziale e nuovo tentativo sulle sole rimaste |
| R17 | Nel passo di conferma dell'emissione (socio e libera) c'è la casella "Invia per email a <indirizzo>", spuntata in partenza se l'impostazione "Proponi l'invio" è accesa e c'è un indirizzo; senza indirizzo è disabilitata con il motivo; senza invio configurato non compare | Controllo manuale: impostazione accesa e spenta, socio con e senza email, ricevuta libera con e senza campo Email, club senza `SMTP_HOST` |
| R18 | Dopo la conferma il PDF **non** si scarica da solo: la finestra mostra numero, importo, esito dell'invio e chiede se scaricare il PDF, con Scarica il PDF e Chiudi; Scarica non fa una nuova richiesta | Controllo manuale su desktop e su iPhone: nessun download automatico, download al tocco, nome del file come dalle tabelle |
| R19 | In Impostazioni la card *Email delle ricevute* mostra il mittente configurato (o "non configurato", con chi deve farlo), la casella "Proponi l'invio per email a ogni emissione" (spenta di default) e il testo dell'email; `PATCH /api/impostazioni` accetta `ricevuta_invio_automatico` e `ricevuta_email_testo` | `impostazioni-email.test.ts` › "legge e scrive proponi l'invio e il testo dell'email"; controllo manuale della card con e senza `SMTP_HOST` |
| R20 | **Invia un'email di prova** in quella card manda un messaggio all'indirizzo scritto dall'admin e mostra l'esito, con il messaggio del server in caso d'errore | `impostazioni-email.test.ts` › "l'email di prova arriva all'indirizzo indicato" e "con il server irraggiungibile risponde 502 con il messaggio"; controllo manuale con password sbagliata |
| R21 | Il deploy del backend si ferma se `SMTP_HOST` è impostata e manca `SMTP_USER` o il Secret `SMTP_PASSWORD`, e non chiede niente se `SMTP_HOST` è vuota | Controllo manuale su `development`: run con `SMTP_HOST` e senza password (si ferma con l'elenco), poi senza `SMTP_HOST` (passa) |
| R22 | La password non compare mai in log, risposte d'errore, registro degli invii o file del repository | `documenti-invio.test.ts` › "il messaggio d'errore registrato non contiene la password" (casella con password nota e autenticazione rifiutata); controllo manuale di `git grep` sulla password di prova |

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

INSERT INTO impostazione (chiave, valore) VALUES ('ricevuta_invio_automatico', 'false')
  ON CONFLICT (chiave) DO NOTHING;
INSERT INTO impostazione (chiave, valore) VALUES ('ricevuta_email_testo', '')
  ON CONFLICT (chiave) DO NOTHING;
```

Nessuna colonna nuova su `documento`: l'email di una ricevuta libera vive nel
registro degli invii, che è anche dove il reinvio la ritrova. La release
precedente ignora tabella e chiavi nuove.

## API

Tutte riservate all'admin, a 404 con il modulo Ricevute spento o senza
`SMTP_HOST` (R1, R2).

**`POST /api/documenti/:id/invio`** (nuova)

- Corpo: `{ "destinatario"?: string }`
- 200: `{ "esito": "inviato", "destinatario": "…", "inviato_il": "…" }`
- 400: indirizzo non valido o assente; 404: ricevuta inesistente; 502: il
  server di posta ha rifiutato o non ha risposto, con il messaggio

**`POST /api/documenti`** (modificata)

- Corpo: in più `invia_email?: boolean`; per una libera anche `email?: string`
- 201: in più `invio: null | { esito, destinatario, errore? }`
- Con invio non configurato `invia_email` si ignora e `invio` è `null` (R1): il
  frontend non la manda, ma un client vecchio o sbagliato non deve bloccare
  un'emissione

**`GET /api/documenti`** (modificata)

- Ogni riga in più: `ultimo_invio: null | { inviato_il, destinatario, esito, errore }`

**`GET /api/impostazioni`** e **`PATCH /api/impostazioni`** (modificate)

- In lettura in più: `email_disponibile: boolean`, `email_mittente: string | null`
  (il valore di `EMAIL_MITTENTE`, per mostrarlo nella card),
  `ricevuta_invio_automatico: boolean`, `ricevuta_email_testo: string`
- In scrittura, aggiunti alla whitelist: `ricevuta_invio_automatico`,
  `ricevuta_email_testo` (al più 2000 caratteri)

**`POST /api/impostazioni/email-prova`** (nuova)

- Corpo: `{ "destinatario": string }`; 200 o 502 come l'invio

Da allineare nello stesso passaggio: `backend/docs/openapi.yaml` e le richieste
in `bruno/clubby/documenti/` e `bruno/clubby/impostazioni/`.

## Interfaccia

**Ricevute › Crea ricevuta**, finestra di emissione per un socio e ricevuta
libera:

- passo di conferma: casella "Invia per email a …" (R17);
- form della libera: campo Email facoltativo sotto Intestatario;
- dopo la conferma: passo finale con esito e domanda di download (R18).

**Ricevute › Ricevute emesse**:

- colonna di selezione a sinistra e bottone **Invia selezionate (N)** sopra la
  tabella (R15, R16);
- colonna **Email** con l'icona di stato e il bottone a icona Invia (R13, R14),
  con `aria-label` e `title` per esteso come da spec 016;
- su schermo stretto la colonna Email resta stretta (due icone) e la tabella
  scorre come le altre in `TableScroll`.

**Impostazioni**: card *Email delle ricevute*, solo con il modulo Ricevute
attivo (R19, R20).

**Manuale** (`frontend/src/manuale/sezioni.tsx`): la sezione delle ricevute
spiega invio alla creazione, reinvio, invio multiplo e il download a richiesta,
con le icone accanto ai nomi dei bottoni.

## Decisioni

Le scelte aperte S1–S9 diventeranno righe di questa tabella all'approvazione.
Quelle già prese scrivendo la spec:

| Tema | Scelta | Motivo |
|---|---|---|
| Momento dell'invio alla creazione | Dopo il commit dell'emissione, mai dentro la transazione | Dentro, un server di posta lento terrebbe il lock della numerazione, e un rollback dopo l'invio lascerebbe in giro un'email con un numero che non esiste |
| Allegato | Il PDF conservato in `documento.contenuto`, non rigenerato | Il documento inviato deve essere identico a quello scaricabile e archiviato |
| Stato mostrato nell'elenco | L'ultimo tentativo, non "almeno una volta inviata" | Un invio fallito dopo uno riuscito è ciò su cui l'admin deve agire |
| Anni chiusi | L'invio è ammesso | Non è una scrittura datata nell'anno della ricevuta: è una consegna, datata oggi |
| Disponibilità | Decisa dal backend (`SMTP_HOST`) ed esposta in `GET /api/impostazioni`, non una variabile `ENABLE_MODULE_*` in più | Una sola fonte: il frontend la legge da lì. Un secondo interruttore nel `config.json` del frontend potrebbe divergere dalla configurazione reale del backend |
| Dipendenza isolata | Solo `service/email/` importa Nodemailer | Cambiare trasporto o fornitore tocca un file |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Host, utente e password SMTP in Impostazioni, scritti dall'admin del club | La password finirebbe nel database, quindi in ogni `pg_dump` e in ogni restore. Cifrarla richiede una chiave che è a sua volta un segreto da mettere in un Environment: si torna al punto di partenza con un pezzo in più. E la credenziale di una casella esce dal modello dei permessi dell'app (un admin vedrebbe o sovrascriverebbe la password della segreteria) |
| SDK HTTP di un servizio transazionale come strada predefinita | Un account e la verifica del dominio per ogni club, costi e un fornitore nel codice. Resta raggiungibile via SMTP senza cambiare codice (Analisi, punto 1) |
| Client SMTP scritto a mano su `node:tls` | MIME, allegati, STARTTLS e autenticazione sono codice di protocollo da mantenere per risparmiare una dipendenza matura e senza dipendenze proprie |
| OAuth2 di Google al posto della password per le app | Refresh token, consenso e un progetto Google Cloud per club, per una casella che con la password per le app funziona allo stesso modo |
| Coda persistente con un processo che invia e riprova | Un secondo componente da far girare e sorvegliare per qualche ricevuta al giorno. Il registro `documento_invio` permette di introdurla dopo senza cambiare lo schema |
| Invio dentro la transazione di emissione | Vedi Decisioni: lock della numerazione tenuto durante l'SMTP e rischio di email con un numero annullato |
| Invio multiplo con un endpoint unico che riceve N id | Precedente della spec 010: N chiamate dal frontend danno avanzamento, esito per riga e nuovo tentativo sulle sole fallite senza API in più. L'endpoint singolo basta a entrambi i casi |
| Download automatico mantenuto, con in più un bottone | Luca chiede di non scaricare senza chiedere; tenere il download automatico lascerebbe il file indesiderato e il problema su telefono |
| Interruttore `ENABLE_MODULE_EMAIL` | Vedi Decisioni: la configurazione SMTP è già l'interruttore, e due fonti divergerebbero |

## Rischi e impatti

| Rischio | Mitigazione |
|---|---|
| Email nello spam | Mittente uguale alla casella autenticata (punto 1); `EMAIL_RISPONDI_A` per le risposte; documentato in `variabili-e-secret.md` |
| Porte SMTP chiuse in uscita dalla VPS | Prova di connessione sulla 587 prima dell'implementazione; errore leggibile nel registro e nell'email di prova (R20) |
| Ricevuta mandata all'indirizzo sbagliato (email del socio digitata e non verificata) | L'indirizzo è sempre mostrato prima di inviare, anche nell'invio multiplo (elenco nella conferma) |
| Invio doppio per un doppio clic | Bottone disabilitato durante l'invio; reinvio di una già inviata solo dopo l'avviso (R14) |
| Password per le app revocata o cambiata | Gli invii falliscono con il messaggio del server, visibili nell'elenco (R13) e riproducibili con l'email di prova |
| Dati personali nel registro (indirizzi) | Sono gli stessi già sulla scheda socio; nessun contenuto del messaggio salvato oltre al riferimento alla ricevuta |
| Deploy che si ferma per una configurazione a metà | Controllo esplicito con l'elenco di ciò che manca (R21); senza `SMTP_HOST` nessun requisito nuovo, quindi i club attuali non cambiano |
| Nuova dipendenza nel backend | Nodemailer non ha dipendenze proprie; `npm audit` al momento dell'implementazione, come per le altre |
| Pagina Ricevute: cambia il flusso di conferma per tutti gli admin | Il passo finale sostituisce solo il download automatico; il resto del flusso (anteprima, conferma) resta identico |
| Workflow in `.github/` non scrivibili da remoto | Consegna come patch da applicare con `git apply` |

Documentazione da allineare all'implementazione: `docs/readme/voucher-tesseramento-ricevute.md`,
`docs/readme/funzionalita.md`, `docs/readme/variabili-e-secret.md`,
`docs/readme/account-e-accessi.md` (la frase "il progetto non ha un servizio di
posta"), `docs/developer/sviluppo-locale.md` (Mailpit),
`docs/developer/operazioni-cluster.md` (dove sta la password), `.github/README.md`,
`backend/.env.example`, `AGENTS.md` (stack, tabella degli endpoint, `usaAmbiente`),
`README.md` (servizio Mailpit nell'avvio rapido), il manuale.

## Test dell'utente

Da compilare dopo l'implementazione.

## Verifica

Da compilare dopo il test dell'utente.
