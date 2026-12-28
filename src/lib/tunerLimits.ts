import { allowTunerLease } from "@/lib/authTokens";

const MIB = 1024 * 1024;
const HOUR_S = 3600;

/**
 * What one signed-in user may pull through the relay (`GET /api/tuner/proxy`).
 *
 * Requests. HLS playback is many small requests: a live stream with 2 s segments asks for a segment and a
 * playlist reload every 2 s (60 a minute), twice that when the audio is a separate rendition (120 a
 * minute, 2 a second); 6 s segments need a third of it. So:
 * - `perSecond` 4 sustains two such streams, or one with room for retries and a second tab;
 * - `burst` 300 covers a start (master and variant playlists, keys, ~30 s of buffer on two renditions),
 *   seeking and zapping through channels, then refills in 75 s.
 * - `lease` 20: the database is asked once per 20 requests, not per segment (see `allowTunerRequest`).
 *   `AUTH_LIMITS.tunerLeasePerUser` (900 an hour) times 20 is 18,000 requests an hour, 5 a second: above
 *   what one instance's bucket lets through, so it only bites when several instances serve one user.
 * - `blockSeconds` 60: after the database refuses, the instance refuses by itself for a minute.
 *
 * Bytes. A function lives `maxDuration` = 60 s, so one response is at most 60 s of a live stream:
 * - `responseBytes` 128 MiB is 60 s at 17 Mbit/s, above 1080p IPTV (4-10 Mbit/s) and four times a 10 s
 *   4K segment (25 Mbit/s, 31 MB). A longer file is cut and the player asks for the rest with Range.
 * - `manifestBytes` 2 MiB: an HLS manifest is read into memory to be rewritten. A real one is kilobytes
 *   (a 24 h VOD at 6 s segments is about 1.4 MiB). A larger `mpegurl` body is a channel list and is
 *   streamed through unchanged.
 * - `rewrittenBytes` 16 MiB: what a rewritten manifest may come to. The rewrite multiplies: every URI
 *   comes back as a relay URL holding the upstream URL percent-encoded and the visitor's own `ua`, `ref`
 *   and `origin`, so 2 MiB of one-character lines under a 400-character `ua` came to 459 MiB (measured)
 *   when nothing capped it. `rewriteHls` counts what it writes and gives up past this, and the relay
 *   answers 502. An honest manifest fits: a 24 h VOD at 6 s segments, short segment names under a
 *   400-character playlist URL and all three header params, comes to about 700 bytes a segment, 9.7 MiB.
 * - `bytesPerHour` 4 GiB is one stream at 8.9 Mbit/s around the clock; `byteBurst` 2 GiB is what a user
 *   who was idle may pull at once (a high-bitrate film's first half hour) before that rate applies.
 *
 * Memory, for manifests (every other body is streamed, a chunk at a time). While a manifest is read and
 * rewritten its request holds a slot, so one user has at most `inFlight` of them being read (24 MiB), and
 * the rewrite is synchronous, so an instance is rewriting one at a time (its working copies: the text, its
 * lines, the answer and its bytes, a few times `rewrittenBytes`). But the rewritten manifest gives its slot
 * back when the handler returns, before the client has taken a byte of it, and is charged to the byte
 * budget as it is built. So what a user who reads slowly can leave waiting to be sent on an instance is
 * NOT `inFlight` manifests; only that budget bounds it: `byteBurst` / `rewrittenBytes` = 128 manifests,
 * 2 GiB of answers. Open before the relay is public (the route's `ponytail:` comment names the upgrade).
 *
 * In flight. A live stream with separate audio has at most four relay requests open at one instant: a
 * segment and a playlist reload for each of its two renditions. So:
 * - `inFlight` 12 for one user on one instance: two such streams (8) and four more for what overlaps them
 *   (a key or an init segment, the channel list or programme guide loading behind the player, a retry
 *   that starts before the request it replaces has gone). Past it the relay answers 429 with
 *   `Retry-After: 1` and charges nothing; a slot comes back when its response ends, however it ends
 *   (`takeTunerSlot`). It is also what one user can hold open here: 12 upstream connections.
 *   The player does not wait and come back: hls.js takes a 4xx as final, so a 429 on a segment or a
 *   playlist stops playback. Nothing but playback itself may therefore reach this cap, hence the next one.
 * - `inFlightImages` 4: a request the browser makes for an image (`Sec-Fetch-Dest: image`) gets a slot only
 *   while fewer than this many of the user's requests are in flight, whatever they are for. So images
 *   never hold more than four slots, and the eight that two streams need stay out of their reach. Tuner
 *   makes such a request for every channel logo on screen, to tint its tile: 60 rows of the guide, up to
 *   200 of the channel panel, all at once and with nothing on its side to space them out, and a logo host
 *   that is gone keeps its slot for `connectMs`. Counted like any other request they took all twelve, and
 *   the segment behind them got the 429. The rest of a screenful is now refused at once, uncharged: its
 *   tiles keep their grey, and Tuner asks again the next time it shows the row. A browser that sends no
 *   such header (Safari before 16.4) is not told apart: its tints count as any other request.
 *
 * Time. The upstream is a host the visitor named, so the relay does not wait on it for long (`pinnedFetch`
 * applies both to each connection, so to every redirect hop):
 * - `connectMs` 8 s for the connection to be up, the TLS handshake included. A reachable host takes well
 *   under a second; 8 s leaves room for a lost SYN's retransmissions (1, 3 and 7 s after the first), ends
 *   before hls.js (Tuner's player) stops waiting for the first byte of a segment or a playlist (10 s), so
 *   the player gets the relay's 502 and not its own timeout, and six of them (a full redirect chain) still
 *   fit in the function's 60 s.
 * - `idleMs` 15 s with no byte from the upstream, before the headers or in the middle of the body: more
 *   than two 6 s live segments and than the 10 s hls.js waits for a first byte, so a stream that is only
 *   slow to start is not cut; a quarter of the function's 60 s, so a dead one does not hold a connection
 *   and a slot for all of it. A body nobody reads (a paused player) counts as idle too.
 */
