# Voucher, tesseramento e ricevute


Un socio paga l'associazione in tre modi, tenuti distinti:

- **Voucher prepagato**: il socio acquista credito (movimento di tipo `ricarica`, positivo) e lo
  consuma (movimenti di tipo `addebito`, negativi). Gli addebiti nascono solo dagli incontri: vengono
  generati insieme all'incontro, ne conservano il riferimento e non si inseriscono a mano. Un admin
  registra a mano solo le ricariche, dal bottone "Ricarica" della pagina Voucher. Un voucher nuovo
  nasce senza credito: dopo averlo associato al socio si apre subito la ricarica, con cui si registra
  l'importo acquistato. Un voucher può anche nascere con un **saldo importato**, per portare in
  Clubby credito venduto prima di usarlo: non è un acquisto, sta dietro una spunta nel form.

  Il saldo può andare sotto zero, e un incontro si registra anche per un socio che è già in
  negativo: chi lo registra conferma un avviso che mostra saldo attuale e saldo dopo l'incontro (in
  un incontro di gruppo, un solo avviso con tutti i soci che resterebbero o finirebbero sotto zero).
  Il negativo è il credito da recuperare con la prossima ricarica, e si vede nella pagina Voucher.

  Nella pagina Voucher chi ha una scheda socio collegata, admin compresi, vede il proprio voucher in una
  card in cima, con i suoi movimenti. Sotto, in tabella, i voucher degli altri soci: l'admin li gestisce
  tutti, un istruttore ne vede i saldi ma non i movimenti, un socio non ha la tabella.
- **Tesseramento**: ogni rinnovo registra una scadenza e la quota pagata, proposta dal valore
  configurato nella pagina Impostazioni e modificabile. La quota si paga come un incontro (spec 025):
  se il socio ha un voucher si scala da lì, con un addebito fra i movimenti che dice numero di tessera
  e scadenza, anche sotto zero dopo la stessa conferma degli incontri, e non va in Ricevute; senza
  voucher si paga a parte ed è una voce da registrare, che va nella stessa ricevuta degli incontri.
  Quale dei due lo decide il rinnovo, una volta: un voucher attivato dopo non sposta la quota, e i
  rinnovi registrati prima della spec 025 restano pagati a parte. La nuova scadenza
  deve seguire sia la data del rinnovo sia la scadenza precedente, e i rinnovi restano nello storico.
  L'ultimo rinnovo di un socio si modifica (data, scadenza, quota, numero) o si elimina finché il suo
  anno è aperto e non è in una ricevuta emessa; se la quota era sul voucher, l'addebito e il saldo
  seguono.
  Il socio vede la propria scadenza e i propri rinnovi nella pagina Tesseramenti; l'admin li vede
  per tutti, e solo lui rinnova. Il primo tesseramento è un rinnovo come gli altri: per chi non è mai
  stato tesserato il pulsante si chiama Tessera.
