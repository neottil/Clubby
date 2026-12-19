# 022 — Accessibilità, form e uso da telefono

## Stato

- [ ] Draft
- [x] Approvata (Luca, 2026-12-13)
- [x] In test (utente)
- [x] Completata (Luca, 2026-12-17)

**Versioni**: frontend 2.19.2 → **2.20.0** (minor, uno solo per 021 e 022:
cambiano il comportamento di modali, menu e form e la lettura degli importi).
La 022 non tocca backend e authorizer (il backend 3.5.0 è della 021).
Il bump non era arrivato in main (frontend ancora 2.19.2): il 2.20.0 arriva
con la 023, che lo porta già e lo conta per entrambe.

## Problema

Una revisione del frontend con le linee guida *modern web guidance* (12
dicembre 2026) ha trovato difetti che chi usa l'app tutti i giorni incontra
senza saperli nominare. Quasi tutti stanno in componenti o stili condivisi,
quindi ciascuno si ripete in molte pagine. Luca ha chiesto (13/12) di
risolverli tutti in questa spec invece che in spec separate.

### Telefono

1. **Su iPhone la pagina si ingrandisce quando si tocca un campo.** Safari per
   iOS ingrandisce la pagina sul campo che riceve il focus se il testo del campo
   è più piccolo di 16 px, e non la rimpicciolisce più quando si esce. In Clubby
   il testo dei campi è a 14 px (`styles/ui.ts`: `input`, `select`,
   `selectPieno`, `textarea`, `filterInput`; `SearchSelect`) o a 15 px
   (`LoginPage`, `PasswordInput`): succede a ogni campo, anche nell'app
   installata (spec 012).
2. **Altezze in `100vh`.** Su Safari per iOS `100vh` è l'altezza a barre del
   browser nascoste: con le barre visibili il fondo di una modale alta, dove
   stanno i bottoni, finisce sotto la barra degli strumenti (`Modal.tsx`,
   `Layout.tsx`, `LoginPage`, `InfoPage`, `CambioPasswordPage`).
3. **Importi in `type="number"`.** 14 campi di importo (più la percentuale di
   ricarica e la porta SMTP) usano `type="number"`: la rotella del mouse sopra
   un campo col focus può cambiare la cifra senza che ce ne si accorga, e sul
   telefono la tastiera non è quella decimale con la virgola. Gli importi si
   leggono con `parseFloat`/`Number`, che con la virgola ("12,50") restituiscono
   12 o `NaN`.

### Tastiera e lettori di schermo

