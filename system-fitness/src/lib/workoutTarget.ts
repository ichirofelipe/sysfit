/** A timed set may contain multiple intervals, e.g. "30s sprint / 60s walk". */
export function intervals(target: string) {
  return target.split('/').map(part => {
    const match = part.trim().match(/^(\d+)\s*(s|min)\b\s*(.*)$/i);
    if (!match) return {seconds:0, label:''};
    return {seconds:Number(match[1]) * (match[2].toLowerCase()==='min' ? 60 : 1), label:match[3]};
  });
}

export function durationSeconds(target: string) {
  return intervals(target).reduce((sum, part) => sum + part.seconds, 0);
}

export function intervalLabel(target: string, elapsed: number) {
  for (const part of intervals(target)) {
    if (elapsed < part.seconds) return part.label ? part.label + ' · ' + (part.seconds-elapsed)+'s' : '';
    elapsed -= part.seconds;
  }
  return '';
}
