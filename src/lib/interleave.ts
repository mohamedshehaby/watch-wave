/** Alternates `a` and `b` (a first) up to `limit` items; when one runs out the other continues. */
export function interleave<A, B>(a: A[], b: B[], limit: number): (A | B)[] {
  const out: (A | B)[] = [];
  for (let i = 0; out.length < limit && (i < a.length || i < b.length); i++) {
    if (i < a.length) out.push(a[i]);
    if (out.length < limit && i < b.length) out.push(b[i]);
  }
  return out;
}
