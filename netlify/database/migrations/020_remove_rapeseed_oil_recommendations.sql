UPDATE ingredients AS ingredient
SET better_alternatives = updated.better_alternatives,
    updated_at = NOW()
FROM (VALUES
  ('rapeseed-oil', 'Extra virgin olive oil for flavour; whole nuts and seeds for intact-food fats.'),
  ('palm-oil', 'Olive oil where suitable for the recipe; products using less solid fat.'),
  ('sunflower-oil', 'Extra virgin olive oil; whole sunflower seeds depending on use.'),
  ('coconut-oil', 'Extra virgin olive oil for everyday use.'),
  ('soybean-oil', 'Olive oil where its flavour suits the dish.'),
  ('maize-oil', 'Olive oil for routine household cooking.'),
  ('peanut-oil', 'Olive oil or another tolerated oil where allergy is a concern.'),
  ('avocado-oil', 'Extra virgin olive oil for cooking or dressings.'),
  ('rice-bran-oil', 'Olive oil depending on cooking purpose and availability.'),
  ('cottonseed-oil', 'Olive oil or other oils lower in saturated fat where practical.'),
  ('flaxseed-oil', 'Whole or ground flaxseed adds fibre and protein as well as fat; use olive oil for routine cooking.'),
  ('walnut-oil', 'Olive oil where a nut allergen must be avoided.'),
  ('butter', 'Unsaturated spreads or olive oil depending on use.'),
  ('ghee', 'Olive oil for routine cooking where the flavour suits the dish.'),
  ('margarine', 'Choose a soft spread based mainly on unsaturated oils and low in saturated fat, or use olive oil where practical.'),
  ('high-oleic-rapeseed-oil', 'Extra virgin olive oil for flavour.'),
  ('corn-oil', 'Olive oil, depending on flavour and cooking requirements.')
) AS updated(slug, better_alternatives)
WHERE ingredient.slug = updated.slug
  AND ingredient.better_alternatives ~* '\m(rape[ -]?seed|canola|colza)\M';

UPDATE ingredients AS ingredient
SET unboxed_classification = updated.classification,
    updated_at = NOW()
FROM (VALUES
  ('rapeseed-oil', 'Generally useful unsaturated culinary fat', 'Unsaturated culinary oil'),
  ('high-oleic-rapeseed-oil', 'Amber/green — unsaturated oil, context and use matter', 'High-oleic unsaturated culinary oil')
) AS updated(slug, original_classification, classification)
WHERE ingredient.slug = updated.slug
  AND ingredient.unboxed_classification = updated.original_classification;