export const TUNER_LIMITS = {
  perSecond: 4,
  burst: 300,
  lease: 20,
  blockSeconds: 60,
  responseBytes: 128 * MIB,
  manifestBytes: 2 * MIB,
  rewrittenBytes: 16 * MIB,
  bytesPerHour: 4096 * MIB,
  byteBurst: 2048 * MIB,
  inFlight: 12,
  inFlightImages: 4,
  connectMs: 8_000,
  idleMs: 15_000,
} as const;

type State = {
  at: number;
  tokens: number;
  bytes: number;
  lease: number;
  blockedUntil: number;
  buying?: Promise<boolean>;
};

// ponytail: per-instance memory. Each serverless instance has its own buckets and a cold start begins
// full, so with N instances a user gets up to N times the burst, N times the byte budget and N times the
// slots in flight; only the request count is bounded across instances (the lease, counted in Postgres,
// per user and for the whole site). A shared byte budget needs a shared counter that is cheap to bump per
// chunk (Redis/Upstash INCRBY, or bytes written to the database once per response), which is the upgrade
// before the relay is public on more than a hobby deployment.
const users = new Map<string, State>();
const MAX_TRACKED = 5000;

function stateOf(userId: string, now: number): State {
  let state = users.get(userId);
  if (!state) {
    // After an idle hour both buckets are full again and any block has passed: forgetting loses nothing.
    if (users.size >= MAX_TRACKED) users.forEach((s, id) => now - s.at > HOUR_S * 1000 && users.delete(id));
    state = { at: now, tokens: TUNER_LIMITS.burst, bytes: TUNER_LIMITS.byteBurst, lease: 0, blockedUntil: 0 };
    users.set(userId, state);
  }
  const seconds = Math.max(0, now - state.at) / 1000;
  state.tokens = Math.min(TUNER_LIMITS.burst, state.tokens + seconds * TUNER_LIMITS.perSecond);
  state.bytes = Math.min(TUNER_LIMITS.byteBurst, state.bytes + (seconds * TUNER_LIMITS.bytesPerHour) / HOUR_S);
  state.at = now;
  return state;
}

/**
 * Counts one relay request for the user. Answers 0 when it may go ahead, otherwise the seconds to wait
 * (the 429's Retry-After). In order: an earlier database refusal still in force, the byte budget (spent
 * by `capStream`), this instance's token bucket, then the lease: every `lease` requests the instance buys
 * the next `lease` from the database, so a request costs a query only once in 20. Throws when that
 * purchase fails; the caller refuses (fail closed).
 */
