# 024 — Elenco delle select sempre visibile e frecce delle card senza emoji

## Stato

- [ ] Draft
- [x] Approvata (Luca, 2026-12-19, con D1 sì)
- [x] In test (utente) — implementata il 2026-12-19
- [ ] Completata

**Versioni**: `frontend` 2.20.0 → **2.20.1** (patch: correzioni di
interfaccia, nessuna funzione nuova). Backend e authorizer non si toccano.

Segnalazione di Luca del 2026-12-19, con uno screenshot da Android della pagina
Impostazioni. Branch `feature/spec-024`, creato da `feature/spec-023` (la 023 è
Completata ma non ancora in `main`, e il calendario è uno dei due punti in cui
il difetto si vede).

## Problema

**1. L'elenco della select resta nascosto.** Nella finestra di un nuovo slot
del calendario (campo Soci) e in quella di un nuovo incontro (campo Socio, e
allo stesso modo Attività), su computer e su telefono, toccando il campo
l'elenco dei risultati si apre ma non si vede: è sotto il bordo inferiore della
parte scorrevole della finestra, e compare solo scorrendo in basso. Chi non lo
sa pensa che il campo non funzioni.

Causa, verificata nel codice: `SearchSelect` (usata da `SocioSelect` e
`ActivitySelect`) disegna l'elenco con `position: absolute` sotto il campo. In
`Modal` il corpo ha `overflow-y: auto` (spec 022: titolo e azioni sempre in
vista, scorre solo il corpo), quindi l'elenco fa parte del contenuto scorrevole
e viene tagliato dal bordo del corpo. Il campo Soci della finestra slot è
l'ultimo della finestra, quindi l'elenco finisce sempre tutto sotto il bordo.

**2. Frecce con sfondo azzurro su Android.** In Impostazioni, accanto a "Le tue
ricevute" e "Notifiche", compare un quadratino azzurro con un triangolo bianco.
È la freccia di `CardCollassabile`: il carattere `▶` (U+25B6). Unicode lo
considera un carattere che può essere sia testo sia emoji; i font di sistema di
Android non hanno la versione testo, e Chrome per Android lo disegna con il font
delle emoji (Noto Color Emoji), dove ▶ è il "tasto play" azzurro. Su computer e
iPhone si vede invece il triangolino grigio previsto. Riguarda tutte le card
collassabili (Impostazioni e le altre 4 pagine che le usano), non solo quelle
due.

## Obiettivo

Toccando una select con ricerca, l'elenco si vede subito per intero, dentro e
fuori dalle finestre, senza dover scorrere. La freccia delle card collassabili è
uguale su tutti i dispositivi: un'icona grigia, non un'emoji.

## Fuori perimetro

- Nessun cambio alla ricerca, al filtro o alla tastiera di `SearchSelect`
  (restano quelli della spec 022, R14).
- Nessun cambio di layout di `Modal`: il corpo continua a scorrere con titolo e
  azioni ferme.
- Le altre select native (`<select>`) non sono toccate: il loro elenco lo apre
  il sistema e non ha il problema.
- `▲`/`▼` delle intestazioni ordinabili, `✓` e `✗` non sono caratteri emoji e
  restano. `⏳` ("Password da impostare") è un'emoji su ogni dispositivo, quindi
  coerente ovunque: resta. `⚠` invece cambia (R10, D1).

## Requisiti

