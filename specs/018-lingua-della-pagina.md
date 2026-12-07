# 018 — Lingua della pagina: il nome del club non si traduce

## Stato

- [x] Draft
- [x] Approvata (Luca, 2026-12-07)
- [x] In test (utente)
- [ ] Completata

**Versioni**: `frontend 2.16.1`. Backend, authorizer e database non si toccano.

## Problema

Il 2026-12-07 Luca ha visto su Chrome per iPhone, su
`destini-incrociati.clubby.click`, il titolo **"Destini Incoraggiati ASD"**
nella pagina di registrazione, mentre la Variable `TENANT_NAME`
dell'Environment GitHub dice "Destini Incrociati ASD". Nello screenshot, accanto
all'URL, c'è l'icona di Google Traduttore: la pagina era tradotta.

La causa sta in `frontend/index.html`, riga 2: `<html lang="en">`, rimasto dal
template di Vite. Chrome crede che la pagina sia in inglese e la traduce in
italiano, da solo o perché l'utente ha scelto "Traduci sempre". Il resto del
testo è già italiano e resta uguale; "Incrociati" non è una parola inglese e il
traduttore la "corregge" in "Incoraggiati". Safari non traduce da solo, per
questo succede solo su alcuni browser.

Non è un problema di dati né di cache:

- "Incoraggiati" non compare in nessun file del progetto;
- il nome arriva da `/config.json`, generato al deploy da `TENANT_NAME`, e si
  legge sempre dal server (`config.ts`, `fetch('/config.json', { cache: 'no-store' })`);
- il service worker della spec 012 non mette in cache né `config.json` né il
  manifest (`vite.config.ts`, `navigateFallbackDenylist`).

Lo stesso errore può colpire ogni club il cui nome somigli a una parola
inglese, e qualsiasi altro testo dell'app.

## Obiettivo

Il browser sa che la pagina è in italiano e non propone più di tradurla. Il nome
del club resta sempre quello scritto in `TENANT_NAME`, anche quando un utente
sceglie di tradurre la pagina a mano.

## Fuori perimetro

- **Traduzione dell'app in altre lingue**: l'app resta solo in italiano.
- **Impedire la traduzione dell'intera pagina** (vedi Alternative scartate).
- **Il PDF delle ricevute**: non passa dal browser, non è toccato.

## Requisiti

| # | Requisito | Test |
|---|---|---|
| R1 | `frontend/index.html` dichiara `<html lang="it">` | Manuale: su Chrome per iPhone e per Android, con la cronologia del sito cancellata, aprire `destini-incrociati.clubby.click`: nessuna icona o barra di Google Traduttore, titolo "Destini Incrociati ASD" |
| R2 | Il nome del club porta `translate="no"` ovunque l'app lo mostri come testo: titolo della pagina di accesso e registrazione (`LoginPage.tsx`), nome nella barra in alto (`Layout.tsx`), avviso "Usa … come un'app" (`AvvisiApp.tsx`), introduzione del manuale "Come si usa …" (`ManualePage.tsx`) | Manuale: su Chrome desktop, menu > Traduci > Inglese: il resto della pagina passa in inglese, il nome del club resta "Destini Incrociati ASD" nelle quattro posizioni |
| R3 | Il manifest generato al deploy per ogni club continua a dichiarare `"lang": "it"`, come quello statico in `frontend/public/manifest.webmanifest`. È già così (`.github/workflows/deploy-frontend.yml`, riga 162): nessuna modifica da fare | Manuale: dopo il deploy in `development`, aprire `/manifest.webmanifest` e leggere `"lang": "it"` |
| R4 | Nessun'altra pagina HTML servita da Clubby (authorizer compreso) dichiara una lingua diversa dall'italiano | Manuale: all'implementazione, cercare `lang="` in tutto il repository (escluso `node_modules`) e correggere ogni occorrenza diversa da `it` |

## Interfaccia

Nessun cambiamento visibile per chi non traduce la pagina. Chi la traduceva in
automatico vede il testo originale.

Chi ha già detto a Chrome "Traduci sempre l'italiano" vede ancora la pagina
tradotta, ma con il nome del club giusto (R2). Si toglie dalle impostazioni di
Chrome: Impostazioni > Lingue > Google Traduttore.

## Decisioni

*(confermate con l'approvazione del 2026-12-07)*

| Tema | Decisione | Perché |
|---|---|---|
| Lingua della pagina | `lang="it"` in `index.html`, fisso | L'app è solo in italiano; nessun bisogno di renderlo configurabile per club |
| Nome del club | `translate="no"` solo sugli elementi che lo mostrano | È un nome proprio: non va tradotto in nessun caso, ma il resto della pagina resta traducibile per chi ne ha bisogno |
| `document.title` | Resta com'è | Il titolo della scheda non accetta `translate="no"`; con `lang="it"` Chrome non lo traduce più da solo |

## Alternative scartate

| Alternativa | Motivo |
|---|---|
| `<meta name="google" content="notranslate">` o `translate="no"` su `<html>` | Impedisce la traduzione a tutti, anche a un socio che non legge bene l'italiano e la vorrebbe. Il problema è il nome del club, non la traduzione in sé |
| Correggere il nome nei dati o nella Variable | Il dato è già giusto: lo cambia il browser |
| Svuotare la cache o il service worker | La cache non c'entra: `config.json` e manifest non sono in cache (spec 012, R7) |

## Rischi e impatti

- Nessun impatto su API, database o deploy: il manifest generato dichiara già
  la lingua (R3).
- `index.html` è nella cache del service worker (spec 012): chi ha già aperto
  l'app riceve `lang="it"` solo dopo aver accettato l'avviso "Aggiorna".
- Gli screen reader leggeranno la pagina con la pronuncia italiana invece che
  inglese: è un miglioramento.
- README e manuale d'uso: ricontrollati, nessuno descrive la lingua della
  pagina. Nessun aggiornamento.

## Note di implementazione

- Build e lint del frontend **non eseguiti** il 2026-12-07: sul Mac di Luca non
  c'è Node. Da eseguire prima del deploy.
- R4: `frontend/index.html` era l'unico file HTML del repository con `lang="`;
  backend e authorizer non servono pagine HTML.

## Test dell'utente

*(da compilare)*

## Verifica

*(da compilare dopo il test dell'utente)*