export async function allowTunerRequest(userId: string, now = Date.now()): Promise<number> {
  const state = stateOf(userId, now);
  if (state.blockedUntil > now) return Math.ceil((state.blockedUntil - now) / 1000);
  if (state.bytes <= 0) return Math.ceil((-state.bytes * HOUR_S) / TUNER_LIMITS.bytesPerHour) + 1;
  if (state.tokens < 1) return Math.ceil((1 - state.tokens) / TUNER_LIMITS.perSecond);
  state.tokens -= 1;
  // Parallel requests share one purchase, and each purchase admits `lease` of them: the ones left over
  // buy the next. A refusal is remembered so it is not asked again per request. Nothing awaits between
  // the last check and the decrement below, so `lease` never goes negative.
  while (state.lease < 1) {
    state.buying ??= allowTunerLease(userId)
      .then((allowed) => {
        if (allowed) state.lease += TUNER_LIMITS.lease;
        else state.blockedUntil = Date.now() + TUNER_LIMITS.blockSeconds * 1000;
        return allowed;
      })
      .finally(() => {
        state.buying = undefined;
      });
    if (!(await state.buying)) return TUNER_LIMITS.blockSeconds;
  }
  state.lease -= 1;
  return 0;
}

// A user's relay requests in flight on this instance. Its own map, not part of `State`: an entry is
// dropped when it reaches zero, so it needs no eviction, and evicting a `State` cannot lose a count.
const flights = new Map<string, { count: number }>();

/**
 * Takes one of the user's `inFlight` slots on this instance: answers the function that gives it back, or
 * null when all are taken. A lower `ceiling` (`inFlightImages`, for a request the player can do without)
 * gets one only while fewer than that many are taken: such requests share the lowest slots with everything
 * else and never hold a higher one. Nothing is awaited between the check and the count, so parallel
 * requests cannot all see a free slot. The release is safe to call from every way a response can end, more
 * than once: it counts once (it closes over its own counter, so a late call can never touch a slot taken
 * afterwards).
 */
export function takeTunerSlot(userId: string, ceiling: number = TUNER_LIMITS.inFlight): (() => void) | null {
  const flight = flights.get(userId) ?? { count: 0 };
  if (flight.count >= ceiling) return null;
  flight.count += 1;
  flights.set(userId, flight);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    flight.count -= 1;
    if (flight.count === 0 && flights.get(userId) === flight) flights.delete(userId);
  };
}

/** How many of the user's slots are taken on this instance. */
export const tunerInFlight = (userId: string): number => flights.get(userId)?.count ?? 0;

/** Takes relayed bytes off the user's budget; false once it is used up. */
export function spendTunerBytes(userId: string, count: number): boolean {
  const state = users.get(userId);
  if (!state) return true;
  state.bytes -= count;
  return state.bytes > 0;
}

/**
 * A relayed body, counted: past `limit` bytes, or once the user's byte budget is used up, the stream
 * errors (the client sees a cut connection, never a short body that looks complete) and the upstream
 * read is cancelled, which closes the upstream connection. `onEnd` runs once the upstream body is over
 * for any reason: read to its end, failed, cut here, or cancelled because the client went away.
 */
export function capStream(
  body: ReadableStream<Uint8Array>,
  userId: string,
  limit: number = TUNER_LIMITS.responseBytes,
  onEnd: () => void = () => {},
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  // Settles when the body closes, errors or is cancelled, which is every branch below and nothing else.
  reader.closed.then(onEnd, onEnd);
  let total = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) return controller.close();
      total += value.byteLength;
      const funded = spendTunerBytes(userId, value.byteLength);
      if (total > limit || !funded) {
        await reader.cancel().catch(() => {});
        return controller.error(new Error("tuner relay byte cap"));
      }
      controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

/**
 * Reads a body into text if it fits in `cap` bytes; otherwise hands back the whole body as a stream
 * (what was read, then the rest), so an oversized "manifest" is never held in memory.
 */
export async function readUpTo(body: ReadableStream<Uint8Array>, cap: number): Promise<{ text: string } | { rest: ReadableStream<Uint8Array> }> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  for (let total = 0; total <= cap; ) {
    const { done, value } = await reader.read();
    // As Response.text(): UTF-8, a leading BOM dropped.
    if (done) return { text: new TextDecoder().decode(Buffer.concat(chunks)) };
    chunks.push(value);
    total += value.byteLength;
  }
  return {
    rest: new ReadableStream<Uint8Array>({
      async pull(controller) {
        const buffered = chunks.shift();
        if (buffered) return controller.enqueue(buffered);
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    }),
  };
}

/** Tests only: forget every user's buckets and slots. */
export const resetTunerLimits = (): void => {
  users.clear();
  flights.clear();
};
