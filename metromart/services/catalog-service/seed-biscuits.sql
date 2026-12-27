-- ============================================================
-- MetroMart Standalone Seed Script: Biscuits Category & 15 Items
-- Target database: catalog_db (created by init-db.sql)
-- Usage (if Postgres is already running):
--   docker exec -i metromart-postgres psql -U metromart -d catalog_db < services/catalog-service/seed-biscuits.sql
--   docker exec metromart-redis redis-cli --scan --pattern "catalog:*" | xargs -r docker exec -i metromart-redis redis-cli del
-- ============================================================

INSERT INTO categories (slug, name, description, icon, sort_order)
VALUES (
  'biscuits',
  'Biscuits',
  'Tea biscuits, cream sandwiches, crunchy cookies, and savory crackers',
  'wheat',
  7
)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    icon = EXCLUDED.icon,
    sort_order = EXCLUDED.sort_order;

WITH cat AS (SELECT id FROM categories WHERE slug = 'biscuits')
INSERT INTO products (
  slug, name, brand, category_id, price, original_price, unit, stock,
  badges, rating, review_count, popularity, is_organic, origin, description,
  nutrition_highlights, image_url
)
VALUES
  ('butter-digestives', 'McVitie''s Butter Digestives', 'McVitie''s', (SELECT id FROM cat), 4.29, NULL, '14.1 oz', 46, ARRAY['Best Seller'], 4.8, 318, 92, FALSE, 'United Kingdom', 'Golden-baked whole wheat digestive biscuits with a rich buttery crumble — classic dunked in afternoon tea.', ARRAY['Whole Wheat Flour', 'No Artificial Colors', 'Tea-Time Classic'], '/images/butter-digestives.svg'),
  ('marie-gold-biscuits', 'Marie Gold Classic Tea Biscuits', 'Britannia', (SELECT id FROM cat), 2.49, NULL, '8.8 oz', 74, ARRAY['Best Seller'], 4.7, 286, 89, FALSE, 'Imported', 'Light, crisp round tea biscuits delicately sweetened and enriched with wheat goodness for everyday snacking.', ARRAY['Light & Crisp', 'Low Fat Per Serving', 'Zero Trans Fat'], '/images/marie-gold-biscuits.svg'),
  ('rich-tea-biscuits', 'McVitie''s Rich Tea Biscuits', 'McVitie''s', (SELECT id FROM cat), 3.29, NULL, '10.5 oz', 58, ARRAY[]::TEXT[], 4.6, 164, 80, FALSE, 'United Kingdom', 'Delicately sweet, thin-baked tea biscuits with a signature smooth snap crafted specifically for hot tea or coffee.', ARRAY['Wheat Flour Recipe', 'No Hydrogenated Oil', 'Classic Snap'], '/images/rich-tea-biscuits.svg'),
  ('glucose-energy-biscuits', 'Parle-G Original Glucose Biscuits', 'Parle', (SELECT id FROM cat), 1.99, NULL, '8.8 oz', 92, ARRAY['Best Seller'], 4.9, 512, 95, FALSE, 'Imported', 'Beloved golden glucose biscuits combining wholesome wheat and milk sweetness for a quick energy boost any time.', ARRAY['Contains Milk & Wheat', 'Family Value Pack', 'Everyday Favorite'], '/images/glucose-energy-biscuits.svg'),
  ('chocolate-cream-sandwich', 'Oreo Chocolate Cream Sandwich', 'Nabisco', (SELECT id FROM cat), 4.79, 5.49, '14.3 oz', 64, ARRAY['Best Seller', 'Sale'], 4.9, 684, 98, FALSE, 'USA', 'Iconic rich cocoa wafers sandwiching smooth vanilla-chocolate creme filling. Resealable stay-fresh family pack.', ARRAY['Made with Real Cocoa', 'Resealable Pack', 'Kosher'], '/images/chocolate-cream-sandwich.svg'),
  ('vanilla-sandwich-cookies', 'Golden Vanilla Creme Sandwich', 'Nabisco', (SELECT id FROM cat), 4.49, NULL, '14.3 oz', 52, ARRAY[]::TEXT[], 4.7, 241, 85, FALSE, 'USA', 'Crisp golden vanilla biscuits filled generously with velvety sweet vanilla creme for lunchboxes and desserts.', ARRAY['No High Fructose Corn Syrup', 'Resealable Tray', 'Kid Friendly'], '/images/vanilla-sandwich-cookies.svg'),
  ('strawberry-cream-biscuits', 'Strawberry Cream Sandwich Biscuits', 'Britannia Treat', (SELECT id FROM cat), 2.99, NULL, '7.0 oz', 40, ARRAY['Fresh'], 4.6, 152, 79, FALSE, 'Imported', 'Golden flaky sandwich biscuits layered with bright, fruity strawberry cream filling for a playful sweet crunch.', ARRAY['Fruity Cream Center', 'Baked Crisp', 'Snack Pack'], '/images/strawberry-cream-biscuits.svg'),
  ('dark-chocolate-filled-biscuits', 'Milano Dark Chocolate Filled', 'Pepperidge Farm', (SELECT id FROM cat), 4.99, 5.79, '6.0 oz', 36, ARRAY['Sale'], 4.9, 394, 93, FALSE, 'USA', 'Delicate crisp-baked butter biscuits enveloping a thick, decadent ribbon of rich bittersweet dark chocolate.', ARRAY['Real Dark Chocolate', 'No Artificial Flavors', '15 Biscuits'], '/images/dark-chocolate-filled-biscuits.svg'),
  ('choco-chip-cookies', 'Chips Ahoy! Original Choco Chip', 'Chips Ahoy!', (SELECT id FROM cat), 4.59, NULL, '13.0 oz', 70, ARRAY['Best Seller'], 4.8, 468, 94, FALSE, 'USA', 'Crowd-favorite crunchy golden cookies packed wall-to-wall with real semi-sweet chocolate chips.', ARRAY['Real Chocolate Chips', 'Resealable Pack', 'Crunchy Bake'], '/images/choco-chip-cookies.svg'),
  ('oatmeal-raisin-cookies', 'Oatmeal Raisin Baked Cookies', 'Pepperidge Farm', (SELECT id FROM cat), 4.29, NULL, '7.2 oz', 44, ARRAY[]::TEXT[], 4.7, 198, 83, FALSE, 'USA', 'Hearty whole-grain rolled oat biscuits studded with plump sweet raisins and a comforting hint of cinnamon.', ARRAY['Whole Grain Oats', 'Real Cinnamon', 'Plump Raisins'], '/images/oatmeal-raisin-cookies.svg'),
  ('almond-butter-cookies', 'Almond Butter Crunch Cookies', 'Simple Mills', (SELECT id FROM cat), 5.99, NULL, '5.5 oz', 28, ARRAY['Organic'], 4.8, 229, 88, TRUE, 'USA', 'Clean-ingredient crisp cookies made with almond flour, coconut oil, and toasted almond butter for a nutty finish.', ARRAY['Grain-Free', 'Organic Ingredients', 'Sweetened with Coconut Sugar'], '/images/almond-butter-cookies.svg'),
  ('cashew-shortbread-cookies', 'Walkers Cashew Shortbread Fingers', 'Walkers', (SELECT id FROM cat), 5.49, NULL, '5.3 oz', 32, ARRAY[]::TEXT[], 4.8, 176, 84, FALSE, 'Scotland', 'All-butter Scottish shortbread baked slowly with finely chopped roasted cashews for a melt-in-your-mouth crunch.', ARRAY['Pure Creamery Butter', 'Roasted Cashews', 'No Preservatives'], '/images/cashew-shortbread-cookies.svg'),
  ('salted-cream-crackers', 'Jacob''s Original Cream Crackers', 'Jacob''s', (SELECT id FROM cat), 3.49, NULL, '7.0 oz', 55, ARRAY[]::TEXT[], 4.7, 215, 82, FALSE, 'United Kingdom', 'Lightly salted, golden blistered cream crackers baked in traditional ovens — ideal with sharp cheddar or butter.', ARRAY['High Fiber', 'Lightly Salted', 'Cheeseboard Classic'], '/images/salted-cream-crackers.svg'),
  ('aged-cheddar-crackers', 'Cheez-It Original Baked Crackers', 'Cheez-It', (SELECT id FROM cat), 4.69, NULL, '12.4 oz', 66, ARRAY['Best Seller'], 4.8, 534, 95, FALSE, 'USA', 'Signature crunchy square crackers baked with 100% real aged cheddar cheese and a bold toasted sprinkle of salt.', ARRAY['100% Real Cheese', 'Baked Never Fried', 'Family Size Box'], '/images/aged-cheddar-crackers.svg'),
  ('herb-sea-salt-crackers', 'Carr''s Herb & Sea Salt Crackers', 'Carr''s', (SELECT id FROM cat), 4.19, 4.99, '4.25 oz', 38, ARRAY['Sale'], 4.7, 187, 86, FALSE, 'United Kingdom', 'Crisp oven-baked table water crackers seasoned with aromatic rosemary, thyme, and flaky sea salt.', ARRAY['Real Rosemary & Thyme', 'Flaky Sea Salt', 'Entertaining Ready'], '/images/herb-sea-salt-crackers.svg')
ON CONFLICT (slug) DO NOTHING;
