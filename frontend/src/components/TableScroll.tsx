import { ContestoTabella } from './contestoTabella';

interface TableScrollProps {
  children: React.ReactNode;
}

// Isola lo scroll orizzontale di una tabella troppo larga per lo schermo
// dentro il proprio contenitore, invece di farlo propagare a tutta la pagina
// (che altrimenti diventa scrollabile orizzontalmente per intero).
// Dice anche ai bottoni a icona che stanno in una tabella (ContestoTabella).
export default function TableScroll({ children }: TableScrollProps) {
  return (
    <ContestoTabella.Provider value={true}>
      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        {children}
      </div>
    </ContestoTabella.Provider>
  );
}
