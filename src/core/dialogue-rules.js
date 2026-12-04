// Structural rules for ONE dialogue, shared by the engine (src/core/dialogue.js: startDialogue refuses a broken dialogue)
// and tools/check-dialogues.js (which also enforces content policy: banned text, distractor allow-list, id format,
// 5-per-group, Thai title/setting). Pure and browser-safe: no node imports here.
export const words = (s) => String(s).trim().split(/\s+/).filter(Boolean);
export const str = (v) => typeof v === 'string' && v.trim() !== '';
export const norm = (s) => String(s).trim().toLowerCase();
export const wordKey = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

// Returns a list of problem strings for the dialogue's turns (empty = structurally sound). Pure.
export function structureProblems(dlg) {
  const out = [];
  if (!dlg || typeof dlg !== 'object' || !Array.isArray(dlg.turns) || dlg.turns.some((t) => !t || typeof t !== 'object')) {
    return ['turns must be an array of objects'];
  }
  const t = dlg.turns;
  if (t.some((x) => x.who !== 'npc' && x.who !== 'you')) out.push('every turn needs who = npc|you');
  if (t.length < 2 || t.some((x, k) => x.who !== (k % 2 === 0 ? 'npc' : 'you'))) out.push('turns must alternate npc/you starting with npc');
  else if (t[t.length - 1].who !== 'you') out.push('last turn must be you');
  const yous = t.filter((x) => x.who === 'you');
  if (yous.length < 3 || yous.length > 5) out.push(`needs 3-5 you turns (has ${yous.length})`);
  const answers = yous.map((x) => norm(String(x.en)));
  t.forEach((x, k) => {
    const at = `turn ${k + 1}`;
    const n = typeof x.en === 'string' ? words(x.en).length : 0;
    if (n < 3 || n > 10) out.push(`${at}: en must be 3-10 words (has ${n})`);
    if (!str(x.th)) out.push(`${at}: th must be non-empty`);
    if (x.who !== 'you') return;
    const en = norm(String(x.en));
    const w = x.wrong;
    if (!Array.isArray(w) || w.length !== 2 || !w.every(str)) out.push(`${at}: wrong must be 2 non-empty strings`);
    else {
      if (norm(w[0]) === norm(w[1])) out.push(`${at}: wrong must be 2 distinct strings`);
      w.forEach((o) => {
        if (norm(o) === en) out.push(`${at}: wrong option equals the answer`);
        else if (answers.includes(norm(o))) out.push(`${at}: wrong option is another answer in this dialogue`);
      });
    }
    const ds = x.distractors;
    if (!Array.isArray(ds) || ds.length !== 2 || !ds.every(str)) out.push(`${at}: distractors must be 2 non-empty strings`);
    else {
      if (norm(ds[0]) === norm(ds[1])) out.push(`${at}: distractors must be 2 distinct strings`);
      const aw = new Set(words(String(x.en)).map(wordKey));
      ds.forEach((o) => {
        if (norm(o) === en) out.push(`${at}: distractors must not equal the answer`);
        else if (words(o).length !== 1) out.push(`${at}: each distractor must be a single word`);
        else if (aw.has(wordKey(o))) out.push(`${at}: distractor "${o}" equals an answer word`);
      });
    }
  });
  return out;
}

export const structureOk = (dlg) => structureProblems(dlg).length === 0;
