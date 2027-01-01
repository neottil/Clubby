-- ============================================================
-- 011 — La quota di tesseramento si scala dal voucher (spec 025)
-- ============================================================
-- Da questa release un rinnovo di un socio con voucher si paga con il credito,
-- come un incontro: crea un addebito collegato al tesseramento e non è più una
-- voce da registrare in Ricevute. Senza voucher resta una voce, come prima.
--
-- Solo aggiunte. Il codice della release precedente ignora le due colonne: un
-- rinnovo scritto da lui ha dal_voucher = false (il default), cioè esattamente
-- il comportamento che conosce.

-- Se la quota è stata pagata dal voucher. Si fissa al rinnovo e non cambia più
-- (R5): con quota 0 il movimento non c'è, e senza questa colonna il rinnovo
-- tornerebbe fra le voci da registrare. I tesseramenti esistenti restano false:
-- nessuno scalo retroattivo (spec 025, fuori perimetro).
ALTER TABLE tesseramento ADD COLUMN IF NOT EXISTS dal_voucher BOOLEAN NOT NULL DEFAULT false;

-- L'addebito generato da un rinnovo. ON DELETE CASCADE come incontro_id:
-- eliminare il rinnovo elimina il suo addebito nella stessa DELETE, e il saldo
-- torna com'era.
ALTER TABLE movimento_voucher
  ADD COLUMN IF NOT EXISTS tesseramento_id UUID REFERENCES tesseramento(id) ON DELETE CASCADE;

-- Un tesseramento genera al più un movimento, come un incontro.
CREATE UNIQUE INDEX IF NOT EXISTS idx_movimento_tesseramento_unique
  ON movimento_voucher(tesseramento_id) WHERE tesseramento_id IS NOT NULL;

-- Accanto a movimento_tipo_coerente, che non si tocca: un movimento di un
-- tesseramento è un addebito, e non è anche di un incontro.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'movimento_tesseramento_coerente') THEN
    ALTER TABLE movimento_voucher ADD CONSTRAINT movimento_tesseramento_coerente
      CHECK (tesseramento_id IS NULL OR (tipo = 'addebito' AND incontro_id IS NULL));
  END IF;
END $$;
