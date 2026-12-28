import { useEffect, useId, useReducer, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { queryKeys } from '@/lib/query-keys.js';
import { catalogApi } from './api.js';
import { moviePhase } from './browse.js';
import { initialSearchState, searchReducer } from './search-state.js';

export function MovieSearch({ value, onChange, onBlur, inputRef, error, onSelect, view }) {
  const id = useId();
  const navigate = useNavigate();
  const [debounced, setDebounced] = useState('');
  const [{ open, active }, dispatch] = useReducer(searchReducer, initialSearchState);
  const term = value.trim();
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(term), 300);
    return () => clearTimeout(timeout);
  }, [term]);
  const query = { q: debounced, pageSize: 8 };
  const suggestions = useQuery({
    queryKey: queryKeys.movies.list(query),
    queryFn: ({ signal }) => catalogApi.movies(query, signal),
    enabled: open && debounced !== '' && debounced === term && term.length <= 100,
  });
  const visible = open && term !== '' && term.length <= 100;
  const matches = debounced === term ? suggestions.data?.data ?? [] : [];
  const rows = view ? matches.filter((movie) => moviePhase(movie) === view) : matches;
  useEffect(() => {
    if (visible && active >= 0) {
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [active, id, visible]);

  function choose(movie) {
    dispatch({ type: 'closed' });
    if (onSelect) {
      onSelect(movie);
    } else {
      navigate(`/movies/${movie.id}`);
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      dispatch({ type: 'closed' });
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      dispatch({ type: 'optionMoved', count: rows.length, direction: event.key === 'ArrowDown' ? 1 : -1 });
    }
    if (event.key === 'Enter' && visible && rows[active]) {
      event.preventDefault();
      choose(rows[active]);
    }
  }

  return (
    <div className="relative min-w-0" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        dispatch({ type: 'closed' });
      }
    }}>
      <div className="space-y-1.5">
        <Label htmlFor={id}>Tìm tên phim</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={inputRef} id={id} name="q" type="text" value={value} maxLength={100} autoComplete="off"
            placeholder={view ? 'Nhập tên phim rồi nhấn Enter' : 'Nhập tên và chọn phim gợi ý'} className="catalog-control h-11 bg-card pl-9" role="combobox"
            aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? `${id}-list` : undefined}
            aria-activedescendant={visible && rows[active] ? `${id}-option-${active}` : undefined}
            aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-error` : undefined}
            onFocus={() => dispatch({ type: 'opened' })} onBlur={onBlur} onKeyDown={onKeyDown}
            onChange={(event) => {
              onChange(event.target.value);
              dispatch({ type: 'queryChanged' });
            }} />
        </div>
      </div>
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-destructive">{error}</p>}
      {visible && (
        <div className="absolute z-30 mt-2 max-h-72 w-full overflow-y-auto rounded-lg border bg-popover shadow-md motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-150">
          <ul id={`${id}-list`} role="listbox" aria-label="Phim gợi ý">
            {rows.map((movie, index) => (
              <li key={movie.id} id={`${id}-option-${index}`} role="option" aria-selected={active === index}
                className={`cursor-pointer px-4 py-3 text-sm hover:bg-accent ${active === index ? 'bg-accent' : ''}`}
                onMouseDown={(event) => event.preventDefault()} onClick={() => choose(movie)}>
                <span className="block break-words font-medium">{movie.title}</span>
                <span className="text-muted-foreground">{movie.durationMinutes} phút · {onSelect ? 'Chọn phim' : 'Xem chi tiết'}</span>
              </li>
            ))}
          </ul>
          {rows.length === 0 && (
            <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
              {debounced !== term || suggestions.isPending ? 'Đang tìm phim…'
                : suggestions.isError ? 'Không tải được gợi ý. Hãy nhập lại từ khóa để thử lại.' : 'Không tìm thấy phim phù hợp.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
