// Profiles: named sets of spaces, one shown at a time (like Arc's spaces).
// Shared state, so every copy of this mod agrees and it survives restarts:
//   profiles.list    [{ id, name, color, icon }] in order
//   profiles.of      space id -> profile id
//   profiles.active  the profile shown
//   profiles.icons   space id -> the icon picked for it
//   profiles.last    profile id -> the space last used in it
import { run, setShared, shared } from "herdr";

const COLORS = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
export const ICONS = ["briefcase", "house", "user", "code", "terminal", "globe", "book",
  "pen", "clapper", "rocket", "zap", "sparkles", "star", "heart",
  "folder", "inbox", "utensils", "camera", "music", "database", "flask"];
export const iconOf = p => ICONS.includes(p.icon) ? p.icon : p.id === "office" ? "briefcase" : p.id === "personal" ? "house" : "sparkles";
// A space's icon until one is picked in its menu, by name; any other gets the folder.
const SPACE_ICONS = {
  vidwip: "clapper", vidwip_landing: "rocket", website: "globe", docs: "book", syncin: "inbox",
  character: "user", "eat-club-nepal": "utensils", zekyaa: "zap", reasonyx: "sparkles", vxwell: "pen",
};
export function spaceIcon(space) {
  const picked = object("profiles.icons")[space.id];
  return ICONS.includes(picked) ? picked : SPACE_ICONS[space.name.toLowerCase()] ?? "folder";
}
export const setSpaceIcon = (space, icon) => setShared("profiles.icons", { ...object("profiles.icons"), [space]: icon });
export const freeIcon = () => {
  const used = profiles().map(iconOf);
  return ICONS.find(i => !used.includes(i)) ?? ICONS[0];
};
const object = key => { const v = shared(key); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };

// First run only: spaces under an "office" folder start in Office, the rest in Personal.
function seed(sp) {
  setShared("profiles.list", [{ id: "office", name: "Office", color: "ansi4" }, { id: "personal", name: "Personal", color: "ansi3" }]);
  setShared("profiles.of", Object.fromEntries(sp.map(s => [s.id, /\/office(\/|$)/.test(s.folder ?? "") ? "office" : "personal"])));
}

export function profiles() {
  const list = shared("profiles.list");
  return Array.isArray(list) && list.length ? list : [{ id: "office", name: "Office", color: "ansi4" }];
}
export const activeProfile = () => {
  const list = profiles();
  return list.find(p => p.id === shared("profiles.active")) ?? list[0];
};
export function profileOf(space) {
  const id = object("profiles.of")[space];
  const list = profiles();
  return list.some(p => p.id === id) ? id : list[0].id;
}
export const moveSpace = (space, profile) => setShared("profiles.of", { ...object("profiles.of"), [space]: profile });

export function addProfile(name, icon, space) {
  const list = profiles();
  const uses = c => list.filter(p => p.color === c).length;
  const color = COLORS.reduce((best, c) => uses(c) < uses(best) ? c : best);
  const id = `p${Date.now().toString(36)}`;
  setShared("profiles.list", [...list, { id, name, color, icon }]);
  if (space) moveSpace(space, id);
  setShared("profiles.active", id);
}
export const editProfile = (id, change) => setShared("profiles.list", profiles().map(p => p.id === id ? { ...p, ...change } : p));

export const shiftProfile = (id, by) => placeProfile(id, profiles().findIndex(p => p.id === id) + by);

export function placeProfile(id, to) {
  const list = [...profiles()];
  const from = list.findIndex(p => p.id === id);
  if (from < 0 || from === to || to < 0 || to >= list.length) return;
  list.splice(to, 0, list.splice(from, 1)[0]);
  setShared("profiles.list", list);
}

// Its spaces go to the profile beside it; nothing is closed.
export function removeProfile(id) {
  const list = profiles();
  const at = list.findIndex(p => p.id === id);
  if (at < 0 || list.length < 2) return;
  const heir = (list[at - 1] ?? list[at + 1]).id;
  // Spaces with no entry count as the first profile's, so give those one too.
  setShared("profiles.of", Object.fromEntries(Object.entries(object("profiles.of")).map(([s, p]) => [s, p === id ? heir : p])));
  setShared("profiles.list", list.filter(p => p.id !== id));
  if (shared("profiles.active") === id) setShared("profiles.active", heir);
}

