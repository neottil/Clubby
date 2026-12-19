# Variabili e secret da configurare su GitHub


**Per Environment** (Repository → Settings → Environments), non a livello di repository: uno per
`development` e uno per ogni club, ciascuno con i propri "Environment secrets"/"Environment variables".
La `Pipeline` legge sempre l'Environment `development`; `Infra` e `Promote` quello scelto al lancio, e la
Pipeline, su `main`, quello di ciascun club in `CLUBS` (`Tag` non ne legge nessuno: usa solo secret di
repository). Gli Environment di approvazione (vedi [in fondo](#approvazioni-del-rilascio)) non hanno né
Variables né Secrets. Le tabelle sotto vanno quindi configurate **per ogni Environment**, con i valori di quell'ambiente
(hostname, credenziali, nome del club). Le **Secrets** sono cifrate e mai visibili nei log; le **Variables**
sono in chiaro, per valori non sensibili.

Il **nome dell'Environment** conta: da lì derivano namespace, nomi dei database e cartelle sulla VPS (vedi
[Multi-tenant](architettura.md#multi-tenant)), che quindi non si configurano.

La colonna "Usato da" indica chi li legge; "deploy" = i workflow di deploy, chiamati dalla **Pipeline**
per `development` e da **Promote** per i club. Quelli obbligatori vengono controllati all'inizio di ogni
workflow, che si ferma con l'elenco di ciò che manca. `DB_PASSWORD`, `AUTH_DB_PASSWORD`,
`AUTH_JWT_PRIVATE_KEY` e `INITIAL_ADMIN_PASSWORD` **non vanno inventati a mano**: la prima volta Infra li
genera e li stampa nel riepilogo della sua run (vedi [Infra](pipeline-ci-cd.md#infra), anche se la run fallisce dopo
averli generati) — copiali nell'Environment corrispondente subito dopo.

**Importante**: se questi Secrets sono già presenti sull'Environment quando rilanci Infra, vengono
**riusati così come sono** invece di rigenerarne di nuovi. Una chiave di firma rigenerata invaliderebbe di
colpo tutti i token e i refresh token in circolazione, disconnettendo ogni utente. Le password dei
database vengono invece riallineate sugli utenti Postgres a ogni run di Infra.

## Secrets

| Nome | Descrizione | Esempio | Usato da |
|------|-------------|---------|----------|
| `SSH_PRIVATE_KEY` | Chiave privata SSH (PEM) corrispondente a una chiave pubblica autorizzata sulla VPS | `-----BEGIN OPENSSH PRIVATE KEY-----...` | Infra, deploy |
| `GHCR_PAT` | Personal Access Token GitHub con scope `read:packages`, usato per creare nel namespace dell'app il Secret k8s `ghcr-secret` (`imagePullSecrets` di backend, frontend e authorizer) — i package su `ghcr.io` sono privati di default, senza questo token i pod restano in `ImagePullBackOff`. **Non generato da Infra**, **non riusare il `GITHUB_TOKEN` automatico**: è valido solo per la durata della run, i pod devono poter fare pull in qualunque momento futuro. Genera il token da GitHub → Settings (personali) → Developer settings → Personal access tokens → Tokens (classic) → scope `read:packages` | *(token generato a mano, es. `ghp_xxxxxxxxxxxx`)* | deploy |
| `DB_PASSWORD` | Password dell'utente Postgres `<env>-clubby` — **generata/riusata da Infra**, non a mano | *(copiata dal riepilogo della run Infra)* | Infra, deploy del backend |
| `AUTH_DB_PASSWORD` | Password dell'utente Postgres `<env>-auth` — **generata/riusata da Infra**, non a mano | *(copiata dal riepilogo della run Infra)* | Infra, deploy dell'authorizer |
| `AUTH_JWT_PRIVATE_KEY` | Chiave privata RSA (PEM, a capo come `\n` letterali) con cui l'authorizer firma i token — **generata/riusata da Infra**. Cambiarla invalida tutti i token e i refresh token esistenti | *(copiata dal riepilogo della run Infra)* | Infra, deploy dell'authorizer |
| `INITIAL_ADMIN_PASSWORD` | Password temporanea del primo amministratore — **generata/riusata da Infra**, non scelta a mano: va comunque sostituita al primo accesso. Usata dall'authorizer solo se il database degli account è vuoto, ma il deploy la richiede sempre | *(copiata dal riepilogo della run Infra)* | Infra, deploy dell'authorizer |
| `SECRETS_ENCRYPTION_KEY` | **Facoltativo**: il deploy non lo controlla e non si ferma se manca. Chiave (32 byte in base64) con cui il backend cifra nel database la password della casella che invia le ricevute (spec 017) e la chiave privata VAPID delle notifiche push (spec 019). Senza, il resto dell'applicazione funziona ma le ricevute non partono né per email né come notifica, e la card *Invio email* lo dice. **Non generato da Infra**: si genera una volta per Environment con `openssl rand -base64 32` e non si cambia, perché una chiave nuova rende illeggibile la password già salvata (che va allora riscritta in Impostazioni). Il backend la legge all'avvio del pod: dopo averla aggiunta serve un deploy | *(output di `openssl rand -base64 32`)* | deploy del backend |
| `WORKFLOW_PAT` | **Secret di repository, non per Environment** (unico in questa tabella). Personal Access Token con permesso "Workflows: Read and write" (scope `workflow` sui token classic). Serve perché Tag tagga un commit "vecchio" — l'ultimo `<scope>-main-*` deployato, non la punta attuale di `main` — e il `GITHUB_TOKEN` di default rifiuta il push di un tag quando il contenuto di `.github/workflows/` in quel commit non è identico a quello dell'ultimo commit di un branch, condizione quasi certa una volta che i workflow evolvono. **Non riusare `GHCR_PAT`**: quello finisce in un Secret k8s persistito sul cluster, e dargli anche scope `workflow` permetterebbe di modificare le pipeline CI/CD a chiunque legga quel Secret | *(token generato a mano, es. `ghp_xxxxxxxxxxxx`)* | Tag |

## Variables

##### Obbligatorie (nessun default: vanno impostate per ogni Environment)

| Nome | Descrizione | Esempio | Usata da |
|------|-------------|---------|----------|
| `SSH_HOST` | Indirizzo della VPS su cui gira il cluster k8s | `203.0.113.10` | Infra, deploy |
| `SSH_USER` | Utente SSH per connettersi alla VPS | `deploy` | Infra, deploy |
| `DB_NAMESPACE` | Namespace dell'istanza Postgres da usare. Più club possono indicare lo stesso e condividerla; se l'istanza non esiste la crea Infra. Da questo valore le pipeline ricavano anche l'indirizzo del database | `postgres-prod` | Infra, deploy di backend e authorizer |
| `APP_DOMAIN` | Hostname pubblico dell'app (Ingress di frontend **e** backend sullo stesso host, routing per path: `/api` → backend, `/` → frontend; anche base dell'indirizzo delle API in `/config.json`; per il backend è il *subject* della firma VAPID delle notifiche push, spec 019) | `romaasd.clubby.example.com` | deploy |
| `AUTH_DOMAIN` | Hostname pubblico dell'authorizer (bare host). Il browser vi accede direttamente, e questo valore diventa l'issuer dei token (`https://` + questo valore): il backend lo confronta esattamente col claim `iss`, quindi un valore sbagliato fa fallire ogni verifica | `auth.romaasd.clubby.example.com` | deploy |
| `TENANT_NAME` | Nome del club mostrato nell'app, servito al browser in `/config.json`; è anche il titolo delle notifiche push delle ricevute (spec 019) | `ASD Roma` | deploy del frontend, deploy del backend |
| `INITIAL_ADMIN_EMAIL` | Email del primo amministratore, creato dall'authorizer solo se il database degli account è vuoto. Va impostata prima di lanciare Infra, che la verifica e la riporta nel riepilogo accanto alla password temporanea generata | `admin@tuodominio.it` | Infra, deploy dell'authorizer |

##### Opzionali (default applicato se non impostate)

| Nome | Descrizione | Esempio | Default | Usata da |
|------|-------------|---------|---------|----------|
| `SSH_PORT` | Porta SSH della VPS | `22` | `22` | Infra, deploy |
| `BACKEND_PORT` | Porta interna su cui ascolta il backend (Deployment + ConfigMap `PORT`) | `3000` | `3000` | deploy del backend |
| `AUTH_PORT` | Porta interna su cui ascolta l'authorizer (Deployment + ConfigMap `PORT`) | `3001` | `3001` | deploy dell'authorizer |
| `POSTGRES_STORAGE_SIZE` | Dimensione del PVC dell'istanza Postgres. Usata **solo quando Infra crea l'istanza**: su un'istanza esistente, condivisa con altri club, non viene riapplicata | `5Gi` | `5Gi` | Infra |
| `DB_PORT` | Porta Postgres | `5432` | `5432` | deploy di backend e authorizer |
| `DB_NODE_PORT` | Porta `NodePort` su cui esporre l'istanza Postgres sull'IP pubblico della VPS, per collegarsi da un client locale (DBeaver, ecc.) — feature opt-in, **nessun default**. Vale per tutta l'istanza, quindi per tutti i club che la condividono, e non viene mai rimossa in automatico (vedi "Connessione al DB da un client locale"). Valori possibili 30000-32767, unici nel cluster | `30432` | `-` (disattivato) | Infra |
| `TENANT_SHORT_NAME` | Nome sotto l'icona dell'app installata sulla schermata Home, nel manifest (`short_name`). Sulla Home si legge intero fino a circa 12 caratteri | `ASD Roma` | `TENANT_NAME` | deploy del frontend |
| `THEME_PRIMARY` | Colore primario (bottoni, link attivi, scheda attiva). Usato sia come sfondo sotto `THEME_PRIMARY_TEXT` sia come testo su bianco: per restare leggibile deve avere contrasto almeno 4,5:1 con entrambi (spec 022) | `#B84D35` | `#B84D35` | deploy del frontend |
| `THEME_PRIMARY_TEXT` | Colore del testo sopra il colore primario, almeno 4,5:1 con `THEME_PRIMARY` | `#ffffff` | `#ffffff` | deploy del frontend |
| `THEME_DANGER` | Colore per importi negativi/azioni distruttive | `#b91c1c` | `#b91c1c` | deploy del frontend |
| `THEME_SUCCESS` | Colore per importi positivi/conferme, almeno 4,5:1 su bianco | `#15803d` | `#15803d` | deploy del frontend |
| `THEME_NAV_BG` | Colore di sfondo della barra di navigazione; anche colore della barra del browser e dell'app installata (`theme_color` del manifest) | `#2E2A26` | `#2E2A26` | deploy del frontend |
| `THEME_NAV_TEXT` | Colore del testo/voci di menu sulla barra di navigazione, da abbinare a `THEME_NAV_BG` per restare leggibile (almeno 4,5:1) | `#F5C36B` | `#F5C36B` | deploy del frontend |
| `LOGO_FILE` | Nome del file in [`branding/`](../../branding/README.md) da usare come logo e favicon del club, e da cui la build ricava le icone dell'app installata. Col modulo Ricevute serve anche un PNG/JPEG omonimo, che il PDF stampa in intestazione. Il deploy si ferma se il file non esiste | `romaasd.svg` | `-` (resta il logo di default) | deploy di backend e frontend |
| `ENABLE_MODULE_TESSERAMENTO` | Attiva il modulo Tesseramento: pagina Tesseramenti, quota nelle Impostazioni e API `/api/tesseramenti`. Attivo **solo** con il valore esatto `true` | `true` | `-` (modulo spento) | deploy di backend e frontend |
| `ENABLE_MODULE_RICEVUTE` | Attiva il modulo Ricevute: pagina Ricevute, emissione delle ricevute in PDF e API `/api/documenti`. Attivo **solo** con il valore esatto `true` | `true` | `-` (modulo spento) | deploy di backend e frontend |
| `ENABLE_MODULE_CALENDARIO` | Attiva il [Calendario degli incontri](calendario.md): pagina Calendario, API `/api/calendario` e `/api/preferenze/calendario`, card *Notifiche* in Impostazioni e le notifiche del calendario (immediate e delle 9:00). Attivo **solo** con il valore esatto `true` | `true` | `-` (modulo spento) | deploy di backend e frontend |
| `CLUB_TIMEZONE` | Fuso orario del club, identificativo IANA: decide "oggi" e le 9:00 delle notifiche del calendario (spec 023). Mai uno scostamento fisso come `+01:00`, che non segue l'ora legale | `Europe/Rome` | `Europe/Rome` | deploy del backend |
| `RECHARGE_MODE` | Come si registra una ricarica del voucher: `free`, `percentage` o `map` (vedi [Ricariche con valore extra](voucher-tesseramento-ricevute.md#ricariche-con-valore-extra)). Un valore non riconosciuto vale `free` | `map` | `free` | deploy di backend e frontend |

I colori e il logo non richiedono una nuova build: cambiano al successivo deploy del frontend.

Lo stesso vale per i moduli opzionali: si accendono e si spengono cambiando la Variable e rifacendo il
deploy dei due moduli interessati (backend **e** frontend — il backend decide cosa serve, il frontend cosa
mostrare). Il database resta completo in ogni caso: spegnere un modulo non cancella nulla e riaccenderlo
ritrova tutto lo storico.

Nessun secret aggiuntivo serve per il registry immagini: le pipeline si autenticano su `ghcr.io` con il
`GITHUB_TOKEN` automatico di Actions (permesso `packages: write`, già configurato nei workflow).

## Approvazioni del rilascio

Su `main`, dopo il deploy in `development`, la Pipeline si ferma in attesa di un'approvazione prima di Tag e
di una per ciascun club prima di Promote (vedi [Pipeline](pipeline-ci-cd.md#approvazioni-del-rilascio)).
Le attese sono Environment **dedicati e vuoti**, separati da quelli dei club. Configurazione una tantum:

1. **Variable di repository `CLUBS`** (Settings → Secrets and variables → Actions → Variables, scheda
   *Repository*, non un Environment): l'elenco dei club a cui proporre ogni rilascio, come array JSON di
   nomi di Environment, es. `["romaasd","milanoasd"]`. Vuota o assente = dopo Tag non parte nessun Promote.
   `development` non è ammesso. Un club fuori dall'elenco si aggiorna lanciando Promote a mano.
2. **Environment `approvazione-tag`** (Settings → Environments → New environment):
   - *Required reviewers*: aggiungi chi approva i rilasci;
   - *Prevent self-review*: **disattivato**, altrimenti chi fa il push non può approvare la propria run;
   - *Deployment branches and tags*: *Selected branches*, solo `main`;
   - nessuna Variable, nessun Secret.
3. **Un Environment `approvazione-<club>` per ogni club** in `CLUBS` (es. `approvazione-romaasd`), con le
   stesse impostazioni del punto 2.

Se un Environment di approvazione manca o non ha un revisore, l'attesa corrispondente **fallisce** invece di
passare: GitHub crea al volo, senza protezioni, un Environment che non esiste, e senza questo controllo un
club aggiunto a `CLUBS` verrebbe deployato senza chiedere niente. L'errore nella run dice quale Environment
configurare.

I revisori sugli Environment sono disponibili con tutti i piani GitHub sui repository **pubblici**; su un
repository privato dipendono dal piano. Se in Settings → Environments non compare *Required reviewers*, il
piano non li prevede per questo repository.

