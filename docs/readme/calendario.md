# Calendario degli incontri

Modulo opzionale (`ENABLE_MODULE_CALENDARIO`), decisa nella
[spec 023](../../specs/023-calendario-degli-incontri.md). Gli istruttori
**programmano** gli incontri futuri; soci e admin li consultano. È separato
dagli incontri registrati (pagina Incontri e Resoconto), che restano il posto
in cui si addebita e si rendiconta: uno slot non diventa un incontro da solo.

## Slot

Uno **slot** è un giorno, un orario da/a a quarti d'ora (oppure **tutto il
giorno**, senza orari), un'attività e almeno un socio, di un solo istruttore.

| Chi | Vede | Scrive |
|---|---|---|
| Socio | solo gli slot a cui partecipa, con attività e istruttore, **senza** gli altri partecipanti | niente |
| Istruttore | solo i propri slot, con i soci | crea, modifica, elimina i propri, nelle attività a cui è abilitato |
| Admin | gli slot di tutti, con i soci; un filtro per istruttore | solo i propri, se è anche istruttore |

Regole, tutte controllate dal backend:

- **Nessuna sovrapposizione**: un istruttore non ha due slot sovrapposti, e un
  socio non può stare in due slot sovrapposti, anche di istruttori diversi. Se
  un socio è già impegnato lo slot non si salva (409), e la risposta dice chi e
  in quale orario; il frontend lo mostra nella finestra. Uno slot di tutto il
  giorno si sovrappone a ogni altro slot di quel giorno.
- **Quando si cambia**: uno slot si crea anche per oggi; si modifica fino al
  **giorno prima**; il giorno stesso si può solo eliminare; i giorni passati
  sono in sola lettura.
- **Soci e attività con slot futuri** non si eliminano (socio: 400, attività:
  409). Con soli slot passati sì: i legami passati spariscono con loro.

Il controllo delle sovrapposizioni e la scrittura stanno in una transazione
con un advisory lock globale del calendario: due istruttori che salvano insieme
lo stesso socio non possono passare entrambi.

## Orari e fuso

Gli slot sono **orari da muro** (`DATE` + `TIME`, senza fuso), come le altre
date di Clubby. Il fuso del club serve solo a decidere che giorno è oggi e
quando sono le 9:00: `Europe/Rome` per default, cambiabile con la variabile
`CLUB_TIMEZONE` (identificativo IANA, mai uno scostamento fisso).

## Colori degli istruttori

Ogni istruttore ha un colore, uguale per tutti i ruoli, scelto da una
**tavolozza fissa di 12** (`TAVOLOZZA` in `colori.service.ts`: distinti fra
loro anche per chi non distingue rosso e verde, contrasto almeno 4,5:1 col
bianco e sulla propria tinta chiara) e **unico nel
club** (vincolo `UNIQUE` in `istruttore_colore`). Chi diventa istruttore riceve
il primo colore libero alla prima lettura dell'elenco istruttori; l'admin lo
cambia da Impostazioni › *Abilitazioni degli istruttori*, colonna Colore. Un
colore lasciato da chi non è più istruttore si libera da solo. Oltre i 12
istruttori, chi resta senza è grigio (`#6b7280`). Se la tavolozza cambia, un
colore salvato che non c'è più conta come assente e viene sostituito col primo
libero: non serve una migrazione.

## Notifiche

Solo **push**, nell'app installata, con `urgency: normal` come le ricevute.
Si attivano per account dalla card *Notifiche* di Impostazioni (prova "L'hai
vista?" della spec 019). Le rotte `/api/push/*` esistono col modulo Ricevute
**o** col modulo Calendario; le notifiche del calendario partono solo col
modulo Calendario.

- **Immediate**, ai soci dello slot, al salvataggio: nuovo incontro, spostato
  (giorno o orario), cambiato (attività), tolto dallo slot, annullato. Toccando
  la notifica si apre il calendario su quel giorno.
- **Programmate**, una volta al giorno alle 9:00 del club:
  - **riepilogo** per l'istruttore che lo attiva: gli slot di oggi (spento per default);
  - **promemoria** per il socio che sceglie con quanti giorni di anticipo
    (1–7, per default nessuno). Uno slot creato o spostato dopo le 9:00 di un
    giorno non riceve il promemoria di quel giorno: l'avviso immediato è già arrivato.

Il giro delle 9:00 gira **dentro il backend** (`service/calendario/batch.ts`):
un timer controlla ogni minuto se l'ora è passata e se il giro di oggi manca
nella tabella `calendario_batch`; all'avvio recupera quello saltato. Ogni
notifica si prenota in `calendario_notifica_inviata` prima di partire, quindi
con più repliche o con un riavvio a metà nessuno la riceve due volte. Un errore
nel giro finisce nel log e non ferma le API.

`CALENDARIO_ORA_BATCH` e `CALENDARIO_INTERVALLO_MS` cambiano ora e frequenza
del controllo: servono ai test, in cluster non si impostano.

## Interfaccia

La vista è [FullCalendar 7](https://fullcalendar.io) (MIT; viste timegrid e
daygrid, interaction), con barra dei comandi, finestra dello slot e striscia dei
giorni scritte nell'app. Su computer: Giorno, Settimana, Mese. Su telefono:
la striscia della settimana, che si apre sul mese intero, e sotto il giorno
scelto.