- **Numero di tessera**: ogni tesseramento nuovo registra il numero stampato sulla tessera, obbligatorio.
  Sta sul rinnovo e non sul socio, perché la tessera è dell'anno: lo storico dice quale numero aveva il
  socio in ogni anno. Un numero appartiene a un solo socio, che può tenerlo da un rinnovo all'altro. Si
  corregge solo sul tesseramento in corso (l'ultimo, non scaduto); i rinnovi registrati prima che il
  numero si chiedesse restano senza. Il numero dell'ultimo tesseramento compare all'admin nell'elenco
  Soci, ricercabile, e al socio nella card **La tua tessera** della pagina Voucher, accanto al proprio
  voucher, con lo stato del tesseramento come lo vede l'admin.
- **Incontri non coperti da voucher**: chi non ha un voucher paga l'incontro a parte.

La pagina **Ricevute** (solo admin) somma esattamente queste tre cose: ricariche, e quote e incontri
di chi non ha un voucher, filtrabili per socio e per periodo. Restano fuori gli addebiti sul voucher — già
coperti dalla ricarica che li paga, contarli di nuovo raddoppierebbe l'importo — e il saldo
importato, che non è un incasso.

La pagina ha due schede, sugli stessi filtri: **Crea ricevuta**, con le voci ancora da documentare, e
**Ricevute emesse**, con lo storico dei PDF prodotti.

Senza date, **Ricevute emesse** mostra le ricevute dell'anno in corso (anno di numerazione); con un
intervallo lo segue in qualsiasi anno. **Crea ricevuta** invece non guarda l'anno: mostra tutto ciò che
resta da registrare, così a gennaio una ricarica di dicembre senza ricevuta non sparisce (spec 015), e
quello degli anni precedenti sta in cima alla lista, dal più vecchio.

Accanto alle voci c'è la **ricevuta libera**, per chi non è socio: vedi [sotto](#ricevute-libere).

Da **Ricevute emesse** l'admin scarica le ricevute in **un file zip** (spec 021): *Scarica
selezionate* prende quelle spuntate, *Scarica per periodo…* quelle di un anno o di un mese, di tutti
i soci o del solo socio scelto nel filtro (le date del filtro non contano). Nello zip ci sono i PDF
**conservati**, non ristampati, con lo stesso nome del download singolo, e `elenco.csv` con numero,
data, intestatario, causale e importo, che Excel in italiano apre con un doppio clic.

## Ricevute in PDF

Selezionate le voci di **un socio** — una ricevuta è intestata a una persona sola, quindi con
voci di soci diversi il pulsante resta spento; filtrare per socio aiuta ma non è obbligatorio — si indica una causale e si ottiene un'**anteprima**. Solo
la conferma emette davvero: assegna il numero, genera il PDF definitivo e lo conserva.

Il numero **riparte da 1 a ogni anno** e non ha buchi: lo assegna un contatore per anno, dentro la
stessa transazione che scrive il documento. Due amministratori che confermano nello stesso istante
ricevono numeri consecutivi, e nessuna delle due emissioni fallisce.

Una ricevuta emessa **non si annulla e non si elimina**, ed è il motivo per cui esiste l'anteprima:
l'errore si vede prima di commetterlo. Da quel momento la voce d'origine non si può più cancellare né
modificare.

I byte del PDF restano nel database, quindi finiscono nei backup e si ripristinano insieme alla riga
che li referenzia. Chi può riaprirli: l'amministratore, e il **socio intestatario** dalla colonna
comparsa nei propri movimenti.

Il file scaricato si chiama `ricevuta_<anno>_<numero>.pdf`: l'anno prima del numero, così una cartella
ordinata per nome segue l'ordine di emissione, e nessun dato della persona nel nome del file. Lo stesso
nome vale da qualunque tabella lo si scarichi.

Le righe comprese in una ricevuta ne mostrano il **codice** `<anno>_<numero>`, cliccabile per scaricare
il PDF. Compare ovunque nasca un incasso, così il socio arriva alla ricevuta dalla riga che la ha
generata: voci e ricevute emesse in Ricevute, movimenti del voucher, incontri, rinnovi del
tesseramento. Il codice e non un'icona perché dice *quale* ricevuta, senza doverla aprire.

Un istruttore **non** vede la ricevuta degli incontri che ha soltanto tenuto: quelli sono di altri
soci, e il documento non è suo. Li vede solo dove compare come socio.

Intestazione e piè di pagina si scrivono nella pagina **Impostazioni**, card *Ricevute*, e valgono
dalla ricevuta successiva: quelle già emesse conservano il testo che avevano — il PDF è congelato
all'emissione, quindi una ricevuta prodotta prima di configurarli resta senza. Proprio per questo,
**finché l'intestazione non è configurata la voce di menù Ricevute resta spenta**, con un `?` accanto
che dice dove configurarla: una ricevuta emessa non si annulla, e una senza intestazione resterebbe
tale per sempre.

Nel PDF l'intestazione è allineata a **sinistra** e il logo sta a **destra sulla stessa riga**, come
la carta intestata di un'associazione. Il **logo** invece è
quello del club, lo stesso mostrato in testa a ogni pagina (vedi [`branding/`](../../branding/README.md)).

## Ricevute libere

Il club incassa anche da chi socio non è: l'iscritto di un altro club a una gara, il partecipante a
un evento aperto. A loro si consegna una **ricevuta libera**, dal pulsante omonimo nella scheda
**Crea ricevuta**, senza registrarli come soci.

L'admin scrive l'**intestatario** (un campo di testo: una persona, un club, un ente), la
**causale** e una o più **righe** con data, descrizione e importo. Le righe non vengono da movimenti,
incontri o tesseramenti: esistono solo dentro quella ricevuta, e il totale è la loro somma. Da lì il
percorso è quello di sempre: anteprima con numero provvisorio, conferma (con o senza invio per email,
all'indirizzo che l'admin scrive), PDF conservato e scaricabile.

Tutto il resto è come per le ricevute dei soci: **stessa numerazione** per anno, stessa
intestazione, stesso piè di pagina e stesso logo, e una ricevuta emessa non si annulla. La differenza
è chi la vede: una ricevuta libera la emette e la riapre **solo l'admin**. In **Ricevute emesse**
compare con l'etichetta *non socio* accanto all'intestatario, e sparisce quando si filtra per un
socio.

Non è il modo di documentare gli incassi di un socio registrati in Clubby: quelli passano dalle voci,
così il socio ritrova la ricevuta nella propria area.

## Invio per email

Con il modulo Ricevute acceso, l'admin può mandare le ricevute per email (spec 017). La casella da cui
partono si configura in **Impostazioni**, card *Invio email*: server SMTP, sicurezza
(STARTTLS o SSL/TLS), porta, utente, password, nome e indirizzo del mittente (a cui
arrivano anche le risposte). Il testo dell'email sta invece nella card **Ricevute**, accanto a
intestazione e piè di pagina: *Invio email* è la configurazione generale della casella, che potrà servire
anche ad altre email. Un'**email di prova** verifica la casella salvata. L'oggetto è
automatico, `Ricevuta numero <numero> del <gg/mm/aaaa>`, e il PDF conservato viaggia in allegato.

Con **Gmail** serve una *password per le app* (da https://myaccount.google.com/apppasswords, con la
verifica in due passaggi attiva) al posto della password dell'account, server `smtp.gmail.com`, STARTTLS
sulla porta 587: i passi sono nel manuale dell'app, sezione *Invio email*.

- **Crea e invia** (proposto) o **Crea**: il bottone di conferma dell'anteprima ha un menu con le due
  scelte. Con *Crea e invia* il campo *Invia a* propone l'email della scheda del socio, modificabile per
  quel solo invio senza toccare la scheda; per una ricevuta libera l'indirizzo si scrive. L'invio
  parte **dopo** che l'emissione è registrata: una casella che non risponde non blocca né annulla la
  ricevuta, e l'esito torna nella risposta. Se la ricevuta non si può inviare in nessun modo (casella
  non configurata e socio senza notifica attiva) resta solo **Crea** (spec 019).