| # | Requisito | Test |
|---|---|---|
| R1 | L'elenco di `SearchSelect` non è più tagliato dal contenitore che scorre: si posiziona rispetto alla finestra del browser (`position: fixed`, coordinate dal riquadro del campo), sopra il corpo della modale, il suo bordo e le azioni in fondo. | Manuale: calendario › Nuovo slot › tocco su "Cerca un socio da aggiungere…": l'elenco si vede per intero senza scorrere, su computer e su telefono. |
| R2 | Sotto il campo c'è posto per almeno 3 righe (circa 160 px) dell'elenco → si apre sotto; altrimenti, se sopra c'è più posto, si apre sopra il campo. L'altezza massima resta 220 px ed è ridotta allo spazio disponibile dal lato scelto (margine di 8 px dal bordo). | Manuale: finestra Nuovo incontro, campo Socio vicino al fondo dello schermo: l'elenco si apre verso l'alto. Campo in alto: si apre sotto. |
| R3 | Su telefono lo spazio disponibile si misura sulla parte visibile dello schermo (`visualViewport`), così l'elenco non finisce sotto la tastiera. | Manuale (Android e iPhone): tocco sul campo Socio, si apre la tastiera, l'elenco resta tutto sopra la tastiera. |
| R4 | A elenco aperto la posizione si ricalcola quando la pagina o la finestra scorrono, quando cambia la dimensione della finestra o della parte visibile (tastiera che si apre o si chiude) e quando cambia il numero di risultati. | Manuale: elenco aperto, scorrere il corpo della modale di poco: l'elenco segue il campo. |
| R5 | Se scorrendo il campo esce del tutto dalla parte visibile del suo contenitore scorrevole, l'elenco si chiude (come una select nativa), invece di restare sospeso sopra il titolo o le azioni. | Manuale: elenco aperto, scorrere la modale finché il campo sparisce: l'elenco si chiude. |
| R6 | La larghezza dell'elenco è quella del campo, come oggi. | Manuale: confronto visivo con lo stato attuale fuori dalle modali (filtro socio in Ricevute). |
| R7 | Restano invariati: elenco nello stesso punto del DOM (dentro il `<dialog>`, quindi nel top layer e non inerte; `aria-controls` e `aria-activedescendant` invariati), chiusura con clic fuori, scelta con `onMouseDown`, frecce/Invio/Esc. | `npm run build` + `npm run lint`; manuale da tastiera: frecce, Invio, Esc nella finestra Nuovo slot (Esc chiude l'elenco e non la finestra). |
| R8 | Vale ovunque si usa `SearchSelect`: finestra slot del calendario, nuovo incontro (Socio e Attività) in Voucher, filtri di Voucher, Ricevute e Impostazioni. | Manuale: un'apertura per ciascuno dei punti elencati. |
| R9 | La freccia di `CardCollassabile` diventa l'icona `ChevronRight` di lucide-react (già usata nel progetto), 16 px, grigia (`#6b7280`), con la stessa rotazione di 90° a card aperta; resta `aria-hidden`. | Manuale su Android (Chrome): Impostazioni mostra una freccia grigia, nessun quadrato azzurro. Su computer: aspetto uguale. |
| R10 | In `ApriRicevuta` il `⚠` davanti al codice di una ricevuta che non si è potuta scaricare diventa l'icona lucide `TriangleAlert` (14 px, `aria-hidden`, nel colore ambra del testo d'errore); l'errore resta in `title` e `aria-label`. | Manuale su Android: in Voucher › movimenti, con il backend spento, tocco sul codice di una ricevuta: compare il triangolo ambra, non l'emoji gialla. |

Ruoli coinvolti: tutti (socio, istruttore, admin), nelle pagine Calendario,
Voucher, Ricevute, Impostazioni e nelle altre pagine con card collassabili.

## Modello dati

Nessuna variazione di schema.

## API

Nessuna.

## Interfaccia

- `frontend/src/components/SearchSelect.tsx`: stile dell'elenco da `absolute` a
  `fixed`; una funzione che calcola `top`/`bottom`, `left`, `width` e
  `maxHeight` dal `getBoundingClientRect()` del campo e da `visualViewport`;
  ascoltatori di `scroll` (in fase di cattura, per prendere anche lo scorrimento
  del corpo della modale), `resize` e `visualViewport.resize`, attivi solo a
  elenco aperto. Per R5 si cerca il primo antenato che scorre e si confronta il
  riquadro del campo con il suo.
- `frontend/src/components/CardCollassabile.tsx`: `▶` → `<ChevronRight>`.
- `frontend/src/components/ApriRicevuta.tsx`: `⚠` → `<TriangleAlert>` (R10).
- Nessuna pagina cambia.

## Manuale d'uso

Nessuna modifica, ricontrollato il 2026-12-19 per socio, istruttore e admin:
`sezioni.tsx` non descrive dove si apre l'elenco delle select, né la freccia
delle card collassabili o il simbolo delle ricevute non scaricabili (le
"frecce" che nomina sono quelle dei bottoni con menu e di Condividi in Safari).

## Decisioni

