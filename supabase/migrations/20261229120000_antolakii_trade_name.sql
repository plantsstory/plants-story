-- 12-29 (owner): Anthurium sp. "antolakii" (59). The only trade name is Black Velvet Eastern Panama (BVEP).
-- "Darkest Panama" and "Black Velvet Panama" leave the trade name line and the text of the AI record.
-- Changed only while the record is the one that was read (md5 of both texts); otherwise nothing changes and this fails.
-- Before (for undo):
--   trade_names ["Darkest Panamá","Black Velvet Panama"]
--   body    正式な記載はない未記載種。Jay Vannini は Exotica Esoterica の記事で、パナマの非公開の産地から見つかった Anthurium sp. nov. "Darkest Panamá"（別名 "Black Velvet Panama"、A. "antolakii" Vannini & Croat ined.）として紹介し、A. papillilaminum に最も近いとしている。IPNI・WCVP に登録はない。
--   body_en Not formally described. In Exotica Esoterica, Jay Vannini presents it as Anthurium sp. nov. "Darkest Panamá" (also A. "Black Velvet Panama" and A. "antolakii" Vannini & Croat, ined.) from an undisclosed locality in Panama, most closely related to A. papillilaminum. Not listed in IPNI or WCVP.
do $$
declare n int;
begin
  update public.cultivars c set origins = (
      select jsonb_agg(case when o.e->>'id' = 'd4dc990c-4354-42f0-8a59-5a2d47c36185'
          then o.e || jsonb_build_object(
            'body', $ja$正式な記載はない未記載種。Jay Vannini は Exotica Esoterica の記事で、パナマの非公開の産地から見つかった未記載種（A. "antolakii" Vannini & Croat ined.）として紹介し、A. papillilaminum に最も近いとしている。IPNI・WCVP に登録はない。$ja$::text,
            'body_en', $en$Not formally described. In Exotica Esoterica, Jay Vannini presents it as an undescribed species (A. "antolakii" Vannini & Croat, ined.) from an undisclosed locality in Panama, most closely related to A. papillilaminum. Not listed in IPNI or WCVP.$en$::text,
            'structured', (o.e->'structured') || '{"trade_names":["Black Velvet Eastern Panama (BVEP)"]}'::jsonb)
          else o.e end order by o.ord)
        from jsonb_array_elements(c.origins) with ordinality o(e, ord))
   where c.id = 59 and c.cultivar_name = 'Anthurium sp. "antolakii"'
     and (select count(*) from jsonb_array_elements(c.origins) e
           where e->>'id' = 'd4dc990c-4354-42f0-8a59-5a2d47c36185' and e->>'source_type' = 'ai_research'
             and md5(e->>'body') = 'b5fdae02adc162721df43339c2b0e634' and md5(e->>'body_en') = 'b132caa353d0a67890bff1b12229864a') = 1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'cultivar 59: % rows, the record is not the one that was read', n; end if;
end $$;
