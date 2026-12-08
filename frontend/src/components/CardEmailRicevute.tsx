/**
 * Card "Invio email" di Impostazioni (spec 017, S2 e S9): la casella
 * da cui partono le ricevute, il testo dell'email e l'email di prova.
 *
 * La password non torna mai dal backend: il campo resta vuoto, ed è
 * l'etichetta a dire se ce n'è una salvata. Si invia solo se l'admin la riscrive, quindi
 * salvare gli altri campi non la tocca.
 *
 * L'email di prova usa la casella SALVATA, la stessa delle ricevute: con
 * modifiche non salvate il bottone è spento, o si proverebbe una
 * configurazione diversa da quella in uso.
 */

import { useEffect, useState, type CSSProperties } from 'react';
import { Check, Send } from 'lucide-react';
import type { createApiClient, ImpostazioniEmail, SicurezzaSmtp } from '../api/client';
import CardCollassabile from './CardCollassabile';
import BottoneIcona from './BottoneIcona';
import PasswordInput from './PasswordInput';
import Avviso from './Avviso';
import { indirizzoValido } from '../utils/email';
import { messaggioErrore } from '../utils/errori';
import { ui } from '../styles/ui';
import { theme } from '../theme';

type Api = ReturnType<typeof createApiClient>;

interface Form {
  smtp_host: string;
  smtp_porta: string;
  smtp_sicurezza: SicurezzaSmtp;
  smtp_utente: string;
  email_mittente_nome: string;
  email_mittente_indirizzo: string;
  ricevuta_email_testo: string;
}

function formDa(imp: ImpostazioniEmail): Form {
  return {
    smtp_host: imp.smtp_host,
    smtp_porta: String(imp.smtp_porta),
    smtp_sicurezza: imp.smtp_sicurezza,
    smtp_utente: imp.smtp_utente,
    email_mittente_nome: imp.email_mittente_nome,
    email_mittente_indirizzo: imp.email_mittente_indirizzo,
    ricevuta_email_testo: imp.ricevuta_email_testo,
  };
}

/** La porta abituale di ciascuna sicurezza: cambiando l'una si propone l'altra. */
const PORTA: Record<SicurezzaSmtp, string> = { starttls: '587', ssl: '465', nessuna: '1025' };

