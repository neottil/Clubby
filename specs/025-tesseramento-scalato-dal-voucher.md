# 025 — La quota di tesseramento si scala dal voucher, come un incontro

## Stato

- [ ] Draft
- [x] Approvata (Luca, 2026-12-31)
- [x] In test (utente) — implementata il 2026-12-31
- [ ] Completata

**Versioni**: `backend` 3.6.0 → **3.7.0**, `frontend` 2.20.1 → **2.21.0**
(minor: comportamento nuovo, migrazione 011). L'authorizer non si tocca.

Richiesta di Luca del 2026-12-31, con le risposte alle domande dell'analisi
dello stesso giorno. Branch `feature/spec-025`, creato da `main` (3f74ff1, 024
già unita).

## Problema

Oggi la quota di un rinnovo non passa mai dal voucher, nemmeno per chi ne ha
uno. Lo dice il codice (`tesseramenti.service.ts`, commento in testa: "La quota
non passa dal voucher") e lo dice l'interfaccia (modale di rinnovo: "Non viene
scalata dal voucher"). `rinnovaTesseramento` scrive solo la riga
`tesseramento`, e in `documenti/voci.service.ts` ogni tesseramento è sempre una
voce da registrare in Ricevute.

Un socio con il voucher paga quindi la tessera a parte, con una ricevuta a
parte, mentre i suoi incontri si scalano dal credito. Per l'admin la tessera è
l'eccezione da ricordare. Per il socio il voucher non racconta tutto quello che
ha speso al club.

## Obiettivo

Il tesseramento si comporta come un incontro. Se il socio ha un voucher, la
quota si scala da lì e non va in Ricevute, perché la ricevuta l'ha già avuta la
ricarica. Se non ce l'ha, la quota resta una voce da registrare, e finisce
nella ricevuta insieme agli incontri fra le righe del dettaglio. La quota
proposta resta quella delle Impostazioni, modificabile a ogni rinnovo.

## Fuori perimetro

- **Tesseramenti già registrati**: restano come sono, voci in Ricevute.
  Nessuno scalo retroattivo (Luca, risposta 5).
- **Voucher creato dopo il rinnovo**: il rinnovo non si sposta sul voucher,
  come un incontro registrato quando il socio non aveva un voucher.
- **Scelta "paga a parte"** per chi ha un voucher: non c'è, come per gli
  incontri (Luca, risposta 2). Si potrà aggiungere con un'altra spec.
- **Ricevuta separata per la quota associativa**: non serve (Luca, risposta 8).
- **Rendicontazione**: il tesseramento non ha istruttore e resta fuori dai
  Resoconti.
- **Incontro a costo 0 per un socio con voucher**: oggi risponde 400 ("Un
  addebito deve avere un importo negativo"), e portare a 0 il costo di un
  incontro già scalato viola il vincolo del movimento. È un difetto degli
  incontri, emerso dall'analisi. Il tesseramento a quota 0 lo evita con R4, gli
  incontri restano come sono.

## Requisiti

### Rinnovo

| # | Requisito | Test |
|---|---|---|
| R1 | Un rinnovo (o primo tesseramento) di un socio **con voucher** crea, nella stessa transazione, un movimento di addebito sul voucher: importo uguale a meno la quota confermata, data uguale alla data del rinnovo, collegato al tesseramento. | `tesseramenti-voucher.test.ts` › "rinnovo di un socio con voucher crea l'addebito con quota e data del rinnovo" |
| R2 | L'addebito di R1 si registra anche se porta il saldo sotto zero, o se il saldo è già negativo (come gli incontri, spec 010). | `tesseramenti-voucher.test.ts` › "rinnovo con saldo insufficiente porta il voucher in negativo" |
| R3 | Un rinnovo di un socio **senza voucher** non crea movimenti e resta una voce `tesseramento` da registrare in Ricevute, come oggi. Nella ricevuta compare fra le righe del dettaglio insieme agli incontri dello stesso socio. | `tesseramenti-voucher.test.ts` › "rinnovo senza voucher resta voce da registrare e si emette con un incontro" |
| R4 | Un rinnovo a quota 0 di un socio con voucher non crea movimenti e non compare in Ricevute. | `tesseramenti-voucher.test.ts` › "quota 0 con voucher: nessun movimento e nessuna voce" |
| R5 | Il tesseramento ricorda se è stato pagato dal voucher (`dal_voucher`). La scelta si fa una volta, al rinnovo, e non cambia più. | `tesseramenti-voucher.test.ts` › "dal_voucher fissato al rinnovo, non cambia creando il voucher dopo" |
| R6 | Un tesseramento `dal_voucher` non compare mai fra le voci di Ricevute, né da registrare né emesse, e non blocca la chiusura dell'anno. | `tesseramenti-voucher.test.ts` › "tesseramento dal voucher assente dalle voci e dalla verifica di chiusura" |
| R7 | La descrizione del movimento è "Tesseramento n. NUMERO fino al gg/mm/aaaa", composta in un punto solo e riscritta quando cambiano numero o scadenza. | `tesseramenti-voucher.test.ts` › "descrizione del movimento con numero e scadenza, riallineata dopo la modifica" |

### Modifica ed eliminazione

| # | Requisito | Test |
|---|---|---|
| R8 | L'admin può modificare data del rinnovo, scadenza e quota del **rinnovo più recente** di un socio, solo se l'anno della data attuale e di quella nuova è aperto e se il rinnovo non è in una ricevuta emessa. Altrimenti 409 con il motivo. | `tesseramenti-voucher.test.ts` › "modifica rifiutata con ricevuta emessa, in anno chiuso o su un rinnovo non più recente" |
| R9 | La modifica rispetta le regole del rinnovo: scadenza dopo la data del rinnovo e dopo la scadenza del rinnovo precedente, quota ≥ 0. | `tesseramenti-voucher.test.ts` › "modifica con scadenza prima della precedente → 400" |
| R10 | Se il rinnovo è `dal_voucher`, la modifica aggiorna il movimento nella stessa transazione: importo, data e descrizione. **Il saldo del voucher cambia di conseguenza** (Luca, risposta 4). Quota portata a 0 → il movimento si elimina; da 0 a un importo → il movimento si crea. | `tesseramenti-voucher.test.ts` › "modifica della quota aggiorna il movimento e il saldo, anche da e verso 0" |
| R11 | La correzione del solo numero di tessera resta quella della spec 007: solo sul tesseramento in corso, anche con ricevuta emessa. | `tesseramenti-numero.test.ts` › casi esistenti della correzione (R6 della 007), invariati |
| R12 | L'admin può eliminare il rinnovo più recente alle stesse condizioni di R8. Il movimento collegato si elimina insieme e il saldo torna com'era. | `tesseramenti-voucher.test.ts` › "eliminazione dell'ultimo rinnovo toglie anche il movimento" |
| R13 | Il movimento di un tesseramento non si modifica né si elimina dalla pagina Voucher: segue il tesseramento, come quello di un incontro. | `tesseramenti-voucher.test.ts` › "movimento del tesseramento non modificabile da /api/voucher" |

### Interfaccia e permessi

| # | Requisito | Test |
|---|---|---|
| R14 | Nella modale di rinnovo l'admin vede dove va la quota. Con voucher: "Scalata dal voucher: saldo da X € a Y €". Senza voucher: "Va fra le voci in Ricevute" (solo a modulo Ricevute attivo). Il testo cambia con la quota scritta. | Controllo manuale: Tesseramenti › Rinnova, un socio con voucher e uno senza |
| R15 | Se dopo il rinnovo il saldo sarebbe sotto zero, prima di salvare compare la stessa conferma "Voucher in negativo" degli incontri, con "Registra comunque". | Controllo manuale: rinnovo di un socio con saldo inferiore alla quota |
| R16 | Nello storico dei rinnovi (admin e socio) la colonna Ricevuta mostra "Dal voucher" per i rinnovi `dal_voucher`. | Controllo manuale: storico di un socio con un rinnovo vecchio (ricevuta) e uno nuovo (dal voucher) |
| R17 | Nei movimenti del voucher (admin e socio) il tesseramento compare come addebito con la descrizione di R7, senza il bottone Dettaglio. | Controllo manuale: pagina Voucher › Movimenti, da admin e da socio |
| R18 | Lo storico admin ha i bottoni Modifica ed Elimina solo sul rinnovo più recente e solo quando R8 lo consente. Altrimenti non compaiono. | Controllo manuale: storico con ricevuta emessa, in anno chiuso e modificabile |
| R19 | Modifica ed eliminazione sono solo dell'admin (403 al socio) e solo con il modulo Tesseramento attivo (404 a modulo spento). | `tesseramenti-voucher.test.ts` › "socio che modifica → 403" e `moduli-solo-tesseramento.test.ts` › rotte nuove a 404 col modulo spento |

### Documentazione

| # | Requisito | Test |
|---|---|---|
| R20 | Testi da aggiornare: TesseramentiPage (introduzione e suggerimento sotto la quota), RicevutePage ("quote di tesseramento di chi non ha un voucher"), commenti di `tesseramenti.service.ts` e `voci.service.ts` (`schema.sql` è la baseline e non si tocca), `docs/readme/voucher-tesseramento-ricevute.md`, `docs/readme/funzionalita.md`, `docs/readme/api.md`, `openapi.yaml`, tabella delle rotte in AGENTS.md, Bruno. | Controllo manuale: grep di "non passa dal voucher" e "Non viene scalata" senza risultati |

## Modello dati

Migrazione **011_tesseramento_dal_voucher.sql**, solo aggiunte:

- `tesseramento.dal_voucher BOOLEAN NOT NULL DEFAULT false`. I tesseramenti
  esistenti restano `false`, cioè voci in Ricevute (fuori perimetro).
- `movimento_voucher.tesseramento_id UUID REFERENCES tesseramento(id) ON DELETE
  CASCADE`, nullable, con indice unico parziale `WHERE tesseramento_id IS NOT
  NULL` (al più un movimento per tesseramento, come per gli incontri).
- Vincolo nuovo `movimento_tesseramento_coerente CHECK (tesseramento_id IS NULL
  OR (tipo = 'addebito' AND incontro_id IS NULL))`. Si aggiunge accanto a
  `movimento_tipo_coerente`, che non si tocca.

Perché una colonna `dal_voucher` e non "esiste un movimento": con quota 0 il
movimento non c'è (R4), ma il rinnovo non deve finire in Ricevute.

## API

- `POST /api/tesseramenti`: corpo invariato. In risposta anche `dal_voucher` e,
  se creato, `movimento_id`.
- `GET /api/tesseramenti/{socioId}`: ogni riga porta `dal_voucher` e
  `modificabile` (R8 calcolato dal backend, perché il frontend non sa se c'è
  una ricevuta emessa a modulo Ricevute spento).
- `PATCH /api/tesseramenti/rinnovi/{id}`: oltre a `numero_tessera` accetta
  `data_rinnovo`, `scadenza`, `importo`. Solo `numero_tessera` → regola della
  007 (R11). Con almeno uno degli altri → regole di R8–R10. Admin.
- `DELETE /api/tesseramenti/rinnovi/{id}`: 204, alle condizioni di
  R8. Admin.
- Movimenti del voucher in lettura: `tesseramento_id` accanto a `incontro_id`.
- A modulo Tesseramento spento le rotte nuove rispondono 404 come le altre.

## Interfaccia

- **Tesseramenti (admin)**, modale Rinnova/Tessera: riga di R14 sotto la
  quota, al posto di "Non viene scalata dal voucher". Il saldo viene da
  `GET /api/voucher?socio_id=…` (`saldo_residuo`), come nel form degli
  incontri. Conferma di R15 riusata da `Conferma`.
- **Tesseramenti (admin)**, storico di un socio: Modifica (matita) ed Elimina
  (cestino) sull'ultima riga quando `modificabile`. La modifica riusa
  la modale del rinnovo con i valori della riga.
- **Tesseramenti (socio)** e storico admin: "Dal voucher" nella colonna
  Ricevuta (R16).
- **Voucher**, movimenti: nessun bottone Dettaglio per le righe con
  `tesseramento_id` (R17).
- **Ricevute**: nessuna modifica di codice oltre al testo. I tesseramenti dal
  voucher spariscono dalle voci perché li esclude la query.

## Manuale d'uso

Riletto `sezioni.tsx` per ruolo a fine implementazione:

- admin › `admin-tesseramenti`: nuovo paragrafo su dove va la quota (voucher o
  Ricevute), la conferma Voucher in negativo e il voucher attivato dopo; nuovo
  paragrafo su Modifica il rinnovo ed Elimina il rinnovo, con quando non
  compaiono e il saldo che segue. Tolto "date e quota non si modificano".
- admin › `admin-ricevute`: le quote di tesseramento sono fra le voci solo per
  chi non ha un voucher.
- socio › `il-tuo-voucher`: gli addebiti comprendono le quote del tesseramento,
  il Dettaglio è degli addebiti di un incontro; senza voucher si pagano a parte
  anche la tessera.
- socio › `il-tuo-tesseramento`: la quota si scala dal voucher e sta fra i
  movimenti, senza voucher va nella ricevuta con gli incontri, "Dal voucher"
  nello storico.
- socio › `le-tue-ricevute`: nessuna modifica, resta vero ("una riga senza
  codice non è ancora stata documentata" non riguarda i rinnovi dal voucher,
  che dicono "Dal voucher").
- istruttore: nessuna modifica, non vede i tesseramenti.

## Implementazione

- **Backend**: `tesseramenti.service.ts` (rinnovo con addebito,
  `modificaTesseramento`, `eliminaTesseramento`, `rinnovoModificabile` come
  controllo unico di R8, `allineaAddebito`, `descrizioneAddebito`; la
  correzione del solo numero riallinea la descrizione), handler con PATCH a due
  casi e DELETE, `vouchers.service.ts` (`tesseramento_id` in creazione e
  lettura, `getMovimentoByTesseramentoId`), `voci.service.ts` (`WHERE NOT
  t.dal_voucher`). La chiusura dell'anno usa le stesse voci, quindi R6 non ha
  codice proprio. `modificabile` nello storico guarda la ricevuta anche a
  modulo Ricevute spento.
- **Movimenti**: nessuna rotta per modificarli o eliminarli esisteva già, e il
  POST dei movimenti ignora `tesseramento_id` (whitelist): R13 è un test, non
  codice.
- **Frontend**: `TesseramentiPage` (riga di R14 sotto la quota, conferma di
  R15 con `useConferma`, Modifica ed Elimina nello Storico, `CellaRicevuta` con
  "Dal voucher", Storico largo 640 px per le sei colonne), testi di
  `VouchersPage` e `RicevutePage`, tipi e chiamate in `api/client.ts`.
- **Test**: `tesseramenti-voucher.test.ts` (14 casi); aggiornati al nuovo
  comportamento "il rinnovo non tocca il voucher" (ora "si scala dal voucher")
  in `documenti-tesseramenti.test.ts` e l'emissione di un tesseramento in
  `documenti-emissione.test.ts` (socio senza voucher); rotte nuove a modulo
  spento in `moduli.ts`.
- **Seed**: invariato. I suoi rinnovi sono scritti sul database come quelli di
  prima della 025 (pagati a parte); scritto in `scripts/seed/README.md`.

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Quando si scala | Sempre, se il socio ha un voucher, anche andando in negativo, con conferma | Luca, risposta 1: come gli incontri (spec 010) |
| Pagare a parte con il voucher | Non previsto | Luca, risposta 2: come gli incontri |
| Quota | Proposta dalle Impostazioni, modificabile; l'addebito usa quella confermata | Luca, risposta 3: come per tutte le attività |
| Correzione | Modifica dell'ultimo rinnovo con anno aperto e senza ricevuta; il saldo del voucher cambia | Luca, risposta 4 |
| Eliminazione | Anche l'ultimo rinnovo si elimina, alle stesse condizioni, con il suo movimento | Luca, 2026-12-31 (D1): un rinnovo sul socio sbagliato non si corregge con una modifica |
| Storico | Nessuno scalo retroattivo | Luca, risposta 5 |
| Descrizione del movimento | "Tesseramento n. NUMERO fino al gg/mm/aaaa", senza dettaglio | Luca, risposta 6 |
| Cosa si vede | Riga sul saldo nella modale, "Dal voucher" nello storico | Luca, risposta 7 |
| Ricevute | Nessuna ricevuta per la quota scalata; senza voucher la quota sta nella ricevuta fra le righe del dettaglio | Luca, risposta 8: la ricarica è già documentata |
| Pagato dal voucher | Colonna `dal_voucher` fissata al rinnovo | Copre la quota 0 e il voucher creato dopo senza dedurlo dai movimenti |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Scalare solo con credito sufficiente | Scartata da Luca (risposta 1): gli incontri vanno già in negativo con conferma |
| Spunta "Scala dal voucher" nella modale | Scartata da Luca (risposta 2): gli incontri non ce l'hanno |
| Scalare anche i tesseramenti passati con una migrazione di dati | Scartata da Luca (risposta 5): cambierebbe saldi già visti dai soci e voci già documentate |
| Ricevuta separata per la quota associativa | Scartata da Luca (risposta 8) |
| Dedurre "pagato dal voucher" dall'esistenza del movimento (come gli incontri) | Con quota 0 il movimento non c'è e il rinnovo tornerebbe in Ricevute |

## Rischi e impatti

- **Saldi**: da questa versione ogni rinnovo di chi ha un voucher abbassa il
  saldo. Va detto ai club prima del rilascio. Con `RECHARGE_MODE` percentage o
  map la tessera si paga con credito che vale più di quanto è costato.
- **Chiusura dell'anno** (spec 015): i tesseramenti dal voucher non sono voci,
  quindi non la bloccano. Va provato (R6).
- **Eliminazione del socio**: invariata, un socio con tesseramenti non si
  elimina.
- **Due rinnovi insieme**: il lock sulla riga del socio già presente copre
  anche il movimento, che sta nella stessa transazione.
- **Modulo Ricevute spento**: R14 senza la frase sulle Ricevute.
  `modificabile` lo calcola il backend anche a modulo spento.

## Domande aperte

Nessuna. D1 (eliminazione dell'ultimo rinnovo) chiusa da Luca il 2026-12-31: sì.

## Test dell'utente

Da compilare. Da provare, sul seed:

1. Tesseramenti › Rinnova Moretti (ha un voucher): sotto la quota "Scalata dal
   voucher: saldo da X a Y"; con una quota più alta del saldo, la conferma
   Voucher in negativo; dopo, in Voucher › Movimenti l'addebito "Tesseramento
   n. … fino al …" e in Ricevute nessuna voce nuova.
2. Primo tesseramento di Vitali (senza voucher): "la quota va fra le voci in
   Ricevute"; in Ricevute la quota con i suoi incontri, nella stessa ricevuta.
3. Storico di Moretti: Modifica il rinnovo (quota, poi 0, poi di nuovo un
   importo) e il saldo che segue; Elimina il rinnovo e la quota che torna.
4. Storico di un rinnovo con ricevuta o di un anno chiuso (Conti): niente
   Modifica né Elimina.
5. Da socio (Moretti): "Dal voucher" nella pagina Tesseramenti e l'addebito
   fra i movimenti.

## Verifica

Da compilare dopo il test dell'utente. Fatto prima di consegnare, nel
container: suite API completa, 383 su 385 verdi; i 2 rossi erano i test del
vecchio comportamento, aggiornati e rilanciati verdi con i loro file (47/47); build e lint del frontend senza errori (16 warning già
presenti); build del backend; migrazioni da zero con la 011 (docker compose);
prova nel browser sul seed, da admin e da socio, su computer e telefono.
