# La casella delle ricevute puntata su Mailpit (spec 017)
#
# Parte di scripts/seed-demo-data.sh, che lo carica con "source": non si
# esegue da solo e non ha shebang di proposito.

# ------------------------------------------------------------
# Con la casella configurata, "Crea e invia", il reinvio e l'email di prova
# funzionano subito dopo il seed, e la posta si legge su
# http://localhost:8025 (Mailpit di docker compose). Niente parte davvero:
# Mailpit trattiene tutto.
#
# La password si salva cifrata come la salva il backend, con lo stesso codice
# (util/cifratura.js) e la stessa chiave di backend/.env: scritta in chiaro, il
# backend non la decifrerebbe e chiederebbe di reinserirla. Senza chiave o
# senza backend compilato il passo si salta con un avviso.
# ------------------------------------------------------------
echo "▶ Configuro la casella delle ricevute su Mailpit..."

leggi_env_backend() {
  [ -f "$SCRIPT_DIR/../backend/.env" ] || return 0
  grep -m1 -E "^$1=" "$SCRIPT_DIR/../backend/.env" | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true
}

CHIAVE_SEED="${SECRETS_ENCRYPTION_KEY:-$(leggi_env_backend SECRETS_ENCRYPTION_KEY)}"
SENZA_TLS_SEED="${EMAIL_CONSENTI_SENZA_TLS:-$(leggi_env_backend EMAIL_CONSENTI_SENZA_TLS)}"
CIFRATURA_JS="$SCRIPT_DIR/../backend/dist/util/cifratura.js"
CIFRATURA_JS_NODE="$CIFRATURA_JS"
[ "${NODE_CMD:-}" = "node.exe" ] && CIFRATURA_JS_NODE=$(wslpath -w "$CIFRATURA_JS" 2>/dev/null || echo "$CIFRATURA_JS")

if [ -z "$CHIAVE_SEED" ]; then
  echo "  Saltata: SECRETS_ENCRYPTION_KEY non è in backend/.env (rilancia scripts/init-local.sh)."
elif [ "$SENZA_TLS_SEED" != "true" ]; then
  echo "  Saltata: Mailpit vuole la sicurezza \"Nessuna\", che richiede EMAIL_CONSENTI_SENZA_TLS=true in backend/.env."
elif [ -z "${NODE_CMD:-}" ]; then
  echo "  Saltata: node non è disponibile in questa shell."
elif [ ! -f "$CIFRATURA_JS" ]; then
  echo "  Saltata: backend non compilato (npm run build --prefix backend)."
else
  # Chiave e password da stdin come JSON, come per i PDF in 07: con node.exe
  # da WSL le variabili d'ambiente non attraversano il confine.
  PASSWORD_CIFRATA=$(jq -n --arg js "$CIFRATURA_JS_NODE" --arg chiave "$CHIAVE_SEED" --arg password 'mailpit' \
      '$ARGS.named' | "$NODE_CMD" --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { pathToFileURL } from "node:url";
    const d = JSON.parse(readFileSync(0, "utf8"));
    process.env.SECRETS_ENCRYPTION_KEY = d.chiave;
    const { cifra, cifraturaDisponibile } = await import(pathToFileURL(d.js).href);
    if (!cifraturaDisponibile()) { console.error("chiave non valida"); process.exit(1); }
    process.stdout.write(cifra(d.password));
  ' | tr -d '\r') || PASSWORD_CIFRATA=""

  if [ -z "$PASSWORD_CIFRATA" ]; then
    echo "  Saltata: SECRETS_ENCRYPTION_KEY in backend/.env non è una chiave valida (32 byte in base64)."
  else
    psql_exec "
      INSERT INTO impostazione (chiave, valore) VALUES
        ('smtp_host', 'localhost'), ('smtp_porta', '1025'), ('smtp_sicurezza', 'nessuna'),
        ('smtp_utente', 'segreteria@clubby.dev'), ('smtp_password', '$PASSWORD_CIFRATA'),
        ('email_mittente_nome', 'ASD Club Test'), ('email_mittente_indirizzo', 'segreteria@clubby.dev')
      ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore, updated_at = NOW();"
    echo "  Casella: localhost:1025 (Mailpit), mittente segreteria@clubby.dev."
    echo "  La posta inviata si legge su http://localhost:8025."
  fi
fi