// Keeps the shown profile and the selected space together.
export class ProfileSync {
  // Before drawing. `rows`: the listed spaces in order; a worktree row (`tree`) goes
  // where its checkout above it is. Returns profile id -> its rows.
  update(sp, rows) {
    if (!sp.length) return this.split(rows);
    if (!Array.isArray(shared("profiles.list"))) seed(sp);
    const of = object("profiles.of");
    const fresh = sp.filter(s => !of[s.id]);
    if (fresh.length) {
      const id = activeProfile().id;
      setShared("profiles.of", { ...of, ...Object.fromEntries(fresh.map(s => [s.id, id])) });
    }
    const pages = this.split(rows);
    const active = sp.find(s => s.active)?.id;
    if (active && active !== this.seen) {
      const home = [...pages].find(([, mine]) => mine.some(r => r.w.id === active))?.[0];
      // Not listed yet (a new space waiting for its git): look again next time.
      if (home) {
        this.seen = active;
        const last = object("profiles.last");
        if (last[home] !== active) setShared("profiles.last", { ...last, [home]: active });
        // Swiping on before an earlier selection landed: that one doesn't pull the list back.
        const late = this.going && this.going.space !== active && Date.now() < this.going.until;
        if (!late) {
          this.going = null;
          if (shared("profiles.active") !== home) setShared("profiles.active", home);
        }
      }
    }
    this.pages = pages;
    return pages;
  }

  split(rows) {
    const pages = new Map(profiles().map(p => [p.id, []]));
    let home = null;
    for (const r of rows) {
      if (!r.tree || !home) home = profileOf(r.w.id);
      pages.get(home).push(r);
    }
    return pages;
  }

  // Shows a profile and the space last used in it; an empty one leaves the terminals as they are.
  show(id) {
    if (activeProfile().id === id) return;
    setShared("profiles.active", id);
    const mine = this.pages?.get(id) ?? [];
    const last = object("profiles.last")[id];
    const target = mine.find(r => r.w.id === last) ?? mine[0];
    if (!target || target.w.active) { this.going = null; return; }
    this.going = { space: target.w.id, until: Date.now() + 1000 };
    run("space.select", { id: target.w.id });
  }

  step(by) {
    const list = profiles();
    const next = list[list.findIndex(p => p.id === activeProfile().id) + by];
    if (next) this.show(next.id);
  }
}

// Two fingers sideways over the list. The page follows them; past a third of its width,
// or lifted after a short flick, it goes to the next profile. One profile per gesture:
// what a trackpad coasts on with afterwards is ignored.
const QUIET = 250;
export class Swipe {
  constructor() { this.drag = 0; this.last = 0; this.g = null; }

  wheel(e, cx, width, zoom, step) {
    const now = Date.now();
    if (e.touch_phase === "started" || !this.g || now - this.last > QUIET) this.g = { x: 0, y: 0, side: null, done: false };
    this.last = now;
    const g = this.g;
    if (g.done) { if (g.side) cx.stop_propagation(); return; }
    g.x += e.delta.x / zoom;
    g.y += e.delta.y / zoom;
    if (g.side === null && Math.abs(g.x) + Math.abs(g.y) > 6) g.side = Math.abs(g.x) > Math.abs(g.y) * 1.3;
    if (!g.side) return;
    cx.stop_propagation();
    const lifted = e.touch_phase === "ended" || e.touch_phase === "cancelled";
    if (Math.abs(g.x) > width / 3 || lifted) { this.settle(g, width, step); cx.notify(); return; }
    const list = profiles(), at = list.findIndex(p => p.id === activeProfile().id);
    const edge = g.x > 0 ? at === 0 : at === list.length - 1;
    this.drag = edge ? g.x / 4 : g.x;
    // A wheel mouse never says it ended.
    if (!g.timed) {
      g.timed = true;
      const wait = cx => {
        if (g.done) return;
        if (Date.now() - this.last < QUIET) { cx.timer.after(QUIET, wait); return; }
        this.settle(g, width, step);
        cx.notify();
      };
      cx.timer.after(QUIET, wait);
    }
    cx.notify();
  }

  settle(g, width, step) {
    g.done = true;
    this.drag = 0;
    if (Math.abs(g.x) > width / 8) step(g.x < 0 ? 1 : -1);
  }
}
