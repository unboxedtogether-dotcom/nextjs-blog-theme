-- The review copy is uploaded using the private edition form in Products & Education.
-- A saved price, verified Stripe IDs and a released edition are required before publication.
INSERT INTO education_products
  (slug, category, title, author, summary, description, audience, includes, terms, format,
   status, price_type, online, downloadable, printable, watermark, updates_included)
VALUES
  ('food-intelligence-beyond-the-label', 'guides', 'Unboxed Food Intelligence – Beyond the Label',
   'Lee Jones & Trisha Britton',
   'Pick up two products that look almost identical. Which would you choose, and why? Learn to read past the claims on the front and compare what is inside.',
   'Start with a food you buy every week. Follow its ingredients, compare its nutrition label with another product and work out what matters to you. Seven modules take you from reading a label to planning meals that fit your time, budget and routine. Use the worksheets alongside the lessons or open a checklist while you shop.',
   'For adults who want to understand food labels and make everyday food choices with more confidence. No science background is needed. This guide is for education and does not provide individual medical advice.',
   '21 lessons across seven modules, with worked examples and knowledge checks. The toolkit includes a product comparison worksheet, shopping checklist, seven-day journal, personal workbook, a Barcode Challenge companion and sources for further reading.',
   'One payment gives you personal online access to this edition through My Library. Sign in to read it on your phone, tablet or computer. An internet connection is required. PDF downloads and printing are unavailable. No subscription is required. For help with access or refunds, contact support@unboxedtogether.com.',
   'Online guide and workbook', 'draft', 'paid', true, false, false, true, false)
ON CONFLICT (slug) DO NOTHING;

-- One-off GBP amount in pence. IDs stay separate across test and live.
INSERT INTO education_prices (product,amount,currency,livemode)
SELECT p.slug,999,'gbp',m.live
FROM education_products p CROSS JOIN (VALUES (true),(false)) AS m(live)
WHERE p.slug='food-intelligence-beyond-the-label' AND p.status='draft' AND p.price_type='paid'
  AND NOT EXISTS (SELECT 1 FROM education_prices e WHERE e.product=p.slug AND e.livemode=m.live)
ON CONFLICT DO NOTHING;
