// Propositions pendant la saisie d'un article, parmi ceux déjà ajoutés.

// Sans majuscules ni accents : « oeu » trouve « Œufs », « lit » trouve « Litière ».
export function plain(text: string) {
  return text.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

// `names` est trié du plus au moins fréquent : cet ordre départage les ex æquo.
export function suggest(names: string[], typed: string, max = 5): string[] {
  const term = plain(typed.trim());
  if (!term) return [];
  const rank = (name: string) => {
    const value = plain(name);
    if (value.startsWith(term)) return 0;
    if (value.split(/[\s'’-]+/).some(word => word.startsWith(term))) return 1; // « chat » trouve « Litière pour chat »
    return term.length > 2 && value.includes(term) ? 2 : 3;
  };
  return names
    .map(name => ({ name, rank: rank(name) }))
    .filter(match => match.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, max)
    .map(match => match.name);
}
