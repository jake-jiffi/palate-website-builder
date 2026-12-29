/**
 * Parts for the site's one signature moment. They are mechanisms, not effects: each hands you a number
 * or a state, and the subject decides what it looks like.
 *
 *   track(el, fn)     how far el has scrolled through the window, 0 to 1
 *   pin(section, fn, { phone })  the same while a stage stays put, with numbered steps and a phone version
 *   along(strip, stops)  carries a strip wider than the screen sideways, every stop whole on every phone
 *   handle(el, opts)  something the visitor drags, flicks, or moves with the arrow keys
 *   spring(fn)        a value that follows another with weight, and can change its mind halfway
 *   frames(el, fn)    a drawing loop that only runs on screen and eases off on slow phones
 *   pieces(el, by)    a heading cut into words or letters, still one sentence to a screen reader
 *   morph(change)     any change of layout, animated from the old one to the new
 *
 * They also set --p (track, pin) or --v (handle) on the element, so most moments are drawn in CSS.
 * Stopping anywhere is safe: track and pin finish what they were doing. Reduced motion is handled here
 * too: values arrive at once, nothing coasts, no loop runs by itself.
 */
const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reduced = () => Boolean(query?.matches);
const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
type Stop = () => void;

// One frame loop for everything. It sleeps when nothing asked to be updated.
const jobs = new Set<(time: number) => boolean | void>();
let running = false;
function tick(time: number) {
  for (const job of [...jobs]) if (job(time) === false) jobs.delete(job);
  if (jobs.size) requestAnimationFrame(tick); else running = false;
}
function each(job: (time: number) => boolean | void) { jobs.add(job); if (!running) { running = true; requestAnimationFrame(tick); } }

// Measured only when the layout changes, so scrolling never forces the page to be laid out again.
function follow(el: HTMLElement, measure: (top: number, height: number) => [start: number, end: number], update: (p: number, room: number) => void): Stop {
  let start = 0, end = 1, last = -1, near = true;
  const read = () => { const p = clamp((scrollY - start) / Math.max(1, end - start)); if (p !== last) update((last = p), end - start); return false; };
  const layout = () => { const box = el.getBoundingClientRect(); [start, end] = measure(box.top + scrollY, box.height); last = -1; each(read); };
  const scroll = () => { if (near) each(read); };
  const sizes = new ResizeObserver(layout), sight = new IntersectionObserver(([entry]) => { near = Boolean(entry?.isIntersecting); each(read); }, { rootMargin: '25%' });
  sizes.observe(document.documentElement); sizes.observe(el); sight.observe(el);
  const stage = el.querySelector('[data-stage]'); if (stage) sizes.observe(stage);
  addEventListener('scroll', scroll, { passive: true });
  layout();
  return () => { sizes.disconnect(); sight.disconnect(); removeEventListener('scroll', scroll); };
}

const phone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 48rem)').matches;

// While the visitor scrolls, the value follows. When they stop partway, it carries on the way they were
// going to the next finished state, and never runs back against them: a scene that rewinds looks broken.
// A resting thumb slips a few pixels, so it takes SLIP of them the other way to count as turning back.
const SLIP = 24;
function settling(rests: number[] | null, set: (p: number) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined, first = true, on = true, far = 0, goal = 0;
  const ease = spring(set, { stiffness: 210, damping: 29 }), nearest = (p: number) => (rests ?? [p]).reduce((best, at) => (Math.abs(at - p) < Math.abs(best - p) ? at : best));
  return (p: number, room: number) => {
    clearTimeout(timer);
    if (first) { first = false; far = p; goal = nearest(p); ease.jump(goal); return; }
    if (!rests) { ease(p); return; }
    if (on ? p >= far : p <= far) far = p;
    else if (Math.abs(p - far) * room > SLIP || p <= 0 || p >= 1) { on = !on; far = p; }
    goal = on ? Math.max(goal, p) : Math.min(goal, p); // already finished ahead of the scroll: wait there
    ease(goal);
    timer = setTimeout(() => {
      const close = nearest(goal), next = on ? rests.filter(at => at >= goal) : rests.filter(at => at <= goal);
      ease((goal = Math.abs(close - goal) < 0.04 || !next.length ? close : on ? Math.min(...next) : Math.max(...next)));
    }, 140);
  };
}

