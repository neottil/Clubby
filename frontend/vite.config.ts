import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Service worker dell'app installata (spec 012). Mette in cache SOLO i
    // file statici della build, così l'app si apre subito e anche senza rete;
    // i dati no: un saldo vecchio mostrato come attuale sarebbe un errore.
    VitePWA({
      // Il service worker è scritto a mano in src/sw.ts (spec 019): serve per
      // le notifiche push. Il plugin ci inietta l'elenco dei file da
      // precaricare (`self.__WB_MANIFEST`) e lo compila in /sw.js. Cache,
      // fallback delle navigazioni e branding sono quelli della spec 012,
      // ripetuti nel file.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // 'prompt': la versione nuova si scarica da sola ma si attiva quando
      // l'utente preme "Aggiorna" (components/AvvisiApp.tsx). Una ricarica
      // automatica potrebbe arrivare a metà di un form e farlo perdere.
      registerType: 'prompt',
      // La registrazione la fa AvvisiApp con useRegisterSW, che serve anche a
      // sapere quando c'è una versione nuova.
      injectRegister: false,
      // Il manifest NON è nel bundle: è diverso per ogni club e lo genera il
      // deploy nel ConfigMap, come /config.json (vedi frontend/nginx.conf). In
      // locale vale public/manifest.webmanifest.
      manifest: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
        // Loghi e icone di TUTTI i club stanno nell'immagine: precaricarli
        // vorrebbe dire scaricare quelli degli altri club a ogni installazione.
        // Quelli del proprio club si mettono in cache quando servono (src/sw.ts).
        globIgnores: ['branding/**'],
      },
    }),
  ],
})