- **Nessun download automatico**: finita l'emissione, una finestra dice com'è andata e chiede se
  scaricare il PDF.
- **Ricevute emesse** ha la colonna *Invio*: l'esito dell'ultimo invio (inviata o non riuscita, con
  indirizzo o "come notifica nell'app", data ed errore) e il bottone per inviare o reinviare quella
  ricevuta.
- **Invio multiplo**: selezionate più ricevute, *Invia selezionate* le manda una alla volta (al massimo
  50), ciascuna all'email del socio o, per una libera, all'ultimo indirizzo usato. Le già inviate
  restano fuori salvo richiesta, quelle senza indirizzo si saltano.

Ogni tentativo, riuscito o no, finisce in `documento_invio` (destinatario, esito, errore, chi l'ha
inviato): lo storico serve a vedere che cosa è partito, e l'elenco ne mostra l'ultimo. L'indirizzo
scritto per un invio **non** si salva sulla scheda del socio.

La **password della casella** sta nel database **cifrata** (AES-256-GCM) con la chiave del Secret
`SECRETS_ENCRYPTION_KEY` (vedi [Secrets](variabili-e-secret.md#secrets)). Non torna mai indietro dalle API:
la card dice solo se è impostata. Senza la chiave la card lo segnala, la password non si salva e
l'invio resta spento; il resto dell'applicazione funziona. Cambiare la chiave rende illeggibile la
password salvata: va riscritta nella card.

Con il modulo spento non c'è niente di tutto questo: né la card, né il bottone, né le API.

## Ricevute come notifica nell'app

Il socio sceglie come ricevere le sue ricevute (spec 019): in **Impostazioni**, card *Le tue
ricevute*, che vede chiunque abbia una scheda socio collegata, col modulo Ricevute acceso. Due
opzioni: **Email** (il default, come sopra) o **Notifica nell'app**.

- La notifica si sceglie **solo dall'app installata** e dove il dispositivo ha le notifiche web
  (iPhone con iOS 16.4 o successivo, Android, computer). Altrove l'opzione è spenta, con il motivo e il
  rimedio (installare l'app, aggiornare iOS).
- **Attiva le notifiche** chiede il permesso (solo al tocco), iscrive il dispositivo e manda una
  **notifica di prova**. La scelta si salva solo quando il socio conferma di averla vista; se il
  permesso è negato o la prova non arriva entro 30 secondi, la card mostra cosa controllare su iPhone
  o Android e la preferenza resta Email.
- Le notifiche vanno a **tutti i dispositivi** dell'account (al massimo 10). La card li elenca, ne
  toglie uno e rimanda la prova. **Esci** toglie il dispositivo da cui si esce; rientrando si rifà da
  solo. All'apertura dell'app, se il permesso è stato tolto dalle impostazioni del telefono, compare un
  avviso.
- La notifica ha come titolo il nome del club e come testo `Ricevuta numero N/AAAA disponibile`, senza
  importo. Il tocco apre l'app sulla ricevuta (passando dall'accesso, se serve).

**L'admin non sceglie e non vede il canale**: *Crea e invia*, il reinvio e l'invio multiplo partono
come ha scelto il socio. Il campo *Invia a* compare solo quando l'invio andrà per email, e con la
notifica attiva *Crea e invia* c'è anche senza casella configurata. Il canale compare solo nel titolo
dello stato in *Ricevute emesse*. Se una notifica **non viene consegnata** (nessun dispositivo attivo,
servizi push che rifiutano), l'admin lo vede nel passo finale e dalla riga, e sceglie **Riprova** o
**Invia per email** all'indirizzo della scheda, modificabile, solo per quella volta: la preferenza del
socio non cambia. Nessun ripiego automatico sull'email. Siccome "consegnata" dice solo che i servizi
push l'hanno accettata, l'invio per email resta a disposizione anche dopo una notifica partita: il
bottone Invia è un bottone con menu, **Invia la notifica** (o **Riprova la notifica**) / **Invia per
email**, come *Crea e invia* / *Crea*, dalla riga, nel passo finale e dopo Riprova (spec 020).

Le notifiche sono firmate con una coppia di chiavi **VAPID** che il backend genera al primo uso e
conserva nel database, la privata cifrata con `SECRETS_ENCRYPTION_KEY` come la password della casella:
senza quella chiave le notifiche restano spente (409). Il registro `documento_invio` riporta anche il
canale e, per una notifica, quanti dispositivi l'hanno accettata.

## Voci già registrate

La pagina serve a sapere **che cosa resta da registrare**, quindi le voci per cui una ricevuta è già
stata emessa non compaiono — indipendentemente dai filtri per socio e per periodo. Uno switch sopra la
tabella le fa tornare, con la casella spuntata e bloccata.

Si scelgono le voci con le caselle della prima colonna, o tutte quelle a video con quella in testata. Le
scelte restano valide anche caricando altri blocchi: si possono spuntare le prime venticinque, premere
"Carica altri" e aggiungere le successive prima di emettere; cambiando un filtro, invece, la selezione si
azzera, perché resterebbe viva su righe non più a video.

L'emissione **non si annulla**, e per lo stesso motivo una voce già documentata **non si può né modificare
né eliminare**: né direttamente (un incontro registrato non si cancella e non cambia di costo) né per via
traversa (un socio con incontri, movimenti o tesseramenti, di qualsiasi anno, non si elimina, perché
cancellarlo se li porterebbe dietro in cascata). Una ricevuta emessa deve continuare a riferire qualcosa che esiste, e che
non è cambiato sotto.

Sotto, la relazione è registrata in `documento_emesso_voce`, che lega una voce al documento che la
comprende, e nasce **solo insieme al documento**, nella stessa transazione dell'emissione: una voce
segnata come emessa ha sempre la sua ricevuta. Fanno eccezione soltanto le voci segnate prima che
l'applicazione producesse i PDF (migrazione 003), dove un database le avesse già: dicono "già emessa"
e nient'altro, e la colonna Ricevuta resta vuota. La relazione è polimorfica, perché le voci vengono da tre tabelle diverse: è il
motivo per cui non può esserci un vincolo di integrità verso l'origine, e quindi il motivo per cui
l'eliminazione va impedita a monte.

## Anni chiusi

Un anno passato si chiude dalla card **Anni** di Impostazioni, quando non resta niente da registrare né
da rendicontare (spec 015). Da quel momento non si emette più una ricevuta che comprenda una voce
datata in quell'anno, né una ricevuta libera con una riga di quell'anno, e non si registrano ricariche
o rinnovi con una data di quell'anno: il backend risponde 409. Le ricevute già emesse si riaprono come
prima, e il saldo del voucher resta la somma di tutti i movimenti. Il numero di tessera di un rinnovo
di un anno chiuso non si corregge più.

## Ricariche con valore extra

Di norma una ricarica accredita sul voucher esattamente l'importo pagato. La variabile
`RECHARGE_MODE` dell'ambiente permette di riconoscere al socio un valore maggiore:

| `RECHARGE_MODE` | Come si registra una ricarica | Configurazione |
|---|---|---|
| `free` (predefinita) | Importo libero, accreditato tale e quale | nessuna |
| `percentage` | Importo libero, accreditato con una percentuale in più | percentuale nella card **Ricariche** delle Impostazioni |
| `map` | Importo scelto fra tagli preconfigurati (es. 50 → 55, 100 → 110), oppure "Altro importo…" con pagato e valore indicati dall'admin | elenco dei tagli nella card **Ricariche** |

**In Ricevute compare sempre l'importo pagato**, mai il valore accreditato: il credito in più
è uno sconto concesso al socio, non denaro incassato, e contarlo dichiarerebbe un ricavo che non
c'è stato. Il voucher invece si muove per il valore accreditato, che è quello che il socio può
spendere. Il movimento conserva entrambi, e la pagina Voucher mostra il credito ricevuto con sotto
l'importo pagato quando differiscono.

Quanto accreditare **lo calcola il backend** a partire dalla modalità e dalla configurazione
salvata: di norma il browser invia solo quanto il socio paga. L'unica eccezione è la modalità `map`:
in fondo all'elenco dei tagli c'è sempre **"Altro importo…"**, per le cifre fuori listino, dove
l'admin scrive sia l'importo pagato sia il valore da accreditare. Il valore si precompila con il
pagato, non può essergli inferiore, e vale anche se il pagato coincide con un taglio (il form lo
segnala). Senza tagli configurati la ricarica passa da lì, invece di essere bloccata. Un importo
fuori taglio mandato senza valore resta rifiutato.

La card **Ricariche** delle Impostazioni è sempre visibile: in modalità `free` spiega come attivare
la funzionalità, così i tagli o la percentuale si possono preparare prima di accenderla. Il
database ha comunque la tabella dei tagli e la colonna dell'importo pagato, in ogni modalità: sono
gli stessi per tutti gli ambienti.

## Moduli opzionali

Tesseramento, Ricevute e Calendario sono **moduli opzionali**, attivati per singolo ambiente dalle Variables
`ENABLE_MODULE_TESSERAMENTO`, `ENABLE_MODULE_RICEVUTE` e `ENABLE_MODULE_CALENDARIO` (vedi
[Variables](variabili-e-secret.md#variables)). Valgono solo con il valore esatto `true`: una variabile mancante o scritta
diversamente lascia il modulo spento.

Con un modulo spento spariscono la voce di menu e la pagina, e le relative API rispondono `404` come
qualunque percorso inesistente — il controllo sta nel backend, il frontend evita soltanto di mostrare
sezioni che non funzionerebbero. Senza Tesseramento sparisce anche la configurazione della quota dalla
pagina Impostazioni.

I moduli sono indipendenti: Ricevute senza Tesseramento funziona (mancheranno le voci di quel
tipo), e Tesseramento senza Ricevute registra rinnovi e quote che però nessuna pagina riepiloga.
Il [Calendario](calendario.md) non tocca gli altri due; con Ricevute condivide l'iscrizione dei
dispositivi alle notifiche (`/api/push/*`), che esiste se è acceso l'uno **o** l'altro.
Il database è sempre completo — niente migrazioni per accendere o spegnere un modulo, e lo storico si
ritrova intatto alla riaccensione.

