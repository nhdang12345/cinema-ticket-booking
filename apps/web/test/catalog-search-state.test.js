import { describe, expect, it } from 'vitest';
import { initialSearchState, searchReducer } from '@/features/catalog/search-state.js';

describe('autocomplete interactions', () => {
  it('opens without selecting a suggestion', () => {
    expect(searchReducer(initialSearchState, { type: 'opened' })).toEqual({ open: true, active: -1 });
  });
  it('discards a previous selection when the search changes', () => {
    expect(searchReducer({ open: true, active: 3 }, { type: 'queryChanged' })).toEqual({ open: true, active: -1 });
  });
  it('starts at the first result when moving down', () => {
    expect(searchReducer(initialSearchState, { type: 'optionMoved', count: 8, direction: 1 }).active).toBe(0);
  });
  it('starts at the last result when moving up', () => {
    expect(searchReducer(initialSearchState, { type: 'optionMoved', count: 8, direction: -1 }).active).toBe(7);
  });
  it.each([[7, 1, 0], [0, -1, 7]])('wraps from %i in direction %i to %i', (active, direction, expected) => {
    expect(searchReducer({ open: true, active }, { type: 'optionMoved', count: 8, direction }).active).toBe(expected);
  });
  it('never selects an option from an empty result set', () => {
    expect(searchReducer({ open: true, active: 5 }, { type: 'optionMoved', count: 0, direction: 1 })).toEqual({ open: true, active: -1 });
  });
  it('clears selection on close without mutating the previous state', () => {
    const previous = Object.freeze({ open: true, active: 4 });
    const closed = searchReducer(previous, { type: 'closed' });
    expect(closed).toEqual({ open: false, active: -1 });
    expect(searchReducer(closed, { type: 'opened' }).active).toBe(-1);
    expect(previous.active).toBe(4);
  });
});
