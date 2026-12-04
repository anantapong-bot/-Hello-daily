export function scorePlacement(answers) {
  let level = 1;
  for (let l = 1; l <= 5; l++) {
    const right = answers.filter((a) => a.level === l && a.correct === true).length;
    if (right < 2) break;
    level = l;
  }
  return { level };
}