/**
 * 0 when el's top meets the bottom of the window, 1 when its bottom meets the top; `from` and `to` narrow
 * it. It comes to rest on one of `rests` (0 or 1 unless you say). Pass null only for a picture or a
 * texture that looks finished at every value.
 */
export function track(el: HTMLElement, onChange?: (p: number) => void, { from = 0.1, to = 0.5, still = 1, rests = [0, 1] as number[] | null } = {}): Stop {
  const set = (p: number) => { el.style.setProperty('--p', p.toFixed(4)); onChange?.(clamp(p)); };
  if (reduced()) { set(still); return () => {}; }
  return follow(el, (top, height) => { const begin = Math.max(0, top - innerHeight), span = top + height - begin; return [begin + span * from, begin + span * to]; }, settling(rests, set));
}

type Scene = { steps?: number; /** screens of scrolling for each step */ length?: number; /** where it may come to rest, 0 to 1; the end of each step unless you say, or null if it looks finished at every value */ rests?: number[] | null };
/**
 * <section data-motion="pin"><div data-stage>...</div></section>. The stage stays while the section goes
 * past, and comes to rest at the end of a step. Every rest has to read as a finished picture, the first
 * one too: it is what people see before they scroll.
 *
 * `phone` is not optional. A phone is tall, narrow and scrolled in flicks, so a scene made for a desk
 * leaves it with empty screens. Say "stack" for no pinning at all (the section takes its natural height
 * and shows its last state, so lay it out as a list), or give a shorter scene. Somebody who asked for less
 * movement gets the stacked version too, on any screen. If the scene covers words, style [data-stacked] so
 * they can all be read, and do the same for a page with no script, where data-step is never set.
 *
 * Give the stage a min-height, never a height. If its words need more than the screen, the visitor reads to
 * the end of them first, and then it stays put.
 */
export function pin(section: HTMLElement, onChange: ((state: { p: number; step: number; within: number }) => void) | undefined, options: Scene & { phone: 'stack' | Scene }): Stop {
  let stop: Stop = () => {};
  const start = () => {
    stop();
    const small = phone(), scene: Scene = small && options.phone !== 'stack' ? { ...options, ...options.phone } : options;
    const steps = scene.steps ?? 1, length = Math.min(scene.length ?? 0.8, small ? 0.7 : 1.5), rests = scene.rests === undefined ? Array.from({ length: steps + 1 }, (_, i) => i / steps) : scene.rests;
    const set = (value: number) => {
      const p = clamp(value), step = Math.min(steps - 1, Math.floor(p * steps + 0.0001));
      section.style.setProperty('--p', p.toFixed(4)); section.dataset.step = String(step);
      onChange?.({ p, step, within: clamp(p * steps - step) });
    };
    section.toggleAttribute('data-stacked', reduced() || (small && options.phone === 'stack'));
    const stage = section.querySelector<HTMLElement>('[data-stage]');
    if (section.hasAttribute('data-stacked')) { section.style.height = ''; if (stage) stage.style.top = ''; set(1); stop = () => {}; return; }
    stop = follow(section, top => {
      const room = Math.min(innerHeight, (stage && parseFloat(getComputedStyle(stage).minHeight)) || innerHeight), over = Math.max(0, (stage?.offsetHeight ?? 0) - room); // room: what a bar at the bottom of the phone leaves
      if (stage) stage.style.top = over ? `${-over}px` : '';
      section.style.height = `calc(${(1 + steps * length) * 100}svh + ${over}px)`;
      return [top + over, top + section.offsetHeight - innerHeight];
    }, settling(rests, set));
  };
  start();
  const turn = matchMedia('(max-width: 48rem)'); turn.addEventListener('change', start);
  return () => { turn.removeEventListener('change', start); stop(); };
}

/**
 * For a strip wider than the screen: a street, a timeline, a row of rooms. Call the result with pin()'s p and
 * it carries the strip from stop to stop, with `steps` one less than there are stops. Each stop comes to rest
 * whole, however narrow the phone, and where there's room the ones beside it are all in or all out.
 */
