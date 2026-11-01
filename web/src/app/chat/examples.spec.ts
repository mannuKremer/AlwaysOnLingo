import { pickExamples } from './examples';

describe('pickExamples', () => {
  it('picks the asked number of different examples', () => {
    const examples = pickExamples(3);

    expect(examples).toHaveLength(3);
    expect(new Set(examples).size).toBe(3);
  });

  it('follows the random source', () => {
    const first = pickExamples(3, () => 0);
    const last = pickExamples(3, () => 0.999);

    expect(first).toEqual([
      'I start working in a cafe next week',
      'I am moving abroad with my wife and two kids',
      'I need to see a doctor, I have a fever',
    ]);
    expect(last[0]).toBe('I want to make small talk about the weather');
  });

  it('gives the whole pool, never more, when asked for too many', () => {
    const examples = pickExamples(1000);

    expect(examples).toHaveLength(24);
    expect(new Set(examples).size).toBe(24);
  });
});