4. **Le modali non bloccano davvero la pagina.** `components/Modal.tsx` (17
   punti d'uso, compresa `Conferma`) è un `<div role="dialog">` sopra un velo.
   Con il Tab il focus esce dalla modale e finisce sui bottoni della pagina
   sotto; un lettore di schermo legge anche la pagina dietro; alla chiusura il
   focus non torna sul bottone che l'aveva aperta; scorrendo sul velo si fa
   scorrere la pagina dietro.
5. **Socio e Attività non si scelgono da tastiera.** `SearchSelect` (dietro
   `SocioSelect` e `ActivitySelect`) si sceglie solo col mouse o col dito
   (`onMouseDown`): frecce e Invio non fanno niente.
6. **Etichette scollegate dal campo.** Dieci etichette non sono legate al loro
   campo (`<label>` senza `htmlFor`): in `ElencoIncontri` Socio, Data,
   Attività, Costo, Note; in `VouchersPage` Socio; in `ImpostazioniPage` Nome,
   Costo proposto, Socio; in `SociPage` tutti i campi del form. I quattro campi
   di ricerca sopra gli elenchi (Soci, Incontri, Voucher, Tesseramenti) hanno
   solo il testo segnaposto, che sparisce appena si scrive.
7. **Menu che non si chiudono con Esc.** Il menu principale (`Layout.tsx`) e il
   menu di "Crea e invia / Crea" (`BottoneConMenu.tsx`) si chiudono solo
   cliccando fuori. Il secondo si dichiara `role="menu"` ma non risponde alle
   frecce. Nel menu principale la pagina corrente è segnata solo dal colore,
   senza `aria-current`, e il `<nav>` non ha un nome.
8. **Titoli.** Il titolo della scheda del browser è sempre il nome del club
   (`main.tsx`), quindi pagine diverse non si distinguono e un lettore di
   schermo non annuncia il cambio di pagina. Il titolo di ogni pagina è un
   `<h2>` e manca un `<h1>`; le modali hanno il titolo in `<h3>`.
9. **Focus invisibile sul pannello delle schede.** In `Tabs.tsx` il pannello si
   raggiunge col Tab ma ha `outline: 'none'`.
10. **I messaggi di errore spariscono da soli.** `Avviso.tsx` chiude dopo 20
    secondi anche gli errori.

### Form

11. **Solo login, registrazione e cambio password sono `<form>`.** Gli altri
    blocchi che raccolgono dati (socio, incontro, voucher, ricarica,
    tesseramento, ricevuta, ricevuta libera, invio per email, impostazioni,
    casella SMTP) sono `<div>` con un bottone Salva: Invio non salva, il tasto
    "Vai" della tastiera del telefono non fa niente. I campi obbligatori non
    sono dichiarati (`required`), gli errori non sono legati al campo
    (`aria-invalid`, `aria-describedby`) e dopo un errore il focus resta dove
    era. Diversi bottoni Salva sono spenti finché un campo non è valido (quota,
    percentuale, taglio, quota di rinnovo), cosa che la pagina di login evita
    già di proposito: un bottone spento non dice che cosa manca.

### Supporto dei browser

12. Nel progetto non c'è una regola su quali funzioni del browser si possono
    usare. Le linee guida distinguono *Baseline widely available* (in tutti i
    browser principali da almeno 30 mesi) e *newly available* (da poco: per
    esempio `popover`, che su iPhone c'è solo da iOS 18.3). Senza una regola
    ogni spec rifà la stessa discussione.

## Obiettivo

Sul telefono i campi non ingrandiscono più la pagina e gli importi si scrivono
con la virgola; da tastiera o con un lettore di schermo si fa tutto quello che
si fa col mouse; ogni form si invia con Invio e dice accanto al campo che cosa
manca.

## Fuori perimetro

- **Caricamento delle pagine a pezzi** (`React.lazy` per rotta): vedi
  Alternative scartate.
- **`popover`, anchor positioning, invoker commands, container queries**: sono
  *newly available*; la regola di R31 li esclude finché non diventano *widely
  available* (popover: luglio 2027).
- **Contrasto dei colori oltre ai default del tema.** Luca ha deciso (13/12)
  di non correggere il contrasto con codice (niente correzione automatica dei
  colori dei club, grigi e bordi dei campi invariati). Cambiano solo i
  **default** del tema (R33); ogni club regola i propri colori con le Variables
  `THEME_*` (`VITE_THEME_*` in locale), come descritto in
  `docs/readme/variabili-e-secret.md`. Se si vuole tenere il corallo chiaro del
  logo: `THEME_PRIMARY="#FF6B4A"` con `THEME_PRIMARY_TEXT="#2E2A26"` (5,1:1 sui
  bottoni), ma link, scheda attiva e icone primarie restano a 2,8:1.
- **Tema scuro** e **modalità a contrasto forzato** oltre a quanto già fa il
  browser.
- **Il contenuto dei PDF delle ricevute**: non è interfaccia web.
- **Backend**: nessuna validazione nuova lato server; i controlli lato client
  restano un aiuto, quello che conta è il server.

## Requisiti

### Telefono

| # | Requisito | Test |
|---|---|---|
| R1 | Il testo di ogni campo (`input`, `select`, `textarea`, compresi ricerca, `SearchSelect` e password) è di almeno **16 px**, a partire dagli stili condivisi di `styles/ui.ts` | Controllo manuale su iPhone (Safari e app installata): toccando Cerca in Soci, Socio nel form incontro, Importo nella ricarica ed Email al login la pagina non si ingrandisce |
| R2 | `TesseramentiPage` e `CardEmailRicevute` usano gli stili condivisi `ui.input`, `ui.filterInput` e `ui.selectPieno` invece delle loro copie locali (AGENTS.md: "una copia locale di uno stile condiviso è un difetto") | Controllo del codice: nessuno stile di campo ridefinito in quei due file; Controllo manuale: i campi di Tesseramenti hanno lo stesso aspetto di quelli di Soci |
| R3 | Le altezze legate alla finestra usano `dvh` invece di `vh` (`Modal`, `Layout`, `LoginPage`, `InfoPage`, `CambioPasswordPage`) | Controllo manuale su iPhone, Safari con le barre visibili: nell'anteprima di una ricevuta i bottoni in fondo alla modale sono sopra la barra degli strumenti |
| R4 | Ogni campo di importo è `type="text"` con `inputMode="decimal"`: accetta virgola o punto come separatore dei decimali e al più due decimali. Vale per costo dell'incontro, saldo importato, ricarica (pagato e valore), quota di tesseramento, quota di rinnovo, tagli (importo e valore), costo proposto dell'attività, importi delle righe della ricevuta | Controllo manuale: nel form incontro scrivere "12,50", salvare, l'incontro costa € 12,50; scrivere "12.5", salvare, costa € 12,50; sul telefono il campo apre la tastiera numerica con la virgola |
| R5 | Gli importi si leggono con una sola funzione condivisa in `utils/formato.ts` (es. `leggiImporto`) che restituisce il numero o `null`; nessuna pagina usa più `parseFloat`/`Number` su un importo scritto dall'utente | Controllo del codice: nelle pagine `parseFloat` non compare su importi; Controllo manuale: "12,505" e "abc" nel costo danno l'errore di R26 accanto al campo |
| R6 | Un importo già salvato, riaperto in modifica, si mostra con la virgola ("12,50") | Controllo manuale: modificare un incontro da € 12,50, il campo Costo mostra "12,50" |
| R7 | La percentuale di ricarica è `type="text"` `inputMode="decimal"` (virgola ammessa, da 0 a 100); la porta SMTP è `type="text"` `inputMode="numeric"` (da 1 a 65535) | Controllo manuale: in Impostazioni scrivere "7,5" come percentuale, salvare, rileggere "7,5"; scrivere "abc" come porta, Salva mostra l'errore accanto al campo |

### Modali

| # | Requisito | Test |
|---|---|---|
| R8 | `Modal` è un `<dialog>` aperto con `showModal()`: con la modale aperta il Tab gira solo fra i suoi controlli, e la pagina dietro non si usa né si legge con un lettore di schermo | Controllo manuale: aprire Nuovo tesseramento, premere Tab più volte, il focus non esce mai dalla modale; con VoiceOver non si legge la pagina dietro |
| R9 | Alla chiusura di una modale (X, Esc, clic fuori, salvataggio) il focus torna sul bottone che l'aveva aperta | Controllo manuale: da tastiera aprire la nota di un incontro con l'icona, chiuderla con Esc, il focus è di nuovo su quell'icona |
| R10 | Esc e clic sul velo chiudono la modale come oggi, chiamando `onClose`; la `Conferma` resta aperta finché l'azione è in corso, come oggi | Controllo manuale: Esc e clic fuori chiudono la modale della ricevuta; in Elimina socio, durante "Attendi..." né Esc né clic fuori la chiudono |
| R11 | Con una modale aperta la pagina dietro non scorre, né con la rotella né col dito sul velo | Controllo manuale: in una pagina lunga aprire una modale e scorrere sul velo; la pagina dietro resta ferma |
| R12 | Il campo che oggi riceve il focus all'apertura di una modale (`autoFocus` in `InvioRicevute` e `RicevutePage`) lo riceve ancora; nelle altre modali il focus va al primo controllo; nella `Conferma` va alla X (l'azione sicura) | Controllo manuale: aprire Emetti ricevuta da Voci da registrare, il cursore è in Causale; aprire Elimina socio, il focus è sulla X |
| R13 | Il titolo della modale è un `<h1>` (un `<dialog>` è una finestra a sé) e dà il nome al dialogo (`aria-labelledby`); velo, ombra, dimensioni e aspetto del titolo restano quelli di oggi | Controllo manuale: confronto a vista di Nuovo tesseramento e di una Conferma prima e dopo; con VoiceOver all'apertura si sente il titolo |

### Tastiera, nomi e titoli

| # | Requisito | Test |
|---|---|---|
| R14 | In `SearchSelect`, con l'elenco aperto, le frecce su e giù spostano l'opzione evidenziata, Invio la sceglie, Esc chiude l'elenco lasciando il valore di prima; il campo dichiara l'opzione evidenziata (`aria-activedescendant`) e l'elenco (`aria-controls`) | Controllo manuale: nel form incontro, da tastiera, scrivere "ma", scegliere il secondo socio con freccia giù e Invio; Esc a elenco aperto non cambia il socio |
| R15 | Ogni etichetta di campo è legata al suo campo (`htmlFor` e `id`, anche per `SearchSelect`): le dieci elencate al punto 6 del Problema e ogni campo toccato da R23 | Controllo manuale: toccando l'etichetta Costo (€) nel form incontro il cursore va nel campo; con VoiceOver il campo Socio si annuncia "Socio" |
| R16 | I filtri sopra gli elenchi stanno in un elemento `<search>`; i campi di ricerca di Soci, Incontri, Voucher e Tesseramenti hanno un nome accessibile (`aria-label`, es. "Cerca soci") e non correggono il testo (`autoCorrect` e `autoCapitalize` spenti, `spellCheck={false}`) | Controllo manuale: con VoiceOver il campo di ricerca di Soci si annuncia "Cerca soci" anche con del testo scritto; su iPhone scrivendo un cognome non compare la correzione automatica |
| R17 | Il menu principale si chiude con Esc e il focus torna sul bottone del menu; il `<nav>` ha un nome ("Menu principale"); la voce della pagina corrente ha `aria-current="page"` ed è riconoscibile anche senza colore (es. grassetto o segno a lato) | Controllo manuale: aprire il menu da tastiera, Esc, il focus è sul bottone del menu; con VoiceOver la voce Voucher, stando in Voucher, si annuncia "pagina corrente"; in scala di grigi si vede quale voce è attiva |
| R18 | Il menu di "Crea e invia / Crea" si chiude con Esc (focus sulla freccia) e con Tab; aperto da tastiera mette il focus sulla voce scelta; frecce su e giù, Home e Fine passano fra le voci saltando quelle spente | Controllo manuale: nell'anteprima di una ricevuta, Tab fino alla freccia, Invio, freccia giù, Invio: l'azione cambia; riaprire e premere Esc, il focus è sulla freccia |
| R19 | Il titolo della scheda del browser è "*Pagina* · *nome del club*" (es. "Voucher · Destini Incrociati ASD"), aggiornato a ogni cambio di pagina; al login resta il solo nome del club | Controllo manuale: passando da Voucher a Soci il titolo della scheda cambia |
| R20 | Ogni pagina ha un solo `<h1>`, il suo titolo (oggi `<h2>`); i titoli delle sezioni scalano di un livello (`<h3>` → `<h2>`, `<h4>` → `<h3>`) senza salti; l'aspetto dei titoli non cambia | Controllo manuale: con VoiceOver, rotore Intestazioni in Impostazioni, un titolo di livello 1 e le card a livello 2; confronto a vista prima e dopo |
| R21 | Il pannello di `Tabs` mostra il contorno di focus quando ci si arriva col Tab | Controllo manuale: in Ricevute, Tab dalla scheda attiva al pannello, il pannello ha il contorno |
| R22 | Un `Avviso` di errore resta finché non lo si chiude con la ×; uno di successo si chiude da solo dopo 20 secondi come oggi, ma non mentre il focus è sulla sua × | Controllo manuale: eliminare un socio che ha incontri (rifiutato, spec 015), dopo un minuto il messaggio è ancora lì; un messaggio di successo sparisce dopo 20 secondi |

### Form

| # | Requisito | Test |
|---|---|---|
| R23 | Ogni blocco che raccoglie dati e ha un bottone di conferma è un `<form>`: form socio, form incontro (anche di gruppo), nuovo voucher, ricarica (card e tabella), saldo importato, rinnovo e nuovo tesseramento, correzione del numero di tessera, Emetti ricevuta, ricevuta libera, invio per email, card di Impostazioni (quota, percentuale, tagli, attività, collegamento account-socio), casella SMTP. Il bottone di conferma è `type="submit"`, tutti gli altri bottoni dentro il form sono `type="button"` | Controllo del codice: elenco dei form; Controllo manuale: nel form socio premere Invio nel campo Cognome, il socio si salva |
| R24 | Invio in un campo di testo invia il form; in una `textarea` (note) va a capo e non invia; nell'editor Markdown delle note non invia | Controllo manuale: Invio nel campo Costo salva l'incontro; Invio nel campo Note del socio va a capo |
| R25 | I campi obbligatori hanno l'attributo `required` e un asterisco nell'etichetta, nascosto ai lettori di schermo (l'obbligatorietà la dice già `required`) | Controllo manuale: nel form incontro Socio, Data, Attività e Costo hanno l'asterisco; con VoiceOver si annunciano "obbligatorio" |
| R26 | I form usano `noValidate`: niente fumetti del browser. Al tentativo di invio la pagina controlla i campi e, per ognuno sbagliato, mostra sotto il campo un messaggio in italiano che dice come correggerlo, legato con `aria-describedby`, e mette `aria-invalid="true"` sul campo | Controllo manuale: inviare il form socio senza cognome; sotto il campo compare un messaggio come "Scrivi il cognome."; con VoiceOver il campo si annuncia "non valido" con il messaggio |
| R27 | Dopo un invio non riuscito per campi sbagliati il focus va al primo campo sbagliato; il messaggio di un campo sparisce appena il valore diventa valido, non a ogni tasto mentre è ancora sbagliato | Controllo manuale: inviare il form incontro senza attività e con costo "abc"; il focus va su Attività; scegliendo un'attività il suo messaggio sparisce, quello del costo resta |
| R28 | Il bordo rosso di un campo sbagliato compare solo dopo che l'utente ci ha scritto o ha provato a inviare (`:user-invalid` o lo stato `aria-invalid` di R26), mai su un form appena aperto | Controllo manuale: aprire Nuovo socio, nessun campo è rosso; premere Salva a vuoto, Cognome e Nome diventano rossi |
| R29 | Il bottone di conferma non è mai spento perché un campo manca o è sbagliato: è spento solo durante l'invio, contro il doppio invio. Vale anche per i bottoni oggi spenti su campo non valido (quota di tesseramento, percentuale di ricarica, nuovo taglio, quota di rinnovo) | Controllo manuale: in Impostazioni svuotare la quota di tesseramento, il bottone Salva è attivo; premerlo mostra l'errore sotto il campo; durante il salvataggio è spento |
| R30 | Email e telefono hanno `type`, `autoComplete` e `inputMode` adatti (`email`, `tel`); nome e cognome `autoComplete` `given-name`/`family-name`; i campi non anagrafici (causale, intestatario, numero di tessera, host SMTP) non propongono dati personali (`autoComplete="off"`) | Controllo manuale: nel form socio il campo Email apre la tastiera con la @ sul telefono, Telefono quella numerica |

### Regola di progetto e manuale

| # | Requisito | Test |
|---|---|---|
| R31 | `AGENTS.md`, nelle convenzioni del codice, ha una regola sul supporto dei browser: si usano le funzioni *Baseline widely available*; una *newly available* solo se dove manca la pagina funziona lo stesso (degrada da sé), senza polyfill; con il rimando a questa spec | Controllo del codice: riga presente in AGENTS.md |
| R32 | Il manuale (`manuale/sezioni.tsx`) è aggiornato dove descrive cose che cambiano per chi usa l'app: Invio che salva, messaggi accanto ai campi, bottoni non più spenti, importi con la virgola | Controllo manuale: lettura delle sezioni Incontri, Voucher, Impostazioni del manuale |
| R33 | I default del tema in `theme.ts` diventano: primario `#B84D35` (corallo scuro, 5,1:1 col testo bianco, 4,8:1 come testo sullo sfondo pagina; prima `#FF6B4A`, 2,8:1), testo sul primario `#ffffff`, successo `#15803d` (5,0:1 su bianco; prima `#16a34a`, 3,3:1), pericolo `#b91c1c` (6,5:1; prima `#dc2626`), barra di navigazione invariata (`#2E2A26` / `#F5C36B`, 8,7:1). Aggiornati anche `frontend/.env.example` e `docs/readme/variabili-e-secret.md`, con il contrasto minimo da rispettare. Già applicato su richiesta di Luca (13/12) | Controllo manuale: in locale senza `VITE_THEME_*` i bottoni principali sono corallo scuro con testo bianco e i saldi positivi verde scuro; Controllo del codice: default in `theme.ts`, `.env.example` e docs coincidono |

Chi è coinvolto: tutti i ruoli. R4–R7, R14 e R23–R30 riguardano soprattutto
admin e istruttori (form di incontro, voucher, ricevute, impostazioni); R1, R3,
R8–R13 anche i soci.

## Modello dati

Nessuna variazione di schema.

## API

Nessuna. Gli importi arrivano al backend come numeri, come oggi: la virgola
vive solo nel campo.

## Interfaccia

Componenti condivisi: `Modal`, `Conferma`, `SearchSelect`, `BottoneConMenu`,
`Avviso`, `Tabs`, `Layout`, `PasswordInput`, `CardCollassabile` (livello del
titolo), `styles/ui.ts`, `utils/formato.ts`, `index.css` (le regole
che gli stili inline non possono esprimere: `dialog::backdrop`, `dialog:modal`,
`:user-invalid`, focus). Probabile un piccolo componente condiviso "etichetta +
campo + messaggio d'errore", per non ripetere `id`, `aria-describedby` e
`aria-invalid` in ogni form.

Pagine: tutte quelle con un form o una modale (`SociPage`, `ElencoIncontri`,
`VouchersPage`, `ImpostazioniPage`, `TesseramentiPage`, `RicevutePage`,
`LoginPage`, `InfoPage`, `CambioPasswordPage`) più `CardEmailRicevute`,
`InvioRicevute`, `RicevutaEmessa`, `CardAnni`, `App.tsx` (titolo della scheda).

Che cosa cambia a vista: testo dei campi da 14 a 16 px; messaggi d'errore
sotto i campi; asterisco sui campi obbligatori; bottoni Salva non più grigi per
i campi mancanti. Con il tema predefinito (club senza `THEME_*`) primario,
successo e pericolo più scuri (R33). Il resto si sente solo da tastiera o
con un lettore di schermo.

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Tutto in una spec | Telefono, tastiera, form e regola sui browser insieme | Scelta di Luca (13/12) |
| Contrasto | Cambiano solo i default del tema (R33); nessuna correzione automatica, grigi e bordi invariati; i club regolano i propri colori con le Variables | Scelta di Luca (13/12) |
| Modale | `<dialog>` nativo con `showModal()`, chiusura sempre decisa da React: l'evento `cancel` (Esc) fa `preventDefault()` e chiama `onClose` | Il browser dà da solo pagina inerte, focus contenuto e restituito, *top layer*: niente focus trap a mano. `<dialog>` è *widely available*. Lo stato aperto/chiuso resta nelle pagine come oggi |
| Clic fuori | Resta il codice di oggi, adattato: chiude se pressione **e** rilascio cadono fuori dal riquadro | `closedby="any"` lo farebbe senza codice, ma Safari non lo supporta |
| Scorrimento sotto la modale | `overscroll-behavior: contain` su `dialog:modal` e `dialog::backdrop` (con `overflow: hidden`) in `index.css` | Regola delle linee guida; `overflow: hidden` su `body` farebbe saltare la barra di scorrimento |
| Menu | Esc, focus e frecce in React, senza `popover` | `popover` è *newly available*: per R31 resta fuori finché non è *widely available* |
| Menu principale | Elenco di link nel `<nav>`, senza `role="menu"`; `NavLink` di React Router per `aria-current` | Navigazione del sito, non menu di comandi: resta nell'ordine del Tab |
| SearchSelect | Componente su misura con il modello ARIA *combobox* completo | Ricerca senza accenti (`corrispondeRicerca`) e separazione valore/etichetta non si hanno con `<datalist>` |
| Importi | `type="text"` + `inputMode="decimal"`, virgola o punto, al più due decimali, lettura con una funzione sola | Niente rotella che cambia la cifra, tastiera decimale con la virgola, nessun `NaN` silenzioso |
| Validazione | `noValidate` e messaggi della pagina, con `required` comunque presente | I fumetti del browser sono nella sua lingua, spariscono subito e cambiano aspetto ovunque; `required` resta per i lettori di schermo e per `:user-invalid` |
| Bottoni di conferma | Mai spenti per campi mancanti, solo durante l'invio | È la regola già scelta per la pagina di login, ed è quella delle linee guida: un bottone spento non dice che cosa manca |
| Errori | Restano fino alla ×; i successi si chiudono da soli | Un "Salvato" è frequente e poco importante, un errore no |
| Campi a 16 px | Valore fisso 16 nei soli stili dei campi | È la soglia sotto la quale Safari per iOS ingrandisce; il resto dell'interfaccia non cambia |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| Spec separate per form e importi | Scelta di Luca (13/12): tutto in questa spec |
| Correzione automatica del contrasto in `theme.ts` (testo bianco o carbone sul primario, variante scura del primario per il testo, grigi e bordi più scuri) | Scelta di Luca (13/12): niente cambi di colore dal codice; il contrasto si regola con le variabili del tema |
| Libreria di focus trap per la modale di oggi | Rifà con una dipendenza ciò che `<dialog>` fa nativamente, e non rende inerte la pagina |
| `maximum-scale=1` nel meta viewport contro lo zoom su iPhone | Impedisce anche lo zoom voluto con due dita |
| `<input list>` con `<datalist>` al posto di `SearchSelect` | Filtra a modo suo, non separa valore ed etichetta, aspetto diverso da browser a browser |
| `popover` e anchor positioning per i menu, con polyfill | Dipendenza solo per i dispositivi vecchi; esclusi da R31 finché *newly available* |
| Fumetti di validazione del browser | Lingua e aspetto del browser, spariscono subito, si leggono male col lettore di schermo |
| `React.lazy` per ogni rotta | Dopo la prima apertura il service worker ha già tutto in cache (spec 012): più file e un "Caricamento..." in più a ogni pagina, per un guadagno solo al primo accesso. Nella revisione era indicato come "non conviene", non come suggerimento |
| Chiudere da soli anche gli errori, ma più tardi | Un errore non letto è un'operazione che l'utente crede riuscita |

## Rischi e impatti

- **È una spec grande**: tocca quasi ogni pagina. Si implementa per blocchi
  (telefono e importi; modali; tastiera e titoli; form; regola e manuale), con build e lint a ogni blocco.
- **Importi con la virgola**: un errore nella funzione di lettura cambierebbe
  cifre di denaro. La funzione è una sola, con casi chiari ("12,50", "12.50",
  "12" accettati; "1.234,50", "12,505", lettere rifiutati; vuoto = nessun
  valore); il backend continua a validare.
- **Focus iniziale nella modale**: `autoFocus` di React chiama `focus()` al
  montaggio e `showModal()`, subito dopo, sposta il focus sul primo controllo
  con l'attributo `autofocus` o sul primo controllo; se serve si scrive
  l'attributo nel DOM (R12).
- **Una modale sopra l'altra** (`Conferma` da dentro una modale): l'ultima
  aperta sta sopra e rende inerte la prima, come deve; va provato in Ricevute e
  Tesseramenti.
- **Tendine dentro una modale** (`BottoneConMenu`, `SearchSelect`) restano nel
  `<dialog>` e funzionano; una tendina portata in `body` finirebbe sotto la
  modale. Oggi non ce ne sono (l'editor Markdown non è in una modale).
- **`AvvisiApp`** (versione nuova, offline) resta sotto una modale aperta,
  perché il *top layer* vince su ogni `z-index`: corretto, "Aggiorna" a metà
  form farebbe perdere i dati.
- **Form dentro form**: le card di Impostazioni e i form nelle modali non devono
  annidarsi; i bottoni a icona dentro un form vanno tutti `type="button"`
  (`BottoneIcona` lo è già).
- **Campi più grandi**: qualche riga di filtri o cella con un
  campo può andare a capo prima; da guardare su schermo stretto.

## Test dell'utente

Luca ha provato la 022 in locale e l'ha portata in main con la 021 (commit
`e9a853c`, "implementa spec 021 & 022"). Il 2026-12-17, controllando il
manuale per la 023, è emerso che in main era arrivata solo la prima parte del
lavoro: l'ultimo giro del 13/12 sera (i file in comune con la 021) era rimasto
nei file del progetto, perché gli strumenti delle cartelle del Mac si erano
scollegati prima della copia. Mancavano quindi, in main:

- in Impostazioni, quota di tesseramento, percentuale di ricarica e nuovo
  taglio ancora `type="number"`, letti con `Number()` (con la virgola il
  taglio non si aggiungeva) e col bottone spento su campo vuoto (R4, R5, R7,
  R23, R29); `<h2>` come titolo della pagina (R20);
- in Soci e Ricevute i form del socio, di Emetti ricevuta e della ricevuta
  libera (R23–R29), il controllo dell'indirizzo in Crea e invia
  (`useSceltaInvio`, `SceltaInvio`) e `form` in `BottoneIcona`;
- il paragrafo sui form e sulla tastiera nel manuale (R32);
- questa spec ancora a Approvata.

Recuperati il 17/12 su `feature/spec-023` (la 022 era già in main), su
richiesta di Luca: i file del 13/12 sono stati riportati sopra main con
un'unione a tre vie, tenendo le modifiche della 023 in `ImpostazioniPage.tsx`
e in `sezioni.tsx`. Sempre su sua richiesta la spec è Completata: le parti
recuperate si provano insieme alla 023.

## Verifica

13/12/2026, nel container sul frontend completo (021 + 022): `tsc -b` senza
errori, `eslint` 0 errori (16 warning già presenti prima), `vite build`
riuscita. La suite `tests/api/` non copre il frontend (la 021 l'ha eseguita:
317/317). I controlli manuali della tabella dei requisiti restano da fare in
locale e in dev.

Come è fatto: `components/Campo.tsx` (etichetta legata, asterisco, messaggio)
e `hooks/useControlloForm.ts` (regole per campo, focus sul primo errore,
`inviatoDaBottoneDiInvio` che ignora i submit da bottoni senza type);
`leggiImporto`, `importoInCampo`, `leggiDecimale` in `utils/formato.ts`;
`Modal` con `onSubmit` (corpo e azioni in un `<form>` con `display: contents`);
`BottoneIcona` e `BottoneConMenu` con `invia` (e `form` per le righe di
tabella: nuovo taglio, modifica attività); `useSceltaInvio` con il controllo
dell'indirizzo di Crea e invia. Ricerche in `<search>`; `<title>` della scheda
da `Layout`.

17/12/2026, dopo il recupero su `feature/spec-023`: `vite build` riuscita,
`eslint` 0 errori (16 warning, gli stessi); nessun campo `type="number"` né
`parseFloat` rimasto nel frontend; nessun bottone di conferma spento per un
campo mancante (restano spenti, per scelta, Emetti ricevuta con voci di soci
diversi, Salva della casella email senza modifiche e i bottoni durante
l'invio); un `<h1>` per pagina, Calendario compreso. Le pagine della 023
(Calendario, finestra dello slot, card Notifiche) seguono già le regole dei
form di questa spec.