export function along(strip: HTMLElement, stops: Iterable<Element> | ArrayLike<Element>, { margin = 16 } = {}) {
  const all = Array.from(stops as ArrayLike<Element>) as HTMLElement[]; let marks = [0], now = 0;
  const show = (p: number) => {
    now = clamp(p); const at = now * (marks.length - 1), i = Math.min(Math.floor(at), Math.max(0, marks.length - 2)), next = marks[i + 1] ?? marks[i];
    strip.style.transform = strip.closest('[data-stacked]') ? '' : `translate3d(${-(marks[i] + (next - marks[i]) * (at - i)).toFixed(1)}px, 0, 0)`;
  };
  const measure = () => {
    const frame = strip.parentElement!, wide = frame.clientWidth, left = frame.getBoundingClientRect().left; strip.style.transform = 'none';
    for (const stop of all) stop.style.maxWidth = `${wide - margin * 2}px`;
    const boxes = all.map(stop => { const box = stop.getBoundingClientRect(); return [box.left - left, box.right - left]; }), end = Math.max(0, strip.getBoundingClientRect().right - left - wide);
    marks = boxes.map(([a, b], i) => {
      const least = b + margin - wide, most = a - margin, want = clamp(clamp((a + b - wide) / 2, 0, end), least, most);
      const clear = (x: number) => boxes.every(([c, d], j) => j === i || d <= x || c >= x + wide || (c >= x && d <= x + wide));
      for (let by = 0; by <= most - least; by += 4) for (const x of [want + by, want - by]) if (x >= least && x <= most && clear(x)) return x;
      return want;
    });
    show(now);
  };
  const sizes = new ResizeObserver(measure); for (const el of [strip.parentElement!, strip, ...all]) sizes.observe(el);
  measure(); return show;
}

/** A value with weight. Call the result with a new target at any time; it carries on from where it is. */
export function spring(onChange: (value: number) => void, { value = 0, stiffness = 170, damping = 22 } = {}) {
  let at = value, speed = 0, target = value, before = 0;
  const step = (time: number) => {
    let left = Math.min(0.064, before ? (time - before) / 1000 : 0.016); before = time;
    while (left > 0) { const dt = Math.min(left, 0.008); speed += (stiffness * (target - at) - damping * speed) * dt; at += speed * dt; left -= dt; }
    if (Math.abs(speed) < 0.002 && Math.abs(target - at) < 0.0005) { at = target; speed = 0; before = 0; onChange(at); return false; }
    onChange(at); return true;
  };
  const jump = (next: number) => { at = target = next; speed = 0; before = 0; onChange(at); };
  return Object.assign((next: number, push?: number) => { target = next; if (push !== undefined) speed = push; if (reduced()) { at = next; speed = 0; onChange(at); } else each(step); }, { jump });
}

type HandleOptions = { label: string; value?: number; axis?: 'x' | 'y'; /** pixels of drag for the whole range; the element's own size if left out */ range?: number; /** says the value aloud, such as "440 hertz" */ say?: (v: number) => string; /** where it comes to rest after a flick */ rest?: (v: number) => number; step?: number; onChange?: (v: number, held: boolean) => void };
/** Something to take hold of. A finger, a mouse or the arrow keys all move the same 0 to 1 value. */
export function handle(el: HTMLElement, { label, value = 0, axis = 'x', range, say = v => `${Math.round(v * 100)}%`, rest = v => v, step = 0.05, onChange }: HandleOptions) {
  let held = false, from = 0, begun = 0, speed = 0, lastAt = 0, lastTime = 0, now = value, goal = value;
  const show = (v: number) => { now = clamp(v); el.style.setProperty('--v', now.toFixed(4)); el.setAttribute('aria-valuenow', String(Math.round(now * 100))); el.setAttribute('aria-valuetext', say(now)); onChange?.(now, held); };
  const move = spring(show, { value, stiffness: 120, damping: 18 });
  const go = (v: number, push?: number) => { goal = clamp(v); move(goal, push); }; // steps add to where it's heading, not to where it has got to
  const place = (event: PointerEvent) => (axis === 'x' ? event.clientX : -event.clientY);
  const size = () => range ?? (axis === 'x' ? el.clientWidth : el.clientHeight) ?? 1;
  el.dataset.motion = 'handle'; el.dataset.axis = axis; el.tabIndex = 0; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', label);
  el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100'); el.setAttribute('aria-orientation', axis === 'x' ? 'horizontal' : 'vertical');
  el.addEventListener('pointerdown', event => { if (event.button) return; held = true; el.dataset.held = ''; from = now; begun = lastAt = place(event); lastTime = event.timeStamp; speed = 0; el.setPointerCapture(event.pointerId); });
  el.addEventListener('pointermove', event => {
    if (!held) return;
    const at = place(event), gap = Math.max(1, event.timeStamp - lastTime);
    speed = speed * 0.6 + ((at - lastAt) / size() / gap) * 1000 * 0.4; lastAt = at; lastTime = event.timeStamp;
    go(from + (at - begun) / size());
  });
  const release = () => { if (!held) return; held = false; delete el.dataset.held; go(rest(clamp(now + (reduced() ? 0 : speed * 0.18))), reduced() ? undefined : speed); };
  el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('lostpointercapture', release);
  el.addEventListener('keydown', event => {
    const by = ({ ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: step * 4, PageDown: -step * 4 } as Record<string, number>)[event.key];
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : by === undefined ? null : goal + by;
    if (to === null) return;
    event.preventDefault(); go(to);
  });
  show(value);
  return { set: (v: number) => go(v), get value() { return now; } };
}

