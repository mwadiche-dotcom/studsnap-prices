// node test.mjs: made-up lists, no calls to Brick Owl.
import assert from 'node:assert/strict';
import { colorLines, makeLines, readColors, readPrices } from './build.mjs';

const head = '6months_average_used,boid,6months_average_new,2year_average_new,2year_average_used,current_total_lots_all';
const csv = `${head}\r\n1.00,100-38,2.00,9,9,5\r\n,100-92,,4.00,0.00,3\r\n0.00,100-7,0.00,0.00,0.00,8\r\n3.00,200-38,,,,50\r\n5,300-38,5,5,5,1\r\n0.0004,400,,,,1\r\n`;
const rows = readPrices(csv);
assert.equal(rows.length, 6);
assert.deepEqual(rows[0], { boid: '100-38', fresh: 2, used: 1, lots: 5 });
assert.deepEqual([rows[1].fresh, rows[1].used], [4, null], '2 years when there is nothing in 6 months');

const colors = readColors({ 38: { id: '38', bl_ids: ['11'] }, 92: { id: '92', bl_ids: ['1', 49] }, 7: { bl_ids: [] } });
const lines = makeLines('P', rows, { 100: ['3001', '3001old'], 200: ['3001'], 400: ['stk1'] }, colors, 1.25);
assert.deepEqual(lines.sort(), [
  'P3001\t200\t11:3.75:,1::5,49::5', // 200 has more lots, 100 fills in the other colors
  'P3001old\t100\t11:1.25:2.5,1::5,49::5',
  'Pstk1\t400\t0:0.001:',
]);
assert.deepEqual(makeLines('S', [{ boid: '55', fresh: 10, used: null, lots: 1 }], { 55: ['75192-1'] }, colors, 1.5), ['S75192-1\t55\t0::15']);
assert.deepEqual(makeLines('S', [{ boid: '55-1', fresh: 10, used: null, lots: 1 }], { '55-1': ['10-1'] }, colors, 1), ['S10-1\t55-1\t0::10'], 'only parts have a color');
assert.throws(() => readPrices('boid,price\n1,2'), /no column/);
assert.deepEqual(colorLines({ 38: { name: 'Black', bl_ids: ['11'], bl_names: ['Black'] }, 5: { name: 'Odd', bl_ids: [0, 3] } }), ['C3\tOdd', 'C11\tBlack']);
console.log('ok');
