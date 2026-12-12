import type { ReactNode } from "react";

// The HeroUI Select and Autocomplete need matchMedia/ResizeObserver (absent in jsdom): native controls stand
// in, with the same props. The real ones are covered by scripts/visual/signed-in/preferences.mjs.
export const Filter = (p: { label: string; value: string; onSelect: (id: string) => void; children: ReactNode }) => (
  <label>
    {p.label}
    <select value={p.value} onChange={(e) => p.onSelect(e.target.value)}>
      {p.children}
    </select>
  </label>
);
export const Option = (p: { id: string; children: string }) => <option value={p.id}>{p.children}</option>;

export const GenresPicker = (p: {
  type: "movie" | "tv";
  genres: { id: number; name: string }[];
  value: number[];
  onChange: (ids: number[]) => void;
  atLimit: boolean;
}) => (
  <fieldset data-at-limit={p.atLimit} data-testid={`genres-${p.type}`}>
    {p.genres.map((g) => (
      <label key={g.id}>
        <input
          type="checkbox"
          checked={p.value.includes(g.id)}
          onChange={(e) => p.onChange(e.target.checked ? [...p.value, g.id] : p.value.filter((id) => id !== g.id))}
        />
        {g.name}
      </label>
    ))}
  </fieldset>
);