| Tema | Scelta | Motivo |
|---|---|---|
| Come far uscire l'elenco dallo scorrimento | `position: fixed` calcolata in JavaScript, elenco lasciato dov'è nel DOM | Funzione *widely available*. `overflow` non taglia un discendente `fixed` se nessun antenato ha `transform`/`filter`/`contain` (verificato: né il `<dialog>` né la card ne hanno). Restando nel `<dialog>` l'elenco è nel top layer, non inerte, e i legami ARIA non cambiano. |
| Freccia delle card | Icona lucide `ChevronRight` | Stesso set di icone del resto dell'app (spec bottoni a icone), identica su ogni sistema. |
| Branch | `feature/spec-024` da `feature/spec-023` | La 023 non è ancora in `main` e serve per provare la finestra slot. |
| `⚠` delle ricevute (D1) | Icona `TriangleAlert`, nella stessa spec | Luca, 19/12: stesso difetto di `▶` su Android. |
| Dove si scrive la posizione | Direttamente in `lista.style` dall'effetto, senza stato React | Scorrendo non serve rifare il render del componente; `useLayoutEffect` mette la prima posizione prima che l'elenco compaia. |
| Elenco verso l'alto | `top` = bordo superiore del campo e `transform: translateY(-100%)` | Non serve conoscere l'altezza dell'elenco, che cambia mentre si filtra. |

## Alternative scartate

| Alternativa | Perché no |
|---|---|
| CSS Anchor Positioning (`position-area`, `position-try-fallbacks`) | A dicembre 2026 è *limited availability* (manca Firefox): la regola Baseline di AGENTS.md lo escluderebbe, e senza un polyfill dove manca l'elenco tornerebbe nascosto. |
| `popover` per mettere l'elenco nel top layer | *Newly available* (dal 2025-01), già scartato nella 022; inoltre senza anchor positioning andrebbe comunque posizionato a mano. |
| Portal in `document.body` | Con `showModal()` tutto ciò che sta fuori dal `<dialog>` è inerte: l'elenco non riceverebbe clic. Andrebbe portato dentro il dialog, che è quello che `fixed` ottiene senza spostare nulla. |
| Far scorrere il corpo della modale fino all'elenco (`scrollIntoView`) all'apertura | Più semplice, ma il contenuto salta e il campo si sposta sotto il dito; nella finestra slot spingerebbe fuori vista titolo e campi sopra; fuori dalle modali farebbe scorrere la pagina. |
| Aggiungere `U+FE0E` (selettore "testo") dopo `▶` | Funziona su molti Android ma non è garantito: dipende dal font di sistema, e alcuni produttori non hanno il glifo testo. L'icona SVG è sicura ovunque. |
| Libreria di posizionamento (Floating UI) | Una dipendenza per circa 40 righe di calcolo. |

## Domande per Luca

- **D1** (risposta 19/12: sì): il `⚠` davanti alle ricevute non scaricabili
  (`ApriRicevuta`, pagine Voucher, Tesseramenti e incontri) ha lo stesso
  difetto di `▶` su Android → diventa l'icona `TriangleAlert` (R10).

## Rischi e impatti

- `SearchSelect` è usata in 7 punti: un errore nel calcolo sposterebbe l'elenco
  ovunque. Mitigazione: prova manuale su ciascun punto (R8), su computer e su
  telefono.
- Un domani, un `transform` su un antenato (per esempio un'animazione della
  modale) farebbe tornare `fixed` relativo a quell'antenato: commento nel codice
  accanto allo stile, che lo spiega.
- Scorrimento continuo con elenco aperto: il ricalcolo è leggero (un
  `getBoundingClientRect`), legato a `requestAnimationFrame`.

## Test dell'utente

Da compilare.

## Verifica

Da completare dopo il test dell'utente. Già fatto il 2026-12-19:

- `tsc -p tsconfig.app.json --noEmit` e `eslint` sui tre file: nessun errore.
- Prova in Chrome headless con `Modal` + `SocioSelect` reali (30 soci) e
  `CardCollassabile`, a 1280×720 e a 390×640 da telefono:
  - campo Soci in fondo alla finestra: l'elenco si apre **sopra** il campo, 220
    px, interamente visibile senza scorrere (R1, R2);
  - campo in alto nel corpo: l'elenco si apre **sotto**, anche oltre il bordo
    del corpo (R1, R2);
  - corpo della modale scorso di 60 px con il campo che finisce sotto le
    azioni: l'elenco si chiude (R5);
  - la card mostra la freccia grigia `ChevronRight` (R9).
- Non provati qui, da fare sul telefono: tastiera (R3), Android reale (R9,
  R10), i 7 punti d'uso nell'app vera (R8).
