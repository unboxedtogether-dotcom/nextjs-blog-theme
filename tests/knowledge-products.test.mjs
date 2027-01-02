import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync, readdirSync } from 'node:fs';
import { PRODUCTS, PRODUCT_KEYS, NEUTRAL, pictureFor, chooseProduct, portions, litFact, asksServings } from '../utils/knowledge/products.mjs';
import { PICTURES } from '../utils/knowledge/pictures.mjs';
import { ASSETS } from '../utils/knowledge/config.mjs';

const folder = new URL('../public/images/knowledge-challenge/food/', import.meta.url);
const about = (question, extra = {}) => chooseProduct({ question, ...extra }).asset;

test('every product has a closed and an opened picture, in two sizes, with a known shape', () => {
  for (const key of PRODUCT_KEYS) {
    assert.ok(PICTURES[key]?.width > 0 && PICTURES[key]?.height > 0, key);
    for (const name of [`${key}-closed`, `${key}-open`]) for (const size of ['', '-2x']) {
      const file = new URL(`${name}${size}.webp`, folder);
      assert.ok(existsSync(file), `${name}${size}`);
      assert.ok(statSync(file).size < 130_000, `${name}${size} is light enough for a phone`);
    }
  }
  assert.equal(readdirSync(folder).length, PRODUCT_KEYS.length * 4, 'no picture is left over');
  assert.deepEqual([...ASSETS], PRODUCT_KEYS, 'the sheet accepts every product');
  assert.equal(pictureFor('nonsense').key, NEUTRAL);
});

test('the picture follows the wording of the question', () => {
  for (const [question, asset] of [
    ['A yoghurt has 5 g of sugars per 100 g. Is that high?', 'yoghurt'],
    ['Which packet of crisps has less salt?', 'crisps'],
    ['What is the main sugar in milk?', 'carton'],
    ['How much caffeine is in this energy drink?', 'can'],
    ['Why might dark chocolate taste bitter?', 'chocolate'],
    ['What does wholemeal bread contain that white bread does not?', 'bread'],
    ['A can of energy drink holds 500 ml. How many servings?', 'can'],
    ['An oat bar lists: oats, honey, milk. Which is there most of?', 'bar'],
    ['How much tap water counts towards hydration?', 'water'],
    ['A 400 g box of cereal has 50 g servings. How many?', 'cereal_box'],
    ['Is olive oil a fat?', 'oil'],
    ['How much does one banana weigh?', 'fruit'],
  ]) assert.equal(about(question), asset, question);
});

test('an unclear subject gets the neutral pack', () => {
  for (const question of ['What does “of which sugars” mean?', 'Is bread or yoghurt higher in protein?', 'How can sleep affect appetite?', 'Are frozen peas as good as tinned?', 'Can a food label be wrong?', '', null])
    assert.equal(about(question), NEUTRAL, String(question));
  assert.equal(about('How do they compare?', { visualType: 'compare_products', facts: [['Energy bar', '900 kJ'], ['Banana snack', '450 kJ']] }), NEUTRAL, 'neither side is favoured');
  assert.deepEqual(chooseProduct({ question: 'Which has more fat?', visualType: 'compare_products', facts: [['Yoghurt', '3 g'], ['Crisps', '30 g']] }), { asset: 'yoghurt', pair: ['yoghurt', 'crisps'] });
});

test('a picture never depends on the choices, the key or the explanation', () => {
  const question = 'Which of these foods is highest in fibre?';
  const plain = chooseProduct({ question });
  assert.deepEqual(chooseProduct({ question, options: { A: 'Bread', B: 'Milk' }, answer: 'A', correctAnswer: 'A', explanation: 'Bread has the most.' }), plain);
  assert.equal(plain.asset, NEUTRAL);
});

test('an asset_key in the sheet wins over the wording', () => {
  assert.equal(about('A yoghurt question', { assetKey: 'jar' }), 'jar');
  assert.equal(about('A yoghurt question', { assetKey: 'not_a_product' }), 'yoghurt');
});

test('servings are worked out from the pack and the serving', () => {
  const of = (pack, serving) => portions([['Pack size', pack], ['Serving', serving]]);
  assert.deepEqual(of('400 g', '50 g'), { pack: '400 g', serving: '50 g', count: 8, whole: true });
  assert.equal(of('1 kg', '250 g').count, 4);
  assert.equal(of('1 litre', '200 ml').count, 5);
  assert.deepEqual([of('500 g', '150 g').count, of('500 g', '150 g').whole], [3, false]);
  assert.equal(of('0.3 kg', '0.1 kg').count, 3, 'no rounding slip');
  assert.equal(of('500 ml', '50 g'), null);
  assert.equal(of('500 g', '0 g'), null);
  assert.equal(portions(null), null);
  assert.equal(asksServings('How many 50 g servings is that?'), true);
  assert.equal(asksServings('How much fibre is in your bowl?'), false);
});

test('the lit line is the one the answer is about', () => {
  const facts = [['Per 100 g', ''], ['Carbohydrate', '60 g'], ['of which sugars', '12 g'], ['Salt', '1 g']];
  assert.equal(litFact(facts, { answer: '12 g' }), 2);
  assert.equal(litFact(facts, { answer: 'The sugars are included in the carbohydrate' }), 2);
  assert.equal(litFact(facts, { answer: 'Salt' }), 3);
  assert.equal(litFact(facts, { answer: '2 g', explanation: 'Nothing named.' }), -1);
});

test('every opening has words, a name and a known movement', () => {
  for (const [key, item] of Object.entries(PRODUCTS)) { assert.ok(item.name && Array.isArray(item.words), key); assert.ok(['peel', 'twist', 'lift', 'ring', 'flaps', 'tear', 'fade', 'unwrap'].includes(item.motion), key); }
});
