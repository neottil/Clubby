/**
 * Se la casella da cui partono le ricevute è pronta (spec 017).
 *
 * La pagina Ricevute ne ha bisogno per decidere se "Crea e invia" e i bottoni
 * di invio sono usabili: con il modulo attivo si vedono sempre (S7), ma finché
 * l'admin non configura la casella in Impostazioni restano spenti, con il
 * motivo. Letto una volta all'apertura della pagina: la casella si configura
 * da un'altra pagina.
 */

import { useEffect, useState } from 'react';
import type { createApiClient } from '../api/client';

/** Il perché dei bottoni di invio spenti, uguale ovunque. */
export const MOTIVO_EMAIL_NON_CONFIGURATA =
  'Per inviare le ricevute configura la casella in Impostazioni › Invio email';

export function useEmailRicevute(api: ReturnType<typeof createApiClient>): {
  /** null finché non si sa: i bottoni restano spenti, senza motivo. */
  configurata: boolean | null;
} {
  const [configurata, setConfigurata] = useState<boolean | null>(null);
  useEffect(() => {
    api.getImpostazioni()
      .then(imp => setConfigurata(!!imp.email_configurata))
      // Un errore qui non deve bloccare la pagina: si emette comunque, senza invio.
      .catch(() => setConfigurata(false));
  }, []);
  return { configurata };
}
