import { useEffect, useState } from 'react';
import type { InfoInvio } from '../api/client';
import { indirizzoValido } from '../utils/email';
import { useControlloForm } from './useControlloForm';

export type ModoEmissione = 'invia' | 'crea';

/**
 * Lo stato di "Crea e invia" / "Crea" nel passo di conferma (spec 017, S3;
 * spec 019, R29): quale azione è scelta e, se l'invio andrà per email, a chi.
 * Lo tengono le due modali di emissione (ricevuta di un socio e libera), che
 * passano il risultato a `CampoInvia` e `BottoneEmetti`
 * (components/SceltaInvio.tsx).
 *
 * Cosa offrire lo dice l'anteprima (`invio`): se la ricevuta si può inviare
 * (notifica attiva del socio, o casella configurata) e se serve un indirizzo.
 * Il canale no: all'admin non interessa come il socio riceve le ricevute.
 *
 * @param info `invio` dell'anteprima; null prima dell'anteprima.
 */
export function useSceltaInvio(info: InfoInvio | null) {
  const possibile = !!info?.possibile;
  const proposto = info?.email ?? '';
  const [modo, setModo] = useState<ModoEmissione>(possibile ? 'invia' : 'crea');
  const [destinatario, setDestinatario] = useState(proposto);

  // A ogni anteprima si torna al default: Crea e invia quando si può.
  useEffect(() => { setModo(possibile ? 'invia' : 'crea'); }, [possibile, info]);
  useEffect(() => { setDestinatario(proposto); }, [proposto, info]);

  const invia = modo === 'invia' && possibile;
  // Il campo Invia a solo quando l'invio andrà per email (spec 019).
  const serveIndirizzo = invia && !!info?.indirizzo;
  const pulito = destinatario.trim();
  // L'indirizzo sbagliato non spegne il bottone (spec 022, R29): il form
  // della modale chiama controllo.valido() all'invio e il messaggio compare
  // sotto il campo Invia a.
  const controllo = useControlloForm({
    destinatario: !serveIndirizzo || indirizzoValido(pulito) ? null
      : pulito ? 'L\'indirizzo non è valido: scrivilo come nome@esempio.it.' : 'Scrivi a chi inviare la ricevuta.',
  });

  return {
    modo, setModo, destinatario, setDestinatario,
    /** Se offrire Crea e invia: altrimenti c'è solo Crea. */
    possibile,
    /** Il corpo da aggiungere all'emissione. */
    opzioni: !invia ? {} : serveIndirizzo ? { invia_email: true, email: pulito } : { invia_email: true },
    invia,
    serveIndirizzo,
    controllo,
  };
}

export type SceltaInvio = ReturnType<typeof useSceltaInvio>;
