import { createContext } from 'react';

/**
 * Vero dentro una tabella (lo fornisce `TableScroll`, che avvolge tutte le
 * tabelle dell'app). `BottoneIcona` lo legge per mostrarsi come sola icona,
 * senza sfondo (spec 016, R26).
 */
export const ContestoTabella = createContext(false);