/**
 * Calls draw(seconds, quality) while el is on screen. quality starts at 1 and drops to 0.25 if frames
 * run long: draw fewer things, or at a lower resolution. With reduced motion it draws once, at `still`.
 */
export function frames(el: Element, draw: (seconds: number, quality: number) => void, { still = 1.5 } = {}): Stop {
  if (reduced()) { const once = new ResizeObserver(() => draw(still, 1)); once.observe(el); return () => once.disconnect(); }
  let seen = false, quality = 1, slow = 0, before = 0, clock = 0;
  const step = (time: number) => {
    if (!seen || document.hidden) { before = 0; return false; }
    const gap = before ? time - before : 16; before = time; clock += Math.min(gap, 50) / 1000;
    slow = gap > 24 ? slow + 1 : Math.max(0, slow - 0.25);
    if (slow > 12 && quality > 0.25) { quality /= 2; slow = 0; }
    draw(clock, quality); return true;
  };
  const sight = new IntersectionObserver(([entry]) => { seen = Boolean(entry?.isIntersecting); if (seen) each(step); });
  const wake = () => { if (seen && !document.hidden) each(step); };
  sight.observe(el); document.addEventListener('visibilitychange', wake);
  return () => { seen = false; sight.disconnect(); document.removeEventListener('visibilitychange', wake); };
}
/** Sizes a canvas to its box, sharp but never more than twice the pixels, and hands back its context. */
export function fit(canvas: HTMLCanvasElement, quality = 1) {
  const scale = Math.min(devicePixelRatio || 1, 2) * (quality < 1 ? Math.max(0.5, quality) : 1), width = Math.round(canvas.clientWidth * scale), height = Math.round(canvas.clientHeight * scale);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const context = canvas.getContext('2d')!; context.setTransform(scale, 0, 0, scale, 0, 0);
  return { context, width: canvas.clientWidth, height: canvas.clientHeight };
}

/** Cuts text into pieces to move one by one, each with --i. The sentence itself stays whole for a screen reader. */
export function pieces(el: HTMLElement, by: 'words' | 'letters' = 'words'): HTMLElement[] {
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim(), spoken = document.createElement('span'), shown = document.createElement('span');
  spoken.textContent = text; spoken.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  shown.setAttribute('aria-hidden', 'true');
  let i = 0; const made: HTMLElement[] = [];
  text.split(' ').forEach((word, at) => {
    if (at) shown.append(' ');
    const whole = document.createElement('span'); whole.className = 'motion-piece'; shown.append(whole);
    if (by === 'words') { whole.textContent = word; whole.style.setProperty('--i', String(i++)); made.push(whole); return; }
    for (const letter of word) { const one = document.createElement('span'); one.className = 'motion-piece'; one.textContent = letter; one.style.setProperty('--i', String(i++)); whole.append(one); made.push(one); }
  });
  el.replaceChildren(spoken, shown);
  return made;
}

/** Makes a change to the page and lets the browser move everything from its old place to its new one. Name what should travel with view-transition-name. */
export async function morph(change: () => void | Promise<void>): Promise<void> {
  const page = document as Document & { startViewTransition?: (change: () => void | Promise<void>) => { finished: Promise<void> } };
  if (reduced() || !page.startViewTransition) { await change(); return; }
  await page.startViewTransition(change).finished.catch(() => {});
}
