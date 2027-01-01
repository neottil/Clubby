# Funzionalità


- Gestione soci; una scheda con storico (incontri, movimenti o tesseramenti) non si elimina
- Gestione incontri, con note in testo semplice o in Markdown, filtrabili per attività e per periodo
- Incontro di gruppo: più soci con gli stessi data, attività, costo e istruttore, una nota per
  ciascuno; si salva come un incontro per socio
- Listino delle attività con il relativo costo, gestito dalla pagina Impostazioni
- Attribuzione degli incontri a un istruttore, abilitato per singola attività
- Voucher prepagati, con il credito acquistato registrato come ricarica; a scelta del club, la
  ricarica può accreditare più di quanto pagato (percentuale fissa o tagli preconfigurati)
- Tesseramento al club: scadenza per socio, rinnovi con storico, numero di tessera e quota configurabile, scalata dal voucher come un incontro; l'ultimo rinnovo si modifica o si elimina *(modulo opzionale)*
- Ricevute: ricariche, quote di tesseramento e incontri non coperti da voucher, con i totali del
  periodo e il segno di quelli già documentati *(modulo opzionale)*
- Ricevute in PDF: numerate per anno, viste in anteprima prima di confermarle, conservate
  nell'applicazione e riapribili anche dal socio intestatario *(modulo opzionale)*
- Ricevute per email (spec 017): "Crea e invia" all'emissione, reinvio e invio multiplo da Ricevute
  emesse, con lo stato dell'ultimo invio; la casella del club si configura in Impostazioni, con
  un'email di prova *(modulo opzionale)*
- Ricevute come notifica nell'app (spec 019): il socio sceglie in Impostazioni, card *Le tue
  ricevute*, se riceverle per email o come notifica sul telefono, con una prova guidata per iPhone e
  Android; l'admin continua a usare "Crea e invia" senza vedere il canale, e se una notifica non
  arriva sceglie se riprovare o mandarla per email *(modulo opzionale)*
- Calendario degli incontri (spec 023): l'istruttore programma i propri slot (giorno, orario o tutto
  il giorno, attività, soci) su una vista Giorno, Settimana e Mese; il socio vede solo i suoi, senza
  gli altri partecipanti; l'admin vede tutti, con un colore unico per istruttore scelto in
  Impostazioni. Niente sovrapposizioni per istruttore né per socio; si modifica fino al giorno prima.
  Notifiche push quando uno slot cambia, e alle 9:00 il riepilogo del giorno per l'istruttore e il
  promemoria per il socio, a scelta nella card *Notifiche* *(modulo opzionale)*
- Resoconto: un istruttore vede gli incontri che ha tenuto, con numero e costo complessivo del periodo filtrato
- Resoconti per l'admin: gli incontri tenuti da un istruttore, filtrabili per periodo e attività, con la
  rendicontazione di quelli già riconosciuti
- Manuale d'uso nella pagina Manuale, con le sole sezioni che riguardano chi la apre: i propri dati
  per il socio, Resoconto e saldi dei voucher per l'istruttore, tutte le pagine e le configurazioni per
  l'admin. Ruolo e privilegio admin si sommano; le pagine dei moduli spenti non vengono descritte, e
  all'admin sono mostrate tutte e tre le modalità di ricarica con quella del club evidenziata
- Pagina Info con le versioni in esecuzione di frontend, backend e authorizer, e la versione del database
  (il numero dell'ultima migrazione applicata), raggiungibile **anche senza
  accesso** (il menu si riduce a Info e Accedi): serve soprattutto quando l'accesso non funziona. Una
  versione che l'ambiente non dichiara compare come "non disponibile"
- Installabile come app sulla schermata Home di Android e iPhone (PWA), con nome, icona e colori del
  club, senza store: avviso quando esce una versione nuova, avviso offline, e la scelta di restare
  collegati sul dispositivo (spec 012)
- Storico per anno (spec 015): Incontri, Resoconti e Ricevute emesse mostrano l'anno in corso
  finché il filtro date è vuoto, e con un intervallo lo seguono in qualsiasi anno; le viste "da fare"
  (Resoconti con i soli da rendicontare, Crea ricevuta) mostrano tutto ciò che resta, di ogni anno; in
  Resoconti e Crea ricevuta i sospesi degli anni precedenti stanno in cima alla lista, dal più vecchio
- Chiusura dell'anno dalla card Anni di Impostazioni: prima la verifica di incontri da rendicontare e
  ricevute da registrare, poi la conferma. Un anno chiuso resta consultabile ma non si modifica più, e
  non si riapre
- Elenchi caricati a blocchi (incontri, movimenti, ricevute, soci, voucher, tesseramenti, account),
  con ricerca e ordinamento applicati dal server, per non scaricare tutto a ogni apertura

