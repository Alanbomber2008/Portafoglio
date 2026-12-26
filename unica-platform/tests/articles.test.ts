import { describe, expect, it } from 'vitest';
import { MARKET } from '../src/data/market';
import { longPanel, worstRun } from '../src/engine/market';
import { ORIGINAL_VEC } from '../src/engine/model';
import { the } from '../src/utils/format';

describe('a figure with its article', () => {
  it('takes the elided form only before eight, eleven and one', () => {
    expect(['8%', '80,5%', '11,2%', '1%', '1,4%', '9%', '18%', '10%', '110%'].map((x) => the('del', x))).toEqual(['dell’8%', 'dell’80,5%', 'dell’11,2%', 'dell’1%', 'dell’1,4%', 'del 9%', 'del 18%', 'del 10%', 'del 110%']);
    expect(the('Il', '8%')).toBe('L’8%');
  });
});
it('the worst four weeks in a row are those of the crash of 2020', () => {
  const x = worstRun(longPanel(MARKET, ORIGINAL_VEC), ORIGINAL_VEC)!;
  expect(x.end).toBe('2020-03-20');
  expect(x.loss).toBeCloseTo(-0.256, 2);
});
