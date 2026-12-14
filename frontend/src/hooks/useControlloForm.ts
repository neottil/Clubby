import { useCallback, useId, useState, type FormEvent } from 'react';
import type { AttributiCampo } from '../components/SearchSelect';

/**
 * Controllo dei campi di un form al momento dell'invio (spec 022, R26–R27).
 *
 * `regole` dice, per ogni campo, il messaggio da mostrare se il valore è
 * sbagliato o null se va bene; si ricalcola a ogni render dallo stato del
 * form. `valido()` si chiama nell'onSubmit: segna i campi sbagliati, mette il
 * focus sul primo (nell'ordine delle chiavi di `regole`) e dice se si può
 * inviare. Un messaggio sparisce appena il suo campo diventa valido, ma non
 * cambia a ogni tasto mentre è ancora sbagliato, e un campo che era giusto
 * all'invio non diventa rosso prima dell'invio successivo.
 *
 * `attributi(nome, obbligatorio)` dà id, required, aria-invalid e
 * aria-describedby da mettere sul campo; il componente Campo li usa da sé.
 */
export function useControlloForm<K extends string>(regole: Record<K, string | null>) {
  const prefisso = useId();
  const [segnalati, setSegnalati] = useState<Partial<Record<K, string>>>({});

  const errori: Partial<Record<K, string>> = {};
  for (const nome of Object.keys(segnalati) as K[]) {
    if (regole[nome]) errori[nome] = segnalati[nome];
  }

  const id = useCallback((nome: K) => `${prefisso}${nome}`, [prefisso]);

  const valido = (): boolean => {
    const nuovi: Partial<Record<K, string>> = {};
    let primo: K | null = null;
    for (const nome of Object.keys(regole) as K[]) {
      const messaggio = regole[nome];
      if (messaggio) {
        nuovi[nome] = messaggio;
        primo ??= nome;
      }
    }
    setSegnalati(nuovi);
    if (primo !== null) document.getElementById(id(primo))?.focus();
    return primo === null;
  };

  const azzera = () => setSegnalati({});

  const attributi = (nome: K, obbligatorio = false): AttributiCampo => ({
    id: id(nome),
    required: obbligatorio || undefined,
    'aria-invalid': errori[nome] ? true : undefined,
    'aria-describedby': errori[nome] ? `${id(nome)}-errore` : undefined,
  });

  return { errori, id, valido, azzera, attributi };
}

export type ControlloForm<K extends string> = ReturnType<typeof useControlloForm<K>>;

/**
 * Per l'onSubmit: true se il form l'ha inviato il suo bottone di invio o
 * Invio in un campo. Un bottone senza type="submit" esplicito dentro il form
 * (per esempio nella barra dell'editor Markdown delle note, che non è nostra)
 * lo invierebbe per sbaglio: quell'invio si ignora.
 */
export function inviatoDaBottoneDiInvio(e: FormEvent<HTMLFormElement>): boolean {
  const bottone = (e.nativeEvent as SubmitEvent).submitter;
  return !bottone || bottone.getAttribute('type') === 'submit';
}
