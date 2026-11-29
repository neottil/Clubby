import { useState, type ReactNode } from 'react';

/**
 * Una richiesta di conferma (spec 016): che cosa chiedere e che cosa fare se
 * la risposta è sì. La pagina la costruisce al clic, con i dati della riga,
 * e la passa a `chiedi`; la modale `Conferma` la mostra.
 */
export interface RichiestaConferma {
  titolo: string;
  /** Un elemento per paragrafo: la domanda, poi che cosa succede. */
  testo: ReactNode[];
  /** Il verbo sul bottone di conferma ("Elimina", "Disattiva", "Registra comunque"). */
  etichetta: string;
  /**
   * Rosso (default) per ciò che toglie o blocca qualcosa, colore principale
   * per ciò che concede o ripristina (Riattiva, ruolo, privilegio admin).
   */
  variante?: 'pericolo' | 'primario';
  /** Gestisce da sé i propri errori; finita, riuscita o no, la modale si chiude. */
  esegui: () => Promise<void> | void;
}

/**
 * Stato della modale di conferma, al posto del `confirm()` del browser
 * (spec 016). Un'istanza per pagina basta: si conferma una cosa alla volta.
 */
export function useConferma() {
  const [richiesta, setRichiesta] = useState<RichiestaConferma | null>(null);
  const [inCorso, setInCorso] = useState(false);

  const conferma = async () => {
    if (richiesta === null) return;
    setInCorso(true);
    try {
      await richiesta.esegui();
    } finally {
      setInCorso(false);
      setRichiesta(null);
    }
  };

  return {
    /** La richiesta in attesa di risposta; null a modale chiusa. */
    richiesta,
    inCorso,
    chiedi: (r: RichiestaConferma) => setRichiesta(r),
    annulla: () => setRichiesta(null),
    conferma,
  };
}

export type StatoConferma = ReturnType<typeof useConferma>;
