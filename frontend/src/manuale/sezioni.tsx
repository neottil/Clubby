/**
 * Testo della pagina Manuale, diviso in sezioni (spec 005).
 *
 * Ogni sezione dichiara a chi si rivolge con `visibile`; la pagina filtra e
 * rende, senza sapere niente del contenuto. Chi cambia cosa vede un ruolo, o
 * il nome di una pagina, di una card o di un pulsante, aggiorna anche questo
 * file: un'istruzione che nomina un pulsante che non c'è più manda fuori
 * strada chi la segue.
 *
 * I nomi dell'interfaccia stanno in grassetto e scritti esattamente come a
 * video, perché chi legge li cerca con l'occhio.
 */

import type { ReactNode } from 'react';
import type { ModalitaRicarica, Moduli } from '../config';
import ModalitaRicariche from './ModalitaRicariche';
import {
  CalendarX, Check, ChevronsDown, Eye, HandCoins, History, IdCard, KeyRound, Link, List, Lock,
  LockOpen, LogOut, MailCheck, MailWarning, Pencil, Plus, Send, SquarePen, Trash2, Unlink, X,
} from 'lucide-react';
import Pulsante from './Pulsante';
import { config } from '../config';
import { istruzioni } from '../utils/notifiche';

export interface ContestoManuale {
  admin: boolean;
  istruttore: boolean;
  /** null = non ancora saputo: in quel caso le sezioni del socio si mostrano. */
  schedaCollegata: boolean | null;
  moduli: Moduli;
  modalitaRicarica: ModalitaRicarica;
}

export interface Sezione {
  id: string;
  titolo: string;
  /** Gruppo dell'indice: chi legge capisce subito a che titolo vede la sezione. */
  gruppo: 'Per iniziare' | 'I tuoi dati' | 'Istruttore' | 'Amministrazione';
  visibile: (c: ContestoManuale) => boolean;
  contenuto: (c: ContestoManuale) => ReactNode;
}

/** Chi ha (o potrebbe avere) una scheda socio: vede i propri dati. */
const haScheda = (c: ContestoManuale) => c.schedaCollegata !== false;

