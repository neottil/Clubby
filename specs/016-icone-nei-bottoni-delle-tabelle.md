# 016 — Icone al posto del testo nei bottoni delle tabelle

## Stato

- [ ] Draft
- [x] Approvata (Luca, 2026-11-29)
- [x] In test (utente)
- [x] Completata

**Versioni**: `frontend 2.16.0`. Backend e authorizer non si toccano.

## Problema

Le colonne Azioni delle tabelle mettono in fila due, tre, a volte quattro
bottoni a testo su ogni riga ("Modifica", "Elimina", "Azzera password",
"Nascondi movimenti"). Su schermo stretto la colonna si allarga, i bottoni
vanno a capo e la tabella scorre di lato; anche su desktop la riga si legge
male, perché le azioni occupano più spazio dei dati. Le stesse azioni hanno
sempre lo stesso nome, ma non uno stesso segno che si riconosca a colpo
d'occhio.

Nel frontend non c'è una libreria di icone: ci sono solo tre SVG disegnati a
mano (l'occhio della password in `PasswordInput.tsx`, la lente del dettaglio
incontro in `VouchersPage.tsx`, l'icona Condividi di Safari in
`AvvisiApp.tsx`).

## Obiettivo

Ogni bottone che sta in una cella di tabella, più i due della card "Il tuo
voucher", la × delle righe della ricevuta libera, Azzera date e Carica altri,
diventa un bottone a icona sola, con la stessa icona per la stessa
azione in tutta l'app e un'etichetta accessibile che dice l'azione per esteso.
Il comportamento dei bottoni non cambia.

Dopo la prima prova (29/11/2026, sera) il perimetro si allarga ai form e alle
modali: Annulla e Salva diventano X e spunta, Aggiungi diventa il più, le
modali di sola lettura si chiudono con una X in alto a destra, Esci nel menu
diventa un'icona, e tutte le conferme passano dal `confirm()` del browser a
una modale dell'app (R20–R25).

## Fuori perimetro

- **Bottoni di form e modali che dicono un'azione precisa** (Indietro, Genera
  anteprima, Conferma ed emetti, Conferma rinnovo, Collega, Salva gruppo,
  Chiudi il {anno}, Ho preso nota, Apri l'anteprima in PDF): restano a testo.
- **Azioni principali di pagina** (+ Nuovo incontro, + Nuovo socio, + Nuovo
  voucher, Emetti ricevuta, Ricevuta libera, Rendiconta): restano a testo.
- **Menu, avvisi, accesso** (Installa l'app, Aggiorna, Accedi, Registrati,
  Salva la nuova password, Esci del cambio password, occhio della password, ×
  dei messaggi): restano come sono. Esci del menu invece cambia (R23). L'occhio della password e
  l'icona Condividi restano gli SVG disegnati a mano.
- **Il codice della ricevuta** nella colonna Ricevuta (es. `2026/12`) resta
  testo: dice *quale* ricevuta si apre, cosa che un'icona non direbbe (lo
  spiega già il commento in `ApriRicevuta.tsx`).
- **Intestazioni ordinabili, schede, card collassabili**: non hanno testo da
  sostituire.

