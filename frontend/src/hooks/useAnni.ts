/**
 * Anni e loro chiusura (spec 015), per gli elenchi e i form.
 *
 * Il frontend non decide niente: le scritture in un anno chiuso le rifiuta il
 * backend con 409. Questo hook serve solo a non proporre ciò che verrebbe
 * rifiutato (pulsanti di modifica sulle righe di un anno chiuso, date di un
 * anno chiuso nei form). Se l'elenco non arriva, l'interfaccia resta quella di
 * prima e il backend continua a proteggere i dati.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { createApiClient, type Anno } from '../api/client';
import { dataIso } from '../utils/formato';

/** Anno solare in corso, secondo l'orologio del dispositivo. */
export function annoCorrente(): number {
  return new Date().getFullYear();
}

/** Nota del filtro date negli elenchi che senza intervallo mostrano l'anno in corso. */
export function notaAnnoCorrente(): string {
  return `Senza date: solo il ${annoCorrente()}`;
}

export interface UsoAnni {
  anni: Anno[];
  /** True se la data (YYYY-MM-DD, anche con l'ora) cade in un anno chiuso. */
  inAnnoChiuso: (data: string | null | undefined) => boolean;
  /**
   * Primo giorno dopo l'ultimo anno chiuso: il `min` dei campi data dei form.
   * Undefined se nessun anno è chiuso.
   */
  primaDataAperta: string | undefined;
  /** Rilegge l'elenco, dopo una chiusura. */
  ricarica: () => void;
}

export function useAnni(): UsoAnni {
  const { token } = useAuth();
  const [anni, setAnni] = useState<Anno[]>([]);
  const [versione, setVersione] = useState(0);

  useEffect(() => {
    let attuale = true;
    createApiClient(token).getAnni()
      .then(a => { if (attuale) setAnni(a); })
      // Senza elenco nessuna riga risulta chiusa: il 409 del backend resta.
      .catch(() => {});
    return () => { attuale = false; };
  }, [token, versione]);

  const chiusi = useMemo(() => new Set(anni.filter(a => a.chiuso).map(a => a.anno)), [anni]);

  const inAnnoChiuso = useCallback(
    (data: string | null | undefined) => !!data && chiusi.has(Number(dataIso(data).slice(0, 4))),
    [chiusi],
  );

  const ultimoChiuso = chiusi.size > 0 ? Math.max(...chiusi) : undefined;

  return {
    anni,
    inAnnoChiuso,
    primaDataAperta: ultimoChiuso !== undefined ? `${ultimoChiuso + 1}-01-01` : undefined,
    ricarica: useCallback(() => setVersione(v => v + 1), []),
  };
}
