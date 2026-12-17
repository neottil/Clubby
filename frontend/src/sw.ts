/// <reference lib="webworker" />
/**
 * Il service worker dell'app installata.
 *
 * Fino alla spec 019 lo generava vite-plugin-pwa (`generateSW`) dalla
 * configurazione in vite.config.ts. Le notifiche push vogliono codice nostro
 * (gli eventi `push` e `notificationclick`), quindi ora il file è scritto qui
 * e il plugin ci inietta solo l'elenco dei file da precaricare
 * (`injectManifest`). Il comportamento della spec 012 è ripetuto uguale
 * (spec 019, R30):
 *
 * - in cache SOLO i file statici della build, mai le API né config.json;
 * - le navigazioni ricevono index.html dalla cache, tranne quelle verso le
 *   API e i file che il deploy scrive nel ConfigMap;
 * - loghi e icone del proprio club in cache quando servono;
 * - la versione nuova si attiva solo con "Aggiorna" (messaggio SKIP_WAITING,
 *   mandato da useRegisterSW in components/AvvisiApp.tsx).
 *
 * Tiene in un tsconfig suo (tsconfig.sw.json): gira in un worker, non in una
 * pagina, e ha tipi diversi da quelli del resto del frontend.
 */

import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope;

// ------------------------------------------------------------
// Cache (spec 012)
// ------------------------------------------------------------
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), {
  denylist: [
    /^\/api\//,
    /^\/config\.json$/,
    /^\/version\.json$/,
    /^\/manifest\.webmanifest$/,
  ],
}));

// Loghi e icone di TUTTI i club stanno nell'immagine: precaricarli vorrebbe
// dire scaricare quelli degli altri club a ogni installazione. Quelli del
// proprio club si mettono in cache quando servono.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/branding/'),
  new StaleWhileRevalidate({ cacheName: 'clubby-branding' }),
);

// "Aggiorna": la versione nuova, già scaricata, prende il posto della vecchia.
self.addEventListener('message', evento => {
  if (evento.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

// Al primo avvio il service worker prende subito il controllo della pagina:
// senza, la prima apertura resterebbe scoperta, e una versione nuova arrivata
// intanto si attiverebbe da sola invece di aspettare "Aggiorna".
clientsClaim();

// ------------------------------------------------------------
// Notifiche push (spec 019)
// ------------------------------------------------------------

/** Quello che manda il backend (backend/src/service/push/notifiche.service.ts). */
interface ContenutoNotifica {
  tipo?: 'ricevuta' | 'prova' | 'calendario';
  titolo?: string;
  testo?: string;
  url?: string;
  tag?: string;
  codice?: string;
}

/**
 * L'icona del club, dal manifest che il deploy scrive per ogni club: il
 * service worker è lo stesso per tutti, e non saprebbe quale logo usare. Su
 * iPhone l'icona è comunque quella dell'app; su Android serve.
 */
let iconaClub: Promise<string | undefined> | undefined;
function icona(): Promise<string | undefined> {
  iconaClub ??= fetch('/manifest.webmanifest', { cache: 'no-cache' })
    .then(r => r.json())
    .then((m: { icons?: { src: string; sizes?: string; purpose?: string }[] }) =>
      (m.icons ?? []).find(i => i.sizes === '192x192' && i.purpose !== 'maskable')?.src ?? m.icons?.[0]?.src)
    .catch(() => undefined);
  return iconaClub;
}

self.addEventListener('push', evento => {
  let dati: ContenutoNotifica = {};
  try {
    dati = evento.data?.json() ?? {};
  } catch {
    dati = { testo: evento.data?.text() };
  }
  // Ogni push DEVE mostrare una notifica: è il patto di `userVisibleOnly`, e
  // Safari toglie il permesso a chi riceve push senza mostrarle.
  evento.waitUntil((async () => {
    await self.registration.showNotification(dati.titolo || 'Clubby', {
      body: dati.testo ?? '',
      icon: await icona(),
      tag: dati.tag,
      data: { url: dati.url ?? '/' },
    });
    // La prova della card "Le tue ricevute": la pagina aperta aspetta questo
    // messaggio per sapere che la notifica è arrivata fin qui.
    if (dati.tipo === 'prova' && dati.codice) {
      const finestre = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const f of finestre) f.postMessage({ tipo: 'notifica-di-prova', codice: dati.codice });
    }
  })());
});

// Il tocco sulla notifica apre l'app dove dice la notifica (la ricevuta):
// nella finestra già aperta, se c'è, altrimenti in una nuova.
self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  const percorso = (evento.notification.data as { url?: string } | undefined)?.url ?? '/';
  const url = new URL(percorso, self.location.origin).href;
  evento.waitUntil((async () => {
    const finestre = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const f of finestre) {
      if (new URL(f.url).origin === self.location.origin) {
        await f.focus();
        await f.navigate(url).catch(() => f.postMessage({ tipo: 'naviga', url: percorso }));
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