export default function CardEmailRicevute({ api }: { api: Api }) {
  const [imp, setImp] = useState<ImpostazioniEmail | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [password, setPassword] = useState('');
  const [salvataggio, setSalvataggio] = useState(false);
  const [destinatarioProva, setDestinatarioProva] = useState('');
  const [prova, setProva] = useState(false);
  const [errore, setErrore] = useState('');
  const [successo, setSuccesso] = useState('');

  const applica = (letta: Partial<ImpostazioniEmail>) => {
    // A modulo spento i campi non ci sono: la card non è nemmeno montata, ma
    // un backend non allineato non deve far esplodere la pagina.
    if (letta.smtp_porta === undefined) return;
    const completa = letta as ImpostazioniEmail;
    setImp(completa);
    setForm(formDa(completa));
    setPassword('');
  };

  useEffect(() => {
    api.getImpostazioni().then(applica).catch(e => setErrore(messaggioErrore(e)));
  }, []);

  if (!imp || !form) {
    return (
      <CardCollassabile titolo='Invio email' riepilogo='caricamento...'>
        {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      </CardCollassabile>
    );
  }

  const modificato = password !== '' || JSON.stringify(form) !== JSON.stringify(formDa(imp));
  const campo = (chiave: keyof Form) => (valore: string) => setForm({ ...form, [chiave]: valore });

  const cambiaSicurezza = (s: SicurezzaSmtp) => {
    // La porta segue la sicurezza solo se era quella abituale dell'altra:
    // una porta scritta a mano resta com'è.
    const abituale = Object.values(PORTA).includes(form.smtp_porta);
    setForm({ ...form, smtp_sicurezza: s, smtp_porta: abituale ? PORTA[s] : form.smtp_porta });
  };

  const salva = async () => {
    setSalvataggio(true);
    setErrore('');
    try {
      applica(await api.aggiornaImpostazioni({
        smtp_host: form.smtp_host.trim(),
        smtp_porta: Number(form.smtp_porta),
        smtp_sicurezza: form.smtp_sicurezza,
        smtp_utente: form.smtp_utente.trim(),
        email_mittente_nome: form.email_mittente_nome.trim(),
        email_mittente_indirizzo: form.email_mittente_indirizzo.trim(),
        ricevuta_email_testo: form.ricevuta_email_testo,
        ...(password ? { smtp_password: password } : {}),
      }));
      setSuccesso('Casella delle ricevute salvata');
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setSalvataggio(false);
    }
  };

  const inviaProva = async () => {
    setProva(true);
    setErrore('');
    try {
      const r = await api.inviaEmailDiProva(destinatarioProva.trim());
      setSuccesso(`Email di prova inviata a ${r.destinatario}: controlla che sia arrivata, anche nello spam.`);
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setProva(false);
    }
  };

  const motivoProva = modificato
    ? 'Salva prima le modifiche: la prova usa la casella salvata'
    : !imp.email_configurata
      ? 'Configura e salva la casella prima di provarla'
      : !indirizzoValido(destinatarioProva.trim())
        ? 'Scrivi a quale indirizzo mandare la prova'
        : '';

  return (
    <CardCollassabile
      titolo='Invio email'
      riepilogo={imp.email_configurata ? `configurata: ${imp.email_mittente_indirizzo || imp.smtp_utente}` : 'da configurare'}
      attenzione={!imp.email_configurata}
    >
      {errore && <Avviso tipo='errore' messaggio={errore} onChiudi={() => setErrore('')} />}
      {successo && <Avviso tipo='successo' messaggio={successo} onChiudi={() => setSuccesso('')} />}

      <p style={styles.hint}>
        La casella da cui Clubby manda le ricevute con <strong>Crea e invia</strong> e da{' '}
        <strong>Ricevute emesse</strong>. Usa quella del club: con Gmail serve la verifica in due passaggi e
        una <strong>password per le app</strong>, non la password normale. Il mittente deve essere la casella
        stessa, o le email finiscono nello spam: se lasci vuoto il suo indirizzo, vale l'utente. Le risposte
        arrivano lì.
      </p>

      {!imp.email_cifratura_disponibile && (
        <p style={styles.allarme}>
          Manca la chiave con cui Clubby protegge la password della casella (<code>SECRETS_ENCRYPTION_KEY</code>):
          finché chi gestisce l'installazione non la imposta, la password non si può salvare e le ricevute non
          si possono inviare.
        </p>
      )}

      <div style={styles.griglia}>
        <label style={styles.campo}>
          Server SMTP
          <input style={styles.input} value={form.smtp_host} onChange={e => campo('smtp_host')(e.target.value)} placeholder='smtp.gmail.com' maxLength={255} />
        </label>
        <label style={styles.campo}>
          Sicurezza
          <select style={styles.select} value={form.smtp_sicurezza} onChange={e => cambiaSicurezza(e.target.value as SicurezzaSmtp)}>
            <option value='starttls'>STARTTLS (di solito porta 587)</option>
            <option value='ssl'>SSL/TLS (di solito porta 465)</option>
            {(imp.email_senza_tls_consentito || form.smtp_sicurezza === 'nessuna') && (
              <option value='nessuna'>Nessuna (solo per le prove in locale)</option>
            )}
          </select>
        </label>
        <label style={styles.campo}>
          Porta
          <input style={styles.input} type='number' min={1} max={65535} value={form.smtp_porta} onChange={e => campo('smtp_porta')(e.target.value)} />
        </label>
        <label style={styles.campo}>
          Utente
          <input style={styles.input} value={form.smtp_utente} onChange={e => campo('smtp_utente')(e.target.value)} placeholder='segreteria@mioclub.it' autoComplete='off' maxLength={255} />
        </label>
        <div style={styles.campoPassword}>
          <label htmlFor='smtp-password'>{imp.smtp_password_impostata ? 'Password (salvata)' : 'Password'}</label>
          <PasswordInput
            id='smtp-password'
            value={password}
            onChange={setPassword}
            autoComplete='new-password'
            style={styles.password}
          />
        </div>
        <label style={styles.campo}>
          Nome del mittente
          <input style={styles.input} value={form.email_mittente_nome} onChange={e => campo('email_mittente_nome')(e.target.value)} placeholder='ASD Il mio club' maxLength={200} />
        </label>
        <label style={styles.campo}>
          Indirizzo del mittente
          <input style={styles.input} type='email' value={form.email_mittente_indirizzo} onChange={e => campo('email_mittente_indirizzo')(e.target.value)} placeholder='segreteria@mioclub.it' maxLength={254} />
        </label>
      </div>

      <label style={{ ...styles.campo, marginTop: 12 }}>
        Testo dell'email
        <textarea
          style={{ ...ui.textarea, minHeight: 110, resize: 'vertical', fontFamily: 'inherit' }}
          value={form.ricevuta_email_testo}
          onChange={e => campo('ricevuta_email_testo')(e.target.value)}
          maxLength={2000}
        />
        <span style={styles.nota}>
          L'oggetto è automatico, per esempio "Ricevuta numero 12 del 08/12/2026", e il PDF è allegato.
        </span>
      </label>

      <div style={styles.azioni}>
        <BottoneIcona
          icona={Check}
          variante='primario'
          etichetta='Salva la casella'
          onClick={salva}
          disabled={!modificato || salvataggio}
          inCorso={salvataggio}
        />
      </div>

      <h4 style={styles.sottotitolo}>Email di prova</h4>
      <div style={styles.riga}>
        <input
          style={{ ...styles.input, flex: '1 1 240px', width: 'auto' }}
          type='email'
          value={destinatarioProva}
          onChange={e => setDestinatarioProva(e.target.value)}
          placeholder='a chi mandare la prova'
          aria-label="Indirizzo dell'email di prova"
          maxLength={254}
        />
        <BottoneIcona
          icona={Send}
          etichetta="Invia un'email di prova"
          title={motivoProva || "Invia un'email di prova"}
          onClick={inviaProva}
          disabled={!!motivoProva || prova}
          inCorso={prova}
        />
      </div>
    </CardCollassabile>
  );
}

const styles: Record<string, CSSProperties> = {
  hint: { color: '#666', fontSize: 13, margin: '0 0 16px', lineHeight: 1.5 },
  allarme: {
    color: '#92400e', background: '#fffbeb', fontSize: 13, margin: '0 0 16px', padding: '10px 12px',
    borderRadius: 6, lineHeight: 1.5, borderLeft: `3px solid ${theme.danger}`,
  },
  // Due colonne su schermo largo, una su telefono.
  griglia: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 },
  campo: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#555', fontWeight: 500 },
  // Campi di testo, select e password hanno la stessa altezza e lo stesso
  // carattere: gli stili di partenza sono diversi (la select e PasswordInput
  // sono più alti di ui.input), e nella stessa griglia si vede.
  input: { ...ui.input, height: 40 },
  select: { ...ui.selectPieno, height: 40, padding: '8px 12px', fontSize: 14 },
  // L'occhio di PasswordInput sta a 4px dall'alto ed è alto 36: è centrato se
  // il campo da 40 parte a 2px. Quei 2px si tolgono dal gap, così il campo
  // resta allineato agli altri della riga.
  campoPassword: { display: 'flex', flexDirection: 'column', gap: 2, fontSize: 13, color: '#555', fontWeight: 500 },
  password: { height: 40, padding: '8px 12px', fontSize: 14, marginTop: 2 },
  nota: { fontSize: 12, color: '#6b7280', fontWeight: 400 },
  azioni: { marginTop: 12 },
  sottotitolo: { margin: '20px 0 8px', fontSize: 14 },
  riga: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
};