export const SEZIONI: Sezione[] = [
  // ---------------------------------------------------------------------
  // Per iniziare
  // ---------------------------------------------------------------------
  {
    id: 'scheda-non-collegata',
    titolo: 'Il tuo account non è ancora collegato',
    gruppo: 'Per iniziare',
    visibile: c => !c.admin && c.schedaCollegata === false,
    contenuto: () => (
      <>
        <p>
          Il tuo account esiste, ma non è ancora collegato alla tua <strong>scheda socio</strong>, cioè ai
          dati che l'associazione tiene su di te: voucher, incontri, tesseramenti. Finché non lo è, le pagine
          ti sembreranno vuote, e non è un guasto.
        </p>
        <p>
          Chiedi a un amministratore del club di collegarlo. Appena lo fa, ritrovi qui sotto le istruzioni
          per consultare i tuoi dati.
        </p>
      </>
    ),
  },
  {
    id: 'menu',
    titolo: 'Come muoversi',
    gruppo: 'Per iniziare',
    visibile: () => true,
    contenuto: () => (
      <>
        <p>
          Tutte le pagine si raggiungono dal <strong>menu</strong>, il pulsante con le tre righe in alto a
          destra. Il menu mostra solo le pagine che puoi usare: se una pagina descritta qui non c'è, il tuo
          club non la usa. Il logo in alto a sinistra riporta alla pagina <strong>Voucher</strong>, che è
          la pagina iniziale.
        </p>
        <p>
          In fondo al menu trovi l'email con cui hai fatto l'accesso e il pulsante <Pulsante icona={LogOut} nome='Esci' />.
          La pagina <strong>Info</strong> mostra le versioni dell'applicazione: è utile a chi ti dà assistenza,
          e si apre anche senza aver fatto l'accesso.
        </p>
        <p>
          Gli elenchi lunghi si caricano a blocchi: in fondo alla tabella un contatore dice quante righe
          vedi sul totale, e <Pulsante icona={ChevronsDown} nome='Carica altri' /> aggiunge le successive. Ricerca, filtri e totali
          valgono sempre sull'intero elenco, non solo sulle righe già a video.
        </p>
        <p>
          Gli elenchi degli incontri e delle ricevute emesse partono dall'<strong>anno in corso</strong>:
          accanto alle date lo ricorda la scritta <strong>Senza date: solo il {new Date().getFullYear()}</strong>.
          Per un anno passato imposta <strong>Dal</strong> e <strong>Al</strong>: con le date l'elenco le
          segue, in qualsiasi anno. <Pulsante icona={CalendarX} nome='Azzera date' /> riporta all'anno in corso.
        </p>
        <p>
          Nei moduli i campi con l'asterisco (<strong>*</strong>) sono obbligatori. Premendo{' '}
          <strong>Invio</strong> in un campo (o <strong>Vai</strong> sulla tastiera del telefono) il modulo si
          salva, come col pulsante; nelle note Invio va a capo. Il pulsante di salvataggio è sempre attivo: se
          manca qualcosa o un valore non va, sotto il campo compare un messaggio che dice come correggerlo, e
          il cursore va sul primo campo da sistemare. Gli <strong>importi</strong> si scrivono con la virgola
          o col punto, con al più due decimali: <strong>12,50</strong> o <strong>12.5</strong>.
        </p>
        <p>
          Tutto si fa anche da tastiera: <strong>Tab</strong> passa da un controllo all'altro,{' '}
          <strong>Esc</strong> chiude finestre e menu, e nei campi Socio e Attività le frecce scelgono fra le
          proposte e Invio conferma. I messaggi di errore restano finché non li chiudi con la ×; quelli di
          conferma spariscono da soli dopo 20 secondi.
        </p>
        <p>
          Quando il club chiude un anno, le sue righe restano consultabili ma non si modificano più: al posto
          dei pulsanti compare <strong>Anno chiuso</strong>, e le date di quell'anno non si possono più
          scegliere.
        </p>
      </>
    ),
  },

  {
    id: 'installare-app',
    titolo: 'Installare l\'app sul telefono',
    gruppo: 'Per iniziare',
    visibile: () => true,
    contenuto: () => (
      <>
        <p>
          Puoi aggiungere l'applicazione alla schermata Home del telefono, con il nome e il logo del tuo
          club: si apre a tutto schermo come un'app, senza passare dal browser. Non serve nessuno store.
        </p>
        <h4 style={stili.sottotitolo}>Android</h4>
        <p>
          Apri l'indirizzo del club con Chrome. Il browser propone da solo di installare l'app; se non lo
          fa, apri il <strong>menu</strong> dell'applicazione e scegli <strong>Installa l'app</strong>. La
          voce c'è solo finché l'app non è installata.
        </p>
        <h4 style={stili.sottotitolo}>iPhone e iPad</h4>
        <p>
          Apri l'indirizzo del club con Safari, tocca <strong>Condividi</strong> (il quadrato con la freccia
          verso l'alto, nella barra di Safari o nel menu <strong>···</strong>) e poi{' '}
          <strong>Aggiungi alla schermata Home</strong>. Un avviso in fondo alla pagina lo ricorda finché non
          lo chiudi; per rivederlo, apri il <strong>menu</strong> e scegli <strong>Installa l'app</strong>.
          Sull'iPhone l'app installata non vede l'accesso fatto in Safari: la prima volta che la
          apri ti chiede di accedere di nuovo.
        </p>
        <h4 style={stili.sottotitolo}>Restare collegati</h4>
        <p>
          Nella pagina di accesso, <strong>Resta collegato su questo dispositivo</strong> tiene aperta la
          sessione anche dopo aver chiuso l'app o il browser, fino a 30 giorni dall'ultimo utilizzo. Senza,
          la sessione si chiude con la scheda o con l'app. Non sceglierlo su un computer usato da altri.{' '}
          <Pulsante icona={LogOut} nome='Esci' /> chiude la sessione su questo dispositivo, in tutte le schede aperte.
        </p>
        <h4 style={stili.sottotitolo}>Aggiornamenti e connessione</h4>
        <p>
          Quando il club pubblica una versione nuova, in alto compare <strong>È disponibile una nuova
          versione</strong>: tocca <strong>Aggiorna</strong> quando hai finito quello che stai facendo. Senza
          connessione l'app si apre lo stesso ma avvisa che sei offline: i dati arrivano sempre dal club, e
          finché la rete non torna non si aggiornano.
        </p>
      </>
    ),
  },

  // ---------------------------------------------------------------------
  // I tuoi dati — chiunque abbia una scheda socio
  // ---------------------------------------------------------------------
  {
    id: 'il-tuo-voucher',
    titolo: 'Il tuo voucher e i movimenti',
    gruppo: 'I tuoi dati',
    visibile: haScheda,
    contenuto: c => (
      <>
        <p>
          Il <strong>voucher</strong> è il credito prepagato con cui paghi gli incontri. Nella pagina{' '}
          <strong>Voucher</strong>, in cima, la card <strong>Il tuo voucher</strong> mostra il{' '}
          <strong>Saldo residuo</strong>, la data da cui è <strong>Attivo dal</strong> e
          l'<strong>Ultima ricarica</strong>, con data e importo.
        </p>
        <p>
          Il pulsante <Pulsante icona={List} nome='Movimenti' /> apre l'elenco di tutto ciò che è entrato e uscito: le{' '}
          <strong>ricariche</strong> (il credito acquistato, in positivo) e gli <strong>addebiti</strong>{' '}
          (gli incontri pagati con il voucher{c.moduli.tesseramento && ' e le quote del tesseramento'}, in negativo). Da un addebito di un incontro, con <Pulsante icona={Eye} nome='Dettaglio incontro' />, si apre il dettaglio
          dell'incontro che lo ha generato. Se il club riconosce un credito in più sulle ricariche, sotto
          il credito ricevuto è indicato l'importo che hai pagato.
        </p>
        <p>
          Se leggi <strong>Non hai un voucher attivo</strong>, paghi gli incontri{c.moduli.tesseramento && ' e la tessera'} a parte: chiedi al club
          se vuoi attivarne uno.
        </p>
        {c.moduli.tesseramento && (
          <p>
            Accanto al voucher (sopra, su un telefono) la card <strong>La tua tessera</strong> mostra il{' '}
            <strong>Numero</strong> della tua tessera, lo stato del tesseramento (attivo, in scadenza,
            scaduto o mai tesserato), la <strong>Scadenza</strong> e la data dell'<strong>Ultimo rinnovo</strong>.
            Su uno schermo largo le due card sono alte uguali, e l'elenco dei movimenti si apre sotto
            entrambe, a tutta larghezza.
          </p>
        )}
      </>
    ),
  },
  {
    id: 'i-tuoi-incontri',
    titolo: 'I tuoi incontri',
    gruppo: 'I tuoi dati',
    // L'admin, in Incontri, vede gli incontri di tutti: la sua sezione è in
    // Amministrazione.
    visibile: c => haScheda(c) && !c.admin,
    contenuto: c => (
      <>
        <p>
          La pagina <strong>Incontri</strong> elenca gli incontri a cui hai partecipato, in sola lettura:
          data, attività, istruttore e costo. Puoi cercare, filtrare per attività e per periodo, e ordinare
          le colonne facendo clic sull'intestazione. Il pulsante <Pulsante icona={Eye} nome='Visualizza' /> apre le note
          dell'incontro, quando ci sono.
        </p>
        {c.istruttore && (
          <p>
            Da istruttore, qui trovi solo gli incontri a cui hai partecipato <em>come socio</em>. Quelli che
            tieni tu sono nella pagina <strong>Resoconto</strong>.
          </p>
        )}
      </>
    ),
  },
  {
    id: 'il-tuo-tesseramento',
    titolo: 'Il tuo tesseramento',
    gruppo: 'I tuoi dati',
    visibile: c => c.moduli.tesseramento && haScheda(c) && !c.admin,
    contenuto: c => (
      <>
        <p>
          La pagina <strong>Tesseramenti</strong> ti dice quando scade il tuo tesseramento al club e mostra
          lo storico dei rinnovi, con la data, la nuova scadenza, il numero della tessera e la quota pagata. I rinnovi li registra
          l'associazione: se la data non torna, chiedi a un amministratore.
        </p>
        <p>
          Se hai un voucher, la quota si scala dal tuo credito come un incontro, e la trovi fra i{' '}
          <strong>Movimenti</strong> del voucher. Senza voucher la paghi a parte
          {c.moduli.ricevute && <>, e la ricevuta la comprende insieme agli incontri; nello storico, al posto della ricevuta, i rinnovi pagati con il voucher dicono <strong>Dal voucher</strong></>}.
        </p>
      </>
    ),
  },
  {
    id: 'le-tue-ricevute',
    titolo: 'Le tue ricevute',
    gruppo: 'I tuoi dati',
    visibile: c => c.moduli.ricevute && haScheda(c),
    contenuto: c => (
      <>
        <p>
          Quando il club emette una ricevuta per un tuo pagamento, la riga che l'ha generata mostra nella
          colonna <strong>Ricevuta</strong> un codice come <strong>2026_12</strong> (anno e numero). Facendo
          clic sul codice scarichi il PDF.
        </p>
        <p>
          Il codice compare dove nasce un pagamento: nei <strong>Movimenti</strong> del tuo voucher (le
          ricariche), negli <strong>Incontri</strong> pagati a parte
          {c.moduli.tesseramento && <>, e nei rinnovi della pagina <strong>Tesseramenti</strong></>}. Una
          riga senza codice non è ancora stata documentata.
        </p>
        <p>
          Il club può anche mandarti la ricevuta: per email, all'indirizzo della tua scheda socio con il PDF
          allegato, oppure come notifica sul telefono, se lo scegli (vedi{' '}
          <a href="#ricevute-sul-telefono">Ricevere le ricevute sul telefono</a>). Se un'email non la trovi,
          guarda nello spam: in ogni caso la ricevuta resta scaricabile da qui.
        </p>
      </>
    ),
  },
  {
    id: 'ricevute-sul-telefono',
    titolo: 'Ricevere le ricevute sul telefono',
    gruppo: 'I tuoi dati',
    visibile: c => c.moduli.ricevute && haScheda(c),
    contenuto: () => (
      <>
        <p>
          Nel menu, <strong>Impostazioni</strong> › card <strong>Le tue ricevute</strong>, scegli come ricevere
          le ricevute che il club ti emette: <strong>Email</strong> (all'indirizzo della tua scheda) oppure{' '}
          <strong>Notifica nell'app</strong>. Con la notifica, quando il club ti manda una ricevuta ti arriva
          un avviso sul telefono con il nome del club e il numero della ricevuta; toccandolo si apre l'app, e{' '}
          <strong>Apri la ricevuta</strong> mostra il PDF.
        </p>
        <p>
          La notifica si sceglie solo dall'<strong>app installata</strong> (vedi{' '}
          <a href="#installare-app">Installare l'app sul telefono</a>): aperta nel browser, l'opzione è spenta e
          ti dice perché. Su iPhone serve iOS 16.4 o successivo.
        </p>
        <p>
          Scegli <strong>Notifica nell'app</strong> e tocca <strong>Attiva le notifiche</strong>: il telefono
          chiede il permesso (rispondi <strong>Consenti</strong>), poi ti arriva una notifica di prova. Se l'hai
          vista, tocca <strong>Sì, l'ho vista</strong> e la scelta è salvata. Finché la prova non riesce, le
          ricevute continuano ad arrivarti per email.
        </p>
        <p>Se la notifica di prova non compare:</p>
        <p><strong>Su iPhone</strong></p>
        <ul style={stili.elenco}>
          {istruzioni('iphone', config.tenantName).map(r => <li key={r}>{r}</li>)}
        </ul>
        <p><strong>Su Android</strong></p>
        <ul style={stili.elenco}>
          {istruzioni('android', config.tenantName).map(r => <li key={r}>{r}</li>)}
        </ul>
        <p>
          Poi torna nella card e tocca <strong>Riprova</strong>. Le notifiche arrivano a tutti i dispositivi
          su cui le hai attivate: la card li elenca, ne toglie uno con <Pulsante icona={Trash2} nome='Togli' />{' '}
          e ti fa mandare una <strong>notifica di prova</strong> quando vuoi. Con{' '}
          <Pulsante icona={LogOut} nome='Esci' /> il telefono smette di riceverle finché non rientri. Se togli
          il permesso dalle impostazioni del telefono, all'apertura dell'app compare un avviso con{' '}
          <strong>Riattivale</strong>.
        </p>
      </>
    ),
  },

  {
    id: 'il-tuo-calendario',
    titolo: 'Il calendario dei tuoi incontri',
    gruppo: 'I tuoi dati',
    // L'admin vede il calendario di tutti: la sua sezione è in Amministrazione.
    visibile: c => c.moduli.calendario && haScheda(c) && !c.admin,
    contenuto: c => (
      <>
        <p>
          La pagina <strong>Calendario</strong> mostra gli incontri in programma a cui l'istruttore ti ha
          inserito, con giorno, orario, attività e istruttore. Gli altri partecipanti non li vedi. Ogni
          istruttore ha un suo colore, lo stesso per tutti.
        </p>
        <p>
          Sul computer scegli <strong>Giorno</strong>, <strong>Settimana</strong> o <strong>Mese</strong>; sul
          telefono, in alto c'è la settimana: tocca un giorno per vederlo, e <strong>Mostra il mese</strong>{' '}
          apre il mese intero. Un pallino sotto un giorno vuol dire che quel giorno hai un incontro. Tocca un
          incontro per i dettagli. Gli incontri di tutto il giorno sono una barra in alto.
        </p>
        <p>
          Le frecce accanto al titolo passano al periodo precedente o successivo, e <strong>Oggi</strong> ti
          riporta a oggi. Nel mese, un giorno con più di tre incontri mostra <strong>+N</strong>: toccalo, o
          tocca il giorno, per aprirlo.
        </p>
        <p>
          Il calendario lo scrivono gli istruttori: se un orario non ti va bene, parlane con il tuo.
          {c.istruttore && <> Da istruttore, qui vedi anche i tuoi slot: vedi <a href="#istruttore-calendario">Programmare gli incontri</a>.</>}
        </p>
        <p>
          Se hai attivato le notifiche (vedi <a href="#notifiche-calendario">Le notifiche del calendario</a>), ti
          arriva un avviso quando vieni inserito in un incontro, quando cambia giorno, orario o attività,
          quando viene annullato o quando vieni tolto.
        </p>
      </>
    ),
  },
  {
    id: 'notifiche-calendario',
    titolo: 'Le notifiche del calendario',
    gruppo: 'I tuoi dati',
    visibile: c => c.moduli.calendario,
    contenuto: c => (
      <>
        <p>
          Gli avvisi del calendario arrivano come notifica nell'<strong>app installata</strong> (vedi{' '}
          <a href="#installare-app">Installare l'app sul telefono</a>). Si attivano dal menu,{' '}
          <strong>Impostazioni</strong> › card <strong>Notifiche</strong>: tocca{' '}
          <strong>Attiva le notifiche su questo dispositivo</strong>, rispondi <strong>Consenti</strong> al
          permesso e conferma con <strong>Sì, l'ho vista</strong> la notifica di prova. Se non compare, la card
          dice cosa controllare sul telefono
          {c.moduli.ricevute && haScheda(c) && <>, come in <a href="#ricevute-sul-telefono">Ricevere le ricevute sul telefono</a></>}.
        </p>
        <p>
          La card elenca i dispositivi con le notifiche attive: ne togli uno con{' '}
          <Pulsante icona={Trash2} nome='Togli' />. Gli avvisi su un incontro creato, spostato, cambiato o
          annullato arrivano subito, a tutti i tuoi dispositivi. Se sul telefono togli il permesso delle
          notifiche all'app, all'apertura un avviso in cima lo dice: <strong>Riattivale</strong> porta alla card. Nella stessa card scegli
          quelli del mattino, mandati ogni giorno a un'ora fissa:
        </p>
        <ul style={stili.elenco}>
          {haScheda(c) && (
            <li>
              <strong>Promemoria degli incontri</strong>: con quanti giorni di anticipo (da{' '}
              <strong>Il giorno prima</strong> a <strong>7 giorni prima</strong>) ricevere un avviso degli
              incontri a cui partecipi. Per default nessuno.
            </li>
          )}
          {c.istruttore && (
            <li>
              <strong>Riepilogo del giorno</strong>, per gli istruttori: ogni mattina gli incontri che tieni
              oggi, solo nei giorni in cui ne hai. Per default è spento.
            </li>
          )}
        </ul>
      </>
    ),
  },

  // ---------------------------------------------------------------------
  // Istruttore
  // ---------------------------------------------------------------------
  {
    id: 'istruttore-calendario',
    titolo: 'Programmare gli incontri: il Calendario',
    gruppo: 'Istruttore',
    visibile: c => c.moduli.calendario && c.istruttore,
    contenuto: c => (
      <>
        <p>
          Nella pagina <strong>Calendario</strong> programmi i tuoi <strong>slot</strong>: un giorno, un orario
          (o <strong>Tutto il giorno</strong>), un'attività fra quelle a cui sei abilitato e almeno un socio.
          {c.admin
            ? ' Vedi anche gli slot degli altri istruttori, in sola lettura: cambi solo i tuoi.'
            : ' Vedi solo i tuoi slot: quelli degli altri istruttori non compaiono.'}
        </p>
        <p>
          Nei tuoi slot leggi l'attività e i cognomi dei soci
          {c.admin ? '; in quelli degli altri, prima il cognome dell\'istruttore e poi l\'attività.' : '.'}
        </p>
        <p>
          Per crearne uno, in <strong>Giorno</strong> o <strong>Settimana</strong>, trascina sulla griglia
          l'orario che vuoi (un clic propone un'ora; sul telefono tieni premuto prima di trascinare), oppure
          usa <Pulsante icona={Plus} nome='Nuovo slot' />. Gli orari vanno a quarti d'ora. Nella finestra scegli
          l'attività e cerca i soci da aggiungere; ognuno si toglie con la sua <strong>×</strong>. Salva con{' '}
          <Pulsante icona={Check} nome='Salva' />.
        </p>
        <p>
          Uno slot si modifica fino al <strong>giorno prima</strong>: toccalo per aprirlo, oppure trascinalo
          su un altro orario o allungalo dal bordo in basso. Si sposta solo a un giorno da domani in poi. <strong>Il giorno stesso</strong> non si modifica
          più, si può solo eliminare con <Pulsante icona={Trash2} nome='Elimina slot' />; i giorni passati
          restano in sola lettura.
        </p>
        <p>
          Non puoi avere due slot sovrapposti, e un socio non può stare in due slot nello stesso orario: se
          un socio è già impegnato, Clubby te lo dice e lo slot non si salva. Toglilo, o scegli un altro
          orario. Uno slot di tutto il giorno si sovrappone a ogni altro slot di quel giorno.
        </p>
        <p>
          Quando salvi, sposti o elimini uno slot, i soci con le notifiche attive ricevono un avviso subito;
          anche chi togli dallo slot.
        </p>
        <p>
          Lo slot è solo il programma: l'incontro, con costo e addebito, si registra come sempre dalla pagina{' '}
          {c.admin ? <strong>Incontri</strong> : <strong>Resoconto</strong>}.
        </p>
      </>
    ),
  },
  {
    id: 'istruttore-soci-voucher',
    titolo: 'Soci e voucher dei soci',
    gruppo: 'Istruttore',
    // L'admin vede e gestisce tutto: le sue sezioni lo coprono già.
    visibile: c => c.istruttore && !c.admin,
    contenuto: () => (
      <>
        <p>
          La pagina <strong>Soci</strong> elenca i soci del club, con il solo nominativo: ti serve per
          sapere chi c'è quando registri un incontro.
        </p>
        <p>
          Nella pagina <strong>Voucher</strong>, sotto il tuo voucher, la tabella mostra i voucher di tutti
          i soci con il <strong>saldo residuo</strong>, per sapere prima di un incontro se il credito basta.
          I movimenti degli altri soci invece non li vedi: sono affari loro e dell'associazione. I tuoi li
          trovi nella card <strong>Il tuo voucher</strong>, come descritto sopra.
        </p>
      </>
    ),
  },
  {
    id: 'istruttore-resoconto',
    titolo: 'Gli incontri che tieni: la pagina Resoconto',
    gruppo: 'Istruttore',
    // Un admin istruttore non ha la pagina Resoconto: consulta gli stessi
    // dati da Resoconti, scegliendo sé stesso (vedi la sezione relativa).
    visibile: c => c.istruttore && !c.admin,
    contenuto: () => (
      <>
        <p>
          Puoi comparire in un incontro in due modi, e l'applicazione li tiene separati: in{' '}
          <strong>Incontri</strong> quelli a cui partecipi come socio, in <strong>Resoconto</strong> quelli
          che tieni come istruttore.
        </p>
        <p>
          In <strong>Resoconto</strong> registri un incontro con <strong>+ Nuovo incontro</strong>: scegli il
          socio, la data e l'attività. Il costo viene proposto dal listino e puoi correggerlo; le note si
          scrivono in testo semplice o, spuntando <strong>Markdown</strong>, con titoli ed elenchi. Puoi
          scegliere solo le attività a cui il club ti ha abilitato: se ne manca una, chiedila a un
          amministratore. Se il socio ha un voucher, il costo gli viene addebitato da solo; se il saldo
          resta o finisce sotto zero ti viene chiesta una conferma, e confermando l'incontro si registra
          comunque.
        </p>
        <p>
          Per una lezione con più soci spunta <strong>Incontro di gruppo</strong>: compila data, attività e
          costo, scegli un socio, scrivi la sua nota e premi <strong>Aggiungi</strong>. Il socio compare nel
          riquadro <strong>Gruppo</strong>, e da lì in poi data, attività e costo restano quelli per tutti;
          ripeti per ogni socio, con la sua nota. Con la × togli un socio dal gruppo. <strong>Salva
          gruppo</strong> registra un incontro per ciascuno, con un solo avviso per tutti i soci che
          andrebbero in negativo. Se qualcuno non si registra, nel riquadro resta solo lui con il motivo:
          salvando di nuovo si riprova solo quello. Dopo il salvataggio ogni incontro è a sé, e si
          modifica o si elimina da solo.
        </p>
        <p>
          Con <Pulsante icona={Pencil} nome='Modifica' /> ed <Pulsante icona={Trash2} nome='Elimina' /> correggi un incontro registrato per
          errore. I filtri per attività e periodo aggiornano numero e costo complessivo degli incontri,
          scritti nella riga dei filtri: è il conteggio del tuo lavoro nel periodo scelto.
        </p>
        <p>
          Quando il club ti ha riconosciuto un incontro, la riga dice <strong>Rendicontato</strong> e non si
          può più modificare né eliminare; lo stesso vale per <strong>In ricevuta</strong>. Per correggere un
          errore contattare l'amministratore. Spegnendo lo switch{' '}
          <strong>Mostra anche gli incontri già rendicontati</strong> li nascondi, e resta solo ciò che
          il club deve ancora riconoscerti.
        </p>
      </>
    ),
  },

  // ---------------------------------------------------------------------
  // Amministrazione
  // ---------------------------------------------------------------------
  {
    id: 'admin-soci',
    titolo: 'Soci',
    gruppo: 'Amministrazione',
    visibile: c => c.admin,
    contenuto: c => (
      <>
        <p>
          La pagina <strong>Soci</strong> è l'anagrafica: <strong>+ Nuovo socio</strong> crea una scheda,{' '}
          <Pulsante icona={Pencil} nome='Modifica' /> ed <Pulsante icona={Trash2} nome='Elimina' /> la correggono o la tolgono. Una scheda socio
          e un account sono due cose diverse: la scheda è la persona per l'associazione, l'account è il
          modo di entrare nell'applicazione. Si collegano dalle Impostazioni (vedi sotto).
        </p>
        <p>
          Il <strong>telefono</strong> lo puoi scrivere come vuoi, con o senza spazi, punti o trattini:
          Clubby lo salva senza e lo mostra come <strong>333 123 4567</strong> (<strong>+39 333 123 4567</strong>{' '}
          se c'è il prefisso). Lettere e note non sono ammesse: vanno nel campo Note. Per cercare un socio dal
          numero bastano le cifre che ricordi, anche le ultime, con o senza spazi.
        </p>
        {c.moduli.tesseramento && (
          <p>
            La colonna <strong>N° tessera</strong> riporta il numero dell'ultimo tesseramento di ogni socio;
            la ricerca trova un socio anche per numero di tessera.
          </p>
        )}
        <p>
          Si elimina solo una scheda senza storico: un socio con almeno un incontro, un movimento sul voucher
          {c.moduli.tesseramento && ' o un tesseramento'}, di qualsiasi anno, non si può eliminare, perché
          cancellarlo si porterebbe dietro i suoi dati. Il messaggio dice quanti ne ha.
        </p>
      </>
    ),
  },
  {
    id: 'admin-voucher',
    titolo: 'Voucher e ricariche',
    gruppo: 'Amministrazione',
    visibile: c => c.admin,
    contenuto: c => (
      <>
        <p>
          Nella pagina <strong>Voucher</strong> vedi i voucher di tutti i soci. <strong>+ Nuovo voucher</strong>{' '}
          ne crea uno per un socio che non lo ha: nasce senza credito, e subito dopo si apre la ricarica con
          cui registrare quanto ha pagato. La spunta <strong>Importa il saldo di un voucher già esistente</strong>{' '}
          serve solo all'avvio, per portare in Clubby un credito venduto prima: non è un incasso e non
          finisce nelle ricevute.
        </p>
        <p>
          Su ogni riga, <Pulsante icona={List} nome='Movimenti' /> apre ricariche e addebiti del voucher, e{' '}
          <Pulsante icona={HandCoins} nome='Ricarica' /> registra un nuovo acquisto di credito. Gli addebiti non si inseriscono
          a mano: nascono dagli incontri. Se hai una scheda socio, il tuo voucher è nella card in cima.
        </p>
        <h4 style={stili.sottotitolo}>Modalità di ricarica</h4>
        <ModalitaRicariche attiva={c.modalitaRicarica} />
      </>
    ),
  },
  {
    id: 'admin-incontri',
    titolo: 'Incontri',
    gruppo: 'Amministrazione',
    visibile: c => c.admin,
    contenuto: () => (
      <p>
        In <strong>Incontri</strong> vedi e gestisci gli incontri di tutti, con numero e costo complessivo
        del periodo filtrato. Li registri con <strong>+ Nuovo incontro</strong> scegliendo anche
        l'istruttore, anche come <strong>Incontro di gruppo</strong>: aggiungi un socio per volta con
        la sua nota, e <strong>Salva gruppo</strong> registra un incontro per ciascuno. Li correggi con{' '}
        <Pulsante icona={Pencil} nome='Modifica' /> ed <Pulsante icona={Trash2} nome='Elimina' />, finché non sono rendicontati o compresi
        in una ricevuta.
      </p>
    ),
  },
  {
    id: 'admin-resoconti',
    titolo: 'Resoconti e rendicontazione',
    gruppo: 'Amministrazione',
    visibile: c => c.admin,
    contenuto: c => (
      <>
        <p>
          In <strong>Resoconti</strong> scegli un <strong>Istruttore</strong> e vedi gli incontri che ha
          tenuto, con gli stessi filtri e totali della pagina Incontri.
          {c.istruttore && <> Per i tuoi incontri da istruttore, scegli te stesso.</>}
        </p>
        <p>
          Qui segni gli incontri già riconosciuti all'istruttore: li selezioni con le caselle della prima
          colonna (quella in testata li prende tutti) e premi <strong>Rendiconta</strong>. La selezione
          resta anche caricando altri blocchi, e si azzera cambiando un filtro. Di partenza vedi solo ciò
          che resta da rendicontare, di qualsiasi anno: un incontro di dicembre non rendicontato resta qui
          anche a gennaio, in cima alla lista. Lo switch <strong>Mostra anche gli incontri già
          rendicontati</strong> fa tornare gli altri, e da lì l'elenco parte dall'anno in corso, sempre con i
          sospesi degli anni prima in cima, dal più vecchio.
        </p>
        <p>
          La rendicontazione <strong>non si annulla</strong>, e da quel momento l'incontro non si modifica
          né si elimina più: il conteggio su cui l'istruttore è stato pagato deve restare ricostruibile. Per
          correggere un errore contattare l'amministratore.
        </p>
      </>
    ),
  },
  {
    id: 'admin-tesseramenti',
    titolo: 'Tesseramenti',
    gruppo: 'Amministrazione',
    visibile: c => c.admin && c.moduli.tesseramento,
    contenuto: c => (
      <>
        <p>
          In <strong>Tesseramenti</strong> trovi la scadenza di ogni socio, con lo stato (attivo, in scadenza,
          scaduto, mai tesserato) e il filtro per stato. il pulsante con la tessera,{' '}
          <Pulsante icona={IdCard} nome='Rinnova' />, registra un rinnovo; per chi non è mai stato tesserato
          lo stesso pulsante si chiama <strong>Tessera</strong> e registra il primo tesseramento. Si indicano il <strong>Numero di tessera</strong> (obbligatorio: è quello della
          tessera nuova consegnata al socio), la data, la nuova scadenza e la quota, proposta dal valore configurato nelle
          Impostazioni e modificabile. La nuova scadenza deve seguire sia la data del rinnovo sia la scadenza
          precedente.
        </p>
        <p>
          La quota si paga come un incontro. Se il socio ha un voucher si scala da lì, e la finestra lo dice
          sotto la quota, con il saldo prima e dopo; se il saldo andrebbe sotto zero, prima di salvare compare
          la conferma <strong>Voucher in negativo</strong>, come per gli incontri. Se il socio non ha un voucher, la
          quota {c.moduli.ricevute ? <>va fra le voci da registrare in <strong>Ricevute</strong>, e si mette nella stessa ricevuta degli incontri</> : 'si incassa a parte'}.
          Un voucher attivato dopo il rinnovo non cambia niente: quella quota resta pagata a parte.
        </p>
        <p>
          Un numero di tessera appartiene a un solo socio: lo stesso socio può tenerlo da un rinnovo
          all'altro, ma non si può assegnarlo a un altro.
        </p>
        <p>
          <Pulsante icona={History} nome='Storico' /> mostra i rinnovi passati. Sul tesseramento in corso — l'ultimo, se non è
          scaduto — <Pulsante icona={Pencil} nome='Correggi' /> (o <Pulsante icona={Plus} nome='Aggiungi' />, se manca) cambia il numero di
          tessera. I tesseramenti chiusi restano come sono: un socio scaduto
          prende il numero nuovo rinnovando. Anche un rinnovo di un anno chiuso non si corregge più: il
          numero di tessera di quell'anno resta quello.
        </p>
        <p>
          Sull'ultimo rinnovo del socio, se il suo anno è aperto e non è in una ricevuta emessa, lo Storico mostra
          anche <Pulsante icona={SquarePen} nome='Modifica il rinnovo' />, che riapre la finestra del rinnovo per
          correggere data, scadenza, quota e numero, e <Pulsante icona={Trash2} nome='Elimina il rinnovo' />. Se la quota
          era stata scalata dal voucher, il saldo segue: cambia con la quota nuova, e con l'eliminazione la
          quota torna sul voucher. Negli altri casi i due pulsanti non compaiono.
        </p>
      </>
    ),
  },
  {
    id: 'admin-ricevute',
    titolo: 'Ricevute',
    gruppo: 'Amministrazione',
    visibile: c => c.admin && c.moduli.ricevute,
    contenuto: c => (
      <>
        <p>
          La pagina <strong>Ricevute</strong> raccoglie ciò che il club incassa: le ricariche dei voucher
          e, da chi non ha un voucher, gli incontri{c.moduli.tesseramento && ' e le quote di tesseramento'} pagati a parte.
          Gli addebiti sul voucher non ci sono, perché li paga già la ricarica.
        </p>
        <p>
          Prima di tutto va scritta l'<strong>intestazione</strong> delle ricevute, nella card{' '}
          <strong>Ricevute</strong> delle Impostazioni: finché manca, la voce di menu è spenta e il{' '}
          <strong>?</strong> accanto spiega perché.
        </p>
        <p>
          Nella scheda <strong>Crea ricevuta</strong> selezioni le voci di <strong>un solo socio</strong>{' '}
          (una ricevuta è intestata a una persona): i filtri per socio e per periodo aiutano a trovarle, ma
          non sono obbligatori. Con voci di soci diversi <strong>Emetti ricevuta</strong> resta spento. Scrivi la causale e premi{' '}
          <strong>Genera anteprima</strong>: controlla il PDF, poi conferma con <strong>Crea e invia</strong>{' '}
          o con <strong>Crea</strong> (la freccia accanto al bottone sceglie fra i due, vedi sotto). Solo la
          conferma assegna il numero definitivo, che riparte da 1 ogni anno. Alla fine Clubby dice com'è
          andata e chiede se vuoi scaricare il PDF: <strong>Scarica il PDF</strong> lo salva,{' '}
          <strong>Chiudi</strong> no, e lo riapri quando vuoi da <strong>Ricevute emesse</strong>.
        </p>
        <p>
          Una ricevuta emessa <strong>non si annulla e non si elimina</strong>, ed è per questo che esiste
          l'anteprima. Da quel momento le voci comprese non si modificano più. La scheda{' '}
          <strong>Ricevute emesse</strong> conserva tutti i PDF, che anche il socio intestatario può riaprire:
          di partenza mostra quelle dell'anno in corso, e con le date quelle di qualsiasi anno.{' '}
          <strong>Crea ricevuta</strong> invece mostra sempre tutto ciò che resta da registrare, di ogni anno
          non ancora chiuso, con quello degli anni precedenti in cima alla lista, dal più vecchio.
        </p>
        <h4 style={stili.sottotitolo}>Ricevuta libera</h4>
        <p>
          Per chi <strong>non è socio</strong>, ad esempio l'iscritto di un altro club a una gara, c'è il
          pulsante <strong>Ricevuta libera</strong> nella scheda Crea ricevuta. Scrivi l'
          <strong>Intestatario</strong> (una persona, un club, un ente), la <strong>Causale</strong> e le
          righe con data, descrizione e importo: <Pulsante icona={Plus} nome='Aggiungi una riga' /> ne aggiunge una, <Pulsante icona={X} nome='Togli la riga' /> la
          toglie, e il totale si aggiorna mentre scrivi. Poi anteprima e conferma, come per le altre.
        </p>
        <p>
          Numerazione, intestazione e piè di pagina sono gli stessi di ogni ricevuta. Una ricevuta libera
          la vedi e la riapri solo tu: in <strong>Ricevute emesse</strong> ha l'etichetta{' '}
          <strong>non socio</strong>. Per gli incassi di un socio registrati in Clubby usa le voci, così il
          socio ritrova la ricevuta nella sua area.
        </p>
        <h4 style={stili.sottotitolo}>Scaricare le ricevute in uno zip</h4>
        <p>
          In <strong>Ricevute emesse</strong> spunta le ricevute che ti servono e premi{' '}
          <strong>Scarica selezionate</strong>: arrivano tutte in un file zip. Per consegnarle al
          commercialista a fine mese o a fine anno c'è <strong>Scarica per periodo…</strong>: scegli l'
          <strong>Anno</strong> e il <strong>Mese</strong> (o <strong>Tutto l'anno</strong>), la finestra ti
          dice quante sono, e <strong>Scarica</strong> le prende tutte, di ogni socio e anche le libere. Se
          sopra l'elenco hai scelto un socio, prende solo le sue; le date del filtro invece non contano.
        </p>
        <p>
          Nello zip ci sono i PDF così come sono stati emessi, con lo stesso nome che hanno quando li scarichi
          uno per uno, e il file <strong>elenco.csv</strong>: una riga per ricevuta con numero, data,
          intestatario, causale e importo, che si apre con Excel.
        </p>
        <p>
          Le ricevute si possono anche mandare al socio, per email o come notifica nell'app, alla creazione o
          dopo: vedi <a href="#admin-email-ricevute">Email e notifiche per le ricevute</a>.
        </p>
      </>
    ),
  },
  {
    id: 'admin-email-ricevute',
    titolo: 'Email e notifiche per le ricevute',
    gruppo: 'Amministrazione',
    visibile: c => c.admin && c.moduli.ricevute,
    contenuto: () => (
      <>
        <p>
          Ogni socio sceglie come ricevere le sue ricevute: per email o come notifica nell'app (vedi{' '}
          <a href="#ricevute-sul-telefono">Ricevere le ricevute sul telefono</a>). Tu non scegli niente:{' '}
          <strong>Crea e invia</strong> e i reinvii partono come ha scelto il socio. Le email partono dalla
          casella del club, che si configura una volta nella card <strong>Invio email</strong> delle
          Impostazioni (vedi <a href="#admin-invio-email">Invio email</a>).
        </p>
        <p>
          <strong>Crea e invia</strong> è la scelta proposta. Se la ricevuta andrà per email, sotto compare il
          campo <strong>Invia a</strong> con l'email della scheda del socio: puoi cambiarla per questo invio
          senza toccare la scheda. Per una ricevuta libera, o un socio senza email, l'indirizzo va scritto. Se
          andrà come notifica non c'è niente da scrivere. Con <strong>Crea</strong> la ricevuta si emette e
          basta. Quando la ricevuta non si può inviare in nessun modo (casella non configurata e socio senza
          notifiche) c'è solo <strong>Crea</strong>. L'email ha per oggetto <em>Ricevuta numero 12 del 08/12/2026</em>, il <strong>Testo dell'email</strong> (vedi
          sotto) e il PDF allegato; la notifica dice <em>Ricevuta numero 12/2026 disponibile</em>, senza
          importo. Se l'invio non riesce, la ricevuta resta emessa comunque, e si riprova dall'elenco.
        </p>
        <p>
          Se una <strong>notifica non viene consegnata</strong> (il socio ha tolto l'app o le notifiche), lo
          vedi subito dopo l'emissione e dalla riga in Ricevute emesse: il bottone diventa{' '}
          <strong>Riprova la notifica</strong>, e dalla sua freccia puoi scegliere <strong>Invia per email</strong>,
          all'email della scheda (modificabile). L'email vale solo per quella volta: il socio continua a ricevere le prossime come ha
          scelto.
        </p>
        <p>
          Una notifica <strong>consegnata</strong> vuol dire solo che è partita: il socio potrebbe non vederla
          (notifiche silenziate, telefono spento). Se ti dice che non gli è arrivata, apri{' '}
          <Pulsante icona={Send} nome='Invia' /> sulla sua riga in Ricevute emesse, tocca la freccia accanto a{' '}
          <strong>Invia la notifica</strong> e scegli <strong>Invia per email</strong>: compare il campo con
          l'email della scheda. La stessa scelta c'è nel passo finale dopo <strong>Crea e invia</strong>, anche
          dopo <strong>Riprova la notifica</strong>. Anche qui l'email vale solo per quella volta.
        </p>
        <p>
          In <strong>Ricevute emesse</strong> la colonna <strong>Invio</strong> mostra l'ultimo invio:{' '}
          <Pulsante icona={MailCheck} nome='inviata' /> o <Pulsante icona={MailWarning} nome='non riuscita' />,
          con indirizzo (o "come notifica nell'app"), data ed eventuale errore al passaggio del mouse. Nessuna
          icona vuol dire mai inviata. <Pulsante icona={Send} nome='Invia' /> manda (o rimanda) quella
          ricevuta.
        </p>
        <p>
          Per mandarne tante insieme, spunta le ricevute nella prima colonna e premi{' '}
          <strong>Invia selezionate</strong> (al massimo 50 per volta). Ciascuna parte come ha scelto il socio;
          quelle per email senza indirizzo, o senza casella configurata, vengono saltate e mostrate. Le ricevute
          già inviate restano fuori, a meno di spuntare <strong>Includi anche le già inviate</strong>. Alla
          fine vedi l'esito di ognuna, notifiche non consegnate comprese, e quelle non riuscite restano
          selezionate per riprovare.
        </p>
        <h4 style={stili.sottotitolo}>Testo dell'email</h4>
        <p>
          Il corpo delle email si scrive nella card <strong>Ricevute</strong> delle Impostazioni, nel campo{' '}
          <strong>Testo dell'email</strong>, sotto intestazione e piè di pagina, e si salva con{' '}
          <strong>Salva i testi della ricevuta</strong>. È lo stesso per tutte le ricevute: numero e data
          stanno nell'oggetto, che è automatico, e il resto nel PDF allegato.
        </p>
      </>
    ),
  },
  {
    id: 'admin-invio-email',
    titolo: 'Invio email',
    gruppo: 'Amministrazione',
    visibile: c => c.admin && c.moduli.ricevute,
    contenuto: () => (
      <>
        <p>
          La card <strong>Invio email</strong> delle Impostazioni configura la casella da cui Clubby manda le
          email, per ora le ricevute. Usa la casella del club: i campi sono questi.
        </p>
        <ul style={stili.elenco}>
          <li><strong>Server SMTP</strong>: il server di posta in uscita del tuo fornitore.</li>
          <li>
            <strong>Sicurezza</strong> e <strong>Porta</strong>: di solito STARTTLS con porta 587, oppure
            SSL/TLS con porta 465. Cambiando la sicurezza la porta si adegua da sola.
          </li>
          <li><strong>Utente</strong> e <strong>Password</strong>: le credenziali della casella.</li>
          <li>
            <strong>Nome del mittente</strong> e <strong>Indirizzo del mittente</strong>: come appaiono le
            email a chi le riceve. Se l'indirizzo resta vuoto vale l'utente, e le risposte arrivano lì. Usa
            l'indirizzo della casella stessa, o le email finiscono nello spam.
          </li>
        </ul>
        <p>
          La password non si rilegge: il campo resta vuoto, l'etichetta dice{' '}
          <strong>Password (salvata)</strong>, e lasciarlo vuoto la conserva. Premi{' '}
          <strong>Salva la casella</strong>, poi scrivi un indirizzo e premi{' '}
          <Pulsante icona={Send} nome="Invia un'email di prova" />: se non arriva, guarda anche nello spam.
          La prova usa la casella salvata, quindi con modifiche da salvare è spenta.
        </p>
        <p>
          Il testo delle email delle ricevute non si scrive qui: vedi{' '}
          <a href="#admin-email-ricevute">Email e notifiche per le ricevute</a>.
        </p>
        <div style={stili.riquadro}>
          <h4 style={{ ...stili.sottotitolo, marginTop: 0 }}>Esempio: un account Gmail</h4>
          <p style={{ margin: '0 0 8px' }}>
            Gmail non accetta la password normale dell'account: serve una <strong>password per le app</strong>,
            un codice creato apposta per Clubby.
          </p>
          <ol style={stili.elenco}>
            <li>Sull'account Google del club attiva la <strong>Verifica in due passaggi</strong>.</li>
            <li>
              Apri la pagina delle password per le app,{' '}
              <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">
                myaccount.google.com/apppasswords
              </a>
              , crea una password con un nome come <em>Clubby</em> e copia il codice di 16 lettere (gli spazi
              non contano).
            </li>
            <li>
              Nella card: server <code>smtp.gmail.com</code>, Sicurezza <strong>STARTTLS</strong>, porta{' '}
              <code>587</code>, utente l'indirizzo Gmail completo, password la password per le app (
              <strong>non</strong> quella dell'account), indirizzo del mittente lo stesso indirizzo Gmail.
            </li>
            <li>Salva la casella e manda l'email di prova.</li>
          </ol>
          <p style={{ margin: '8px 0 0' }}>
            Se la pagina dice che le password per le app non sono disponibili, manca la verifica in due
            passaggi oppure, con un account Google Workspace, l'amministratore del dominio le ha disattivate.
            Cambiare la password dell'account Google revoca le password per le app: allora ne va creata una
            nuova e salvata nella card.
          </p>
        </div>
      </>
    ),
  },
  {
    id: 'admin-calendario',
    titolo: 'Calendario e colori degli istruttori',
    gruppo: 'Amministrazione',
    visibile: c => c.moduli.calendario && c.admin,
    contenuto: () => (
      <>
        <p>
          La pagina <strong>Calendario</strong> mostra gli slot di tutti gli istruttori, ciascuno nel suo
          colore, con i soci di ogni slot. Il menu <strong>Tutti gli istruttori</strong> ne mostra uno solo.
          Gli slot degli altri sono in sola lettura: se sei anche istruttore, programmi i tuoi come descritto in{' '}
          <a href="#istruttore-calendario">Programmare gli incontri</a>.
        </p>
        <p>
          Il colore di ogni istruttore si sceglie in <strong>Impostazioni</strong> › card{' '}
          <strong>Abilitazioni degli istruttori</strong>, colonna <strong>Colore</strong>: tocca il pallino e
          scegli fra i 12 colori. Un colore è di un solo istruttore: quelli già presi sono spenti, col nome di
          chi li ha. Chi diventa istruttore riceve da solo il primo colore libero; oltre i 12 resta grigio
          finché un colore non si libera.
        </p>
        <p>
          Un socio che è in uno slot di oggi o dei giorni successivi non si può eliminare, e lo stesso vale
          per un'attività: prima l'istruttore lo toglie dallo slot, o elimina lo slot.
        </p>
      </>
    ),
  },
  {
    id: 'admin-impostazioni',
    titolo: 'Impostazioni',
    gruppo: 'Amministrazione',
    visibile: c => c.admin,
    contenuto: c => (
      <>
        <p>La pagina <strong>Impostazioni</strong> è divisa in card, che si aprono e si chiudono:</p>
        <ul style={stili.elenco}>
          {c.moduli.ricevute && c.schedaCollegata === true && (
            <li>
              <strong>Le tue ricevute</strong>, in cima: come ricevi tu le ricevute, se hai una scheda socio
              (vedi <a href="#ricevute-sul-telefono">Ricevere le ricevute sul telefono</a>).
            </li>
          )}
          {c.moduli.calendario && (
            <li>
              <strong>Notifiche</strong>, anch'essa in cima: le notifiche del calendario su questo dispositivo (vedi{' '}
              <a href="#notifiche-calendario">Le notifiche del calendario</a>).
            </li>
          )}
          <li>
            <strong>Ricariche</strong>: la percentuale o i tagli delle ricariche, secondo la modalità del club
            (vedi <a href="#admin-voucher">Voucher e ricariche</a>).
          </li>
          {c.moduli.tesseramento && (
            <li>
              <strong>Tesseramento</strong>: la quota proposta a ogni rinnovo. Cambiarla non tocca i rinnovi
              già registrati.
            </li>
          )}
          {c.moduli.ricevute && (
            <li>
              <strong>Ricevute</strong>: intestazione e piè di pagina dei PDF, che valgono dalla ricevuta
              successiva (quelle già emesse restano come sono), e il <strong>Testo dell'email</strong> con cui
              le ricevute si inviano. L'oggetto è automatico e il PDF è allegato.
            </li>
          )}
          {c.moduli.ricevute && (
            <li>
              <strong>Invio email</strong>: la casella da cui Clubby manda le email, per ora le ricevute, con
              l'email di prova. Come si compila, con l'esempio di Gmail: vedi{' '}
              <a href="#admin-invio-email">Invio email</a>.
            </li>
          )}
          <li>
            <strong>Attività</strong>: il listino, con nome e costo proposto negli incontri. Un'attività già
            usata non si cancella: si disattiva con <Pulsante icona={Lock} nome='Disattiva' /> (e <Pulsante icona={LockOpen} nome='Riattiva' /> la rimette), e resta
            leggibile sugli incontri passati.
          </li>
          <li>
            <strong>Abilitazioni degli istruttori</strong>: per ogni istruttore, le attività che può tenere.
            Un istruttore non può registrare incontri di attività a cui non è abilitato.
            {c.moduli.calendario && <> Nella colonna <strong>Colore</strong> scegli il suo colore nel calendario.</>}
          </li>
          <li>
            <strong>Anni</strong>: gli anni con dati e il loro stato. Su un anno passato,{' '}
            <Pulsante icona={Lock} nome="Chiudi l'anno" /> verifica prima che non resti niente da fare: se ci sono incontri da
            rendicontare{c.moduli.ricevute && ' o voci da registrare in Ricevute'}, li elenca e non chiude.
            Altrimenti chiede conferma, e solo alla conferma chiude. Un anno chiuso resta consultabile, ma i
            suoi incontri, movimenti{c.moduli.tesseramento && ', tesseramenti'}
            {c.moduli.ricevute && ' e ricevute'} non si modificano più.{' '}
            <strong>La chiusura è definitiva</strong>: un anno chiuso non si riapre.
          </li>
          <li>
            <strong>Soci senza utente associato</strong>: le schede che non hanno ancora un account. Si
            collegano con <Pulsante icona={Link} nome='Collega socio' /> dalla card successiva.
          </li>
          <li>
            <strong>Utenti - Soci</strong>: gli account. Qui colleghi o scolleghi la scheda socio
            (<Pulsante icona={Link} nome='Collega socio' />, <Pulsante icona={Unlink} nome='Scollega' />), scegli il <strong>Ruolo</strong>{' '}
            (socio o istruttore), concedi il privilegio <strong>Admin</strong>, generi una password
            temporanea con <Pulsante icona={KeyRound} nome='Azzera password' /> e blocchi l'accesso con{' '}
            <Pulsante icona={Lock} nome='Disattiva' /> (e <Pulsante icona={LockOpen} nome='Riattiva' /> lo ridà), senza cancellare dati. Ruolo e privilegio admin sono indipendenti: un
            istruttore può essere admin. Non puoi togliere a te stesso il privilegio admin né disattivarti.
          </li>
        </ul>
        <p>
          Cambiare ruolo o privilegio a un account chiude le sue sessioni aperte: alla prossima apertura
          dovrà rifare l'accesso, e troverà i permessi nuovi.
        </p>
      </>
    ),
  },
];

const stili: Record<string, React.CSSProperties> = {
  sottotitolo: { margin: '20px 0 8px', fontSize: 15 },
  elenco: { paddingLeft: 20, margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 8 },
  // L'esempio di Gmail: staccato dal testo, perché vale solo per chi usa Gmail.
  riquadro: { border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 16px', margin: '16px 0 0', background: '#f9fafb' },
};
