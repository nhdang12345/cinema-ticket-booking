export const initialSearchState = { open: false, active: -1 };

export function searchReducer(state, action) {
  switch (action.type) {
    case 'opened':
      return { ...state, open: true };
    case 'closed':
      return initialSearchState;
    case 'queryChanged':
      return { open: true, active: -1 };
    case 'optionMoved': {
      const { count, direction } = action;
      let active = -1;
      if (count > 0) {
        active = state.active < 0 ? (direction === 1 ? 0 : count - 1)
          : (state.active + direction + count) % count;
      }
      return { open: true, active };
    }
    default:
      throw new Error(`Unknown search action: ${action.type}`);
  }
}
