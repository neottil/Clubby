import { useEffect, useState } from 'react';
import { indirizzoValido } from '../utils/email';

export type ModoEmissione = 'invia' | 'crea';

/**
 * Lo stato di "Crea e invia" / "Crea" nel passo di conferma (spec 017, S3):
 * quale azione è scelta e a chi inviare. Lo tengono le due modali di
 * emissione (ricevuta di un socio e libera), che passano il risultato a
 * `CampoInvia` e `BottoneEmetti` (components/SceltaInvio.tsx).
 *
 * @param configurata se la casella è pronta: finché non lo è si parte da Crea.
 * @param proposto l'email della scheda socio; vuota per una ricevuta libera.
 */
export function useSceltaInvio(configurata: boolean | null, proposto: string) {
  const [modo, setModo] = useState<ModoEmissione>(configurata ? 'invia' : 'crea');
  const [destinatario, setDestinatario] = useState(proposto);

  // La casella si scopre pronta dopo l'apertura: si torna al default, Crea e invia.
  useEffect(() => { setModo(configurata ? 'invia' : 'crea'); }, [configurata]);
  useEffect(() => { setDestinatario(proposto); }, [proposto]);

  const invia = modo === 'invia' && !!configurata;
  const pulito = destinatario.trim();
  const motivoBlocco = invia && !indirizzoValido(pulito)
    ? (pulito ? 'L\'indirizzo email non è valido' : 'Scrivi a chi inviare la ricevuta')
    : '';

  return {
    modo, setModo, destinatario, setDestinatario, configurata,
    /** Il corpo da aggiungere all'emissione. */
    opzioni: invia ? { invia_email: true, email: pulito } : {},
    invia,
    motivoBlocco,
  };
}

export type SceltaInvio = ReturnType<typeof useSceltaInvio>;