L'inventario completo dei 90 bottoni del frontend, con quelli esclusi, è nel
documento di analisi del 29/11/2026. Il confronto visivo oggi/con icona dei 30
bottoni che cambiano è nella pagina "Bottoni nelle tabelle di Clubby"
(https://claude.ai/artifact/PgjRopNQif41gzpDbLUVse).

## Requisiti

| # | Requisito | Test |
|---|---|---|
| R1 | Le icone vengono da **lucide-react**, unica nuova dipendenza del frontend, importate una per una (`import { Pencil } from 'lucide-react'`), mai l'intero pacchetto | Controllo manuale: `frontend/package.json` ha `lucide-react` fra le `dependencies`; `grep -rn "from 'lucide-react'" frontend/src` mostra solo import con nome |
| R2 | Un nuovo stile `btnIcona` in `frontend/src/styles/ui.ts`: quadrato 40×40 px (come il `minHeight` di oggi), sfondo e colore di `btnSmall`, icona di 18 px; si combina con `btnDanger` e con lo stile primario come i bottoni di oggi | Controllo manuale: in Soci, la colonna Azioni mostra matita e cestino come quadrati da 40 px, il cestino rosso |
| R3 | Ogni bottone a icona ha `aria-label` e `title` con l'azione per esteso e, dove la riga ha un nome, il nome della riga (es. "Modifica Anna Conti"); l'icona ha `aria-hidden` | Controllo manuale: passando il mouse sulla matita di un socio compare "Modifica {nome}"; con gli strumenti del browser il bottone ha lo stesso `aria-label` |
| R4 | Incontri e Resoconti: Visualizza (nota) → Eye, Modifica → Pencil, Elimina → Trash2 rosso | Controllo manuale in Incontri e in Resoconti, da admin: le tre icone compaiono dove c'erano i bottoni e aprono nota, form ed eliminazione con conferma come prima |
| R5 | Soci: Modifica → Pencil, Elimina → Trash2 rosso | Controllo manuale in Soci: matita apre il form, cestino chiede conferma ed elimina come prima |
| R6 | Tesseramenti: Tessera (mai tesserato) e Rinnova → IdCard, la stessa icona: l'etichetta dice quale dei due è; Storico → History, spento se non ci sono rinnovi | Controllo manuale in Tesseramenti: entrambi mostrano la tessera, e il suggerimento dice Primo tesseramento o Rinnova; Storico è spento su chi non ha rinnovi |
| R7 | Tesseramenti, finestra Storico: Correggi → Pencil, Aggiungi (numero mancante) → Plus, Salva → Check, Annulla → X | Controllo manuale: sul tesseramento in corso, matita (o più) apre la correzione; spunta salva, X annulla |
| R8 | Voucher, elenco admin e card "Il tuo voucher": Movimenti → List, Nascondi movimenti → ChevronUp, con `aria-expanded` come oggi; Ricarica → HandCoins, la mano con le monete (solo admin, come oggi) | Controllo manuale in Voucher, da admin con un voucher proprio: nella card e in una riga dell'elenco la lista apre i movimenti e diventa freccia in su; la mano con le monete apre la ricarica. Da socio non admin la card mostra solo la lista |
| R9 | Voucher, tabella dei movimenti: la lente disegnata a mano del dettaglio incontro diventa Eye, e `IconLente` sparisce | Controllo manuale: nei movimenti di un voucher con addebiti, l'occhio apre il dettaglio dell'incontro; `grep -rn IconLente frontend/src` non trova niente |
| R10 | Impostazioni, Attività: Modifica → Pencil; Salva e Annulla in riga → Check e X; Disattiva → Lock rosso, Riattiva → LockOpen grigio (il `title` tiene anche la spiegazione di oggi); Elimina → Trash2 rosso | Controllo manuale in Impostazioni › Attività: le icone fanno ciò che facevano i bottoni, il lucchetto disattiva e il lucchetto aperto riattiva |
| R11 | Impostazioni, Account: Collega socio → Link (colorato quando il collegamento è possibile, spento altrimenti, come oggi); Scollega → Unlink; Azzera password → KeyRound; Disattiva → Lock rosso, Riattiva → LockOpen | Controllo manuale in Impostazioni › Account: ogni icona apre la stessa conferma di prima; il lucchetto rosso blocca l'account |
| R12 | Impostazioni, Tagli di ricarica: − → X, + → Plus (primario), nello stesso quadrato di oggi | Controllo manuale in Impostazioni con ricarica a tagli: X toglie un taglio, + aggiunge quello nuovo |
| R13 | Impostazioni, Anni: Chiudi l'anno → Lock, che apre la verifica di chiusura come oggi | Controllo manuale: il lucchetto su un anno aperto avvia la verifica, e la chiusura chiede ancora conferma |
| R14 | Ricevuta libera: la × che toglie una riga diventa X, spenta quando resta una riga sola, con `title` "Serve almeno una riga" come oggi | Controllo manuale in Ricevute › Ricevuta libera: con due righe la X ne toglie una; con una riga sola la X è spenta e il suggerimento lo spiega |
| R15 | Filtro date (Incontri, Resoconti, Ricevute): Azzera date → CalendarX, che compare solo con da/a impostati come oggi | Controllo manuale in Incontri: impostata una data compare il calendario barrato, che svuota da/a e riporta all'anno in corso |
| R16 | Carica altri (piede degli elenchi a blocchi) → ChevronsDown accanto al contatore; durante il caricamento diventa LoaderCircle che gira, ferma con `prefers-reduced-motion`, con `aria-busy` e bottone spento | Controllo manuale in Soci o Incontri con più righe del primo blocco: la doppia freccia carica il blocco successivo, la rotellina compare finché arriva |
| R17 | Nessun comportamento cambia: stessi handler, stesse condizioni di `disabled`, stesse conferme, stessi ruoli che vedono ciascun bottone | Controllo manuale: le prove da R4 a R16, da admin e da socio |
| R18 | Il manuale d'uso (`frontend/src/manuale/sezioni.tsx`) dove nomina questi pulsanti mostra l'icona accanto al nome dell'azione (es. "la matita, **Modifica**") | Controllo manuale nella pagina Manuale, da admin e da socio: ogni pulsante citato ha la sua icona e nessuno è descritto solo con un testo che non si vede più |
| R19 | `npm run build` e `npm run lint` del frontend passano | `npm run build` e `npm run lint` in `frontend/` |
| R20 | Le modali di sola lettura (nota dell'incontro, storico tesseramento, dettaglio incontro dai movimenti, chiusura dell'anno bloccata) non hanno più Chiudi in fondo: si chiudono con una X in alto a destra, oltre che con Esc e con il clic fuori come prima | Controllo manuale: aperta la nota di un incontro, la X in alto a destra la chiude; in fondo non c'è nessun bottone |
| R21 | In form e modali Annulla → X e Salva → Check primario, che durante il salvataggio diventa la rotellina: form di incontro, socio, voucher, ricarica; rinnovo (solo Annulla); collegamento account (Annulla diventa la X in alto a destra, in fondo resta solo Collega); ricevuta e ricevuta libera (solo Annulla); chiusura dell'anno (solo Annulla); Impostazioni: percentuale di ricarica, quota di tesseramento, testi della ricevuta. In Impostazioni › Attività, Aggiungi → Plus primario. Nella ricevuta libera, + Aggiungi riga → Plus (spento a 50 righe) | Controllo manuale: nel form di un socio la spunta salva (rotellina durante il salvataggio) e la X chiude senza salvare; in Impostazioni le tre spunte salvano e il più aggiunge un'attività; nella ricevuta libera il più aggiunge una riga |
| R22 | Eliminazione di socio, incontro e attività e scollegamento di un account chiedono conferma in una modale dell'app (`components/Conferma.tsx`) con la X in alto a destra per annullare e, in fondo, il solo bottone a testo (Elimina, Scollega, in rosso), al posto del `confirm()` del browser; durante l'operazione i bottoni si spengono | Controllo manuale: il cestino di un socio apre la modale "Elimina socio" con il nome; X la chiude senza eliminare, Elimina elimina. Lo stesso per incontro, attività e Scollega |
| R23 | Nel menu, Esci → LogOut a icona, sulla stessa riga dell'email con cui si è entrati | Controllo manuale: aperto il menu, accanto all'email c'è l'icona di uscita, che chiude la sessione |
| R24 | Il manuale mostra l'icona di Esci e la tessera sola per Rinnova | Controllo manuale nella pagina Manuale |
| R25 | Anche le altre conferme passano alla modale `Conferma`, e nel frontend non resta nessun `confirm()`: voucher in negativo (incontro singolo e di gruppo, bottone "Registra comunque"), togli dal gruppo ("Togli"), disattiva/riattiva account, cambio di ruolo, concedi/togli amministratore, azzera password. Bottone rosso per ciò che toglie o blocca (Disattiva, Togli, Azzera, Registra comunque), nel colore principale per ciò che concede o ripristina (Riattiva, Cambia ruolo, Concedi). Annullando, la tendina del ruolo e la casella admin restano come prima | Controllo manuale: un incontro che manda il voucher sotto zero apre la modale "Voucher in negativo"; X non registra, Registra comunque registra. In Impostazioni › Account, cambiando il ruolo si apre "Cambia ruolo" e con la X la tendina torna al ruolo di prima |
| R26 | Nelle tabelle i bottoni a icona non hanno sfondo: si vede solo l'icona, grigia, rossa per le azioni distruttive (cestino, lucchetto di Disattiva) e nel colore principale per quelle evidenziate (più dei tagli di ricarica). Uno sfondo leggero compare al passaggio del mouse e un contorno al focus da tastiera; l'area cliccabile resta di 40px. Fuori dalle tabelle (form, modali, card, filtri, menu) i bottoni a icona restano con lo sfondo grigio o nel colore principale. Lo decide `TableScroll`, che avvolge tutte le tabelle, tramite `components/contestoTabella.ts`. I bottoni a testo non cambiano | Controllo manuale: nell'elenco soci matita e cestino sono icone senza riquadro, e passandoci sopra compare lo sfondo; nel form del socio X e spunta hanno ancora il riquadro |

Chi è coinvolto: l'admin in tutte le pagine; il socio in Voucher (card "Il tuo
voucher", lista dei movimenti), in Incontri (Visualizza nota, Azzera date) e in
ogni elenco con Carica altri.

## Modello dati

Nessuna variazione di schema.

## API

Nessuna variazione: il backend non si tocca.

## Interfaccia

Le pagine e le icone sono quelle dei requisiti da R4 a R16: in tutto 30 bottoni
nel codice, tutti a icona sola. Il confronto visivo fra i bottoni di oggi e
quelli a icona, con l'etichetta di ciascuno, è nella pagina "Bottoni nelle
tabelle di Clubby" (https://claude.ai/artifact/PgjRopNQif41gzpDbLUVse).

I bottoni a icona sono quadrati da 40 px. Su schermo stretto le colonne Azioni
restano su una riga: due o tre quadrati invece di due o tre parole.

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Perimetro | I bottoni nelle celle delle tabelle, più Movimenti e Ricarica della card "Il tuo voucher", la × delle righe della ricevuta libera, Azzera date e Carica altri | Scelta di Luca: sono quelli ripetuti su ogni riga o accanto agli elenchi; la card è inclusa perché ha le stesse due azioni dell'elenco admin, che altrimenti avrebbero due aspetti nella stessa pagina |
| Libreria | lucide-react | Tratto uniforme e simile agli SVG fatti a mano di oggi; ha tutte le icone che servono; si importano solo quelle usate |
| Icona sola o con testo | Icona sola per tutti i 30, anche Rinnova e Chiudi l'anno | Scelta di Luca. Il testo resta nel `title` e nell'`aria-label` |
| Ricarica | HandCoins, la mano con le monete | Scelta di Luca dopo la prima prova, al posto della batteria in carica |
| Tessera e Rinnova | Stessa icona, IdCard | Scelta di Luca dopo la prima prova: il flusso è lo stesso, e l'etichetta dice quale dei due è |
| Disattiva/Riattiva attività | Lock / LockOpen, come per gli account | Scelta di Luca: lo stesso gesto (togliere qualcosa dall'uso senza cancellarlo) ha lo stesso segno |
| Eliminazioni a icona sola | Sì, cestino rosso | Tutte chiedono conferma; per socio, incontro e attività la conferma è la modale `Conferma` (R22) |
| Chiusura delle modali | X in alto a destra solo nelle modali di sola lettura | Scelta di Luca. Nelle modali con un form la X è già Annulla, in fondo accanto alla spunta: una seconda X in alto sarebbe un doppione |
| Bottone di conferma nella modale Conferma | A testo e rosso | Dice che cosa succede e accanto alla X di Annulla non deve sembrare un'altra icona |
| Colori dei lucchetti | Disattiva rosso, Riattiva grigio, sia per attività sia per account | Scelta di Luca |
| Dimensione | 40×40 px | È il `minHeight` attuale dei bottoni, bersaglio tattile adeguato su telefono |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Icone disegnate a mano come SVG inline | Servirebbero 20 icone da disegnare e mantenere coerenti; con tre già fatte a mano il tratto diverge |
| Altre librerie (react-icons, Heroicons, Material Icons) | Basta una libreria; react-icons mescola stili diversi, Heroicons non ha salvadanaio, batteria né tessera, Material pesa di più e ha un tratto pieno diverso dagli SVG di oggi |
| Salvadanaio (PiggyBank) per Ricarica | Fa pensare al risparmio più che a un credito da spendere |
| Euro nel bollino (BadgeEuro) per Ricarica | Si confonde con importi e ricevute |
| Buono con il più (TicketPlus) e portafoglio per Ricarica | Proposte e scartate da Luca |
| Batteria in carica (BatteryCharging) per Ricarica | Implementata e cambiata dopo la prima prova: Luca preferisce la mano con le monete |
| Archivio (Archive / ArchiveRestore) per Disattiva/Riattiva attività | Scartata da Luca: meglio lo stesso lucchetto degli account |
| Icona più testo per Tessera/Rinnova e per Chiudi l'anno | Proposta e scartata da Luca: anche queste icona sola |
| Rinnova come tessera più frecce in cerchio (IdCard + RefreshCw) | Implementata e tolta dopo la prima prova: Luca preferisce la sola tessera |
| X in alto a destra in tutte le modali | Nelle modali con un form farebbe il doppione con la X di Annulla |

## Rischi e impatti

- **Riconoscibilità**: chi non ha mai usato l'app deve imparare le icone. Su
  telefono il `title` non si vede. Mitigazione: icone di uso comune, la stessa
  icona per la stessa azione ovunque, e il manuale che le mostra (R18).
- **Il lucchetto ha due usi** (disattivare attività o account, chiudere un
  anno). Stanno in card diverse di Impostazioni e la chiusura dell'anno passa
  comunque dalla verifica e da una conferma.
- **Manuale**: nomina i pulsanti per testo in più punti (Voucher, Incontri,
  Soci, Tesseramenti, Impostazioni); senza R18 descriverebbe pulsanti che non
  si vedono più; vale anche per Azzera date e Carica altri.
- **Dipendenza dalla 015**: la card Anni (R13) nasce con la spec 015. Per
  questo `feature/spec-016` parte da `feature/spec-015` (commit 910fcd1) e non
  da `main`, scelta di Luca del 29/11/2026: la 016 va in `main` dopo la 015.
- **Bundle**: lucide-react aggiunge solo le icone importate, pochi KB.

## Implementazione

- `components/BottoneIcona.tsx`: il bottone a sola icona, con `aria-label`,
  `title`, varianti `pericolo` e `primario`, seconda icona facoltativa (Rinnova)
  e stato `inCorso` (rotellina che gira, `aria-busy`).
- `styles/ui.ts`: `btnIcona` e `btnIconaPrimario`; `index.css`: l'animazione
  `icona-gira`, ferma con `prefers-reduced-motion`.
- I 30 bottoni in `ElencoIncontri`, `SociPage`, `TesseramentiPage`,
  `VouchersPage` (sparisce `IconLente`), `ImpostazioniPage`, `CardAnni`,
  `RicevutePage`, `DateRangeFilter`, `CaricaAltri`.
- `manuale/Pulsante.tsx` e `manuale/sezioni.tsx`: nel manuale ogni pulsante
  citato ha la sua icona accanto al nome.
- `lucide-react` 1.73.0 fra le dipendenze del frontend.
- Dopo la prima prova: `Modal` ha la prop `conChiudi` (X in alto a destra);
  `components/Conferma.tsx` è l'unica modale di conferma e `hooks/useConferma.ts` ne tiene lo stato: la pagina passa a `chiedi` una richiesta con titolo, paragrafi, verbo, colore e l'azione da eseguire, e monta `<Conferma stato={conferma} />` una volta sola. Le dieci conferme dell'app (R22, R25) la usano tutte; per il voucher in negativo la modale si chiude subito e l'avanzamento resta sul form o sul riquadro del gruppo; Annulla, Salva e Aggiungi
  di form e modali usano `BottoneIcona`; Esci del menu in `Layout.tsx`.

Controlli fatti: `tsc -b` e `npm run build` del frontend passano; `npm run lint`
non dà errori (restano i 13 avvisi `react-hooks/exhaustive-deps` già presenti,
nessuno nelle righe toccate). Il backend non cambia, quindi la suite API non
serve.

## Test dell'utente

Da compilare dopo le prove di Luca (controlli manuali da R2 a R18).

## Verifica

Da compilare dopo il test dell'utente.
