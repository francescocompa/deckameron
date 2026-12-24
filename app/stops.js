// The soft stop's messages (D-045): # is the number of minutes, in those that say it, and a leading ~ marks those that name
// the phone, which a Mac leaves out. No facts here, so nothing needs a source.
export const STOPS = [
  'You have been reading for # minutes. This is a good place to stop.',
  '~A good moment to put the phone down. It has been # minutes.',
  'The next story can wait. You have had # minutes of them.',
  'Look out of a window for a while. The cards have had # minutes.',
  'Your tea is probably cold. It has been # minutes.',
  'Go and tell someone the best one.',
  'The cards will still be here tomorrow.',
  'Stand up, stretch, then decide. That was # minutes.',
  'Did you sit down to do something else? That was # minutes ago.',
  'Pick one story to remember and leave the rest.',
  "# minutes of other people's adventures. Time for one of your own.",
  'After # minutes, your eyes would like something further away.',
  'Time for a glass of water. You have been here # minutes.',
  'There is no prize for finishing the pile.',
  '~The phone could use a rest too, after # minutes.',
  'What were you going to do before these # minutes?',
  'You now have enough for one good dinner story.',
  'If it is late, go to bed. The cards will not mind.',
  'Is anyone waiting for you to look up? It has been # minutes.',
  'A short walk goes well with a strange story.',
  'Stop here and tomorrow starts with a new card.',
  '~Put the phone face down and see how long it stays there.',
  'The dishes have not washed themselves in the last # minutes.',
  '# minutes with your eyes open. Now close them for one.',
  '# minutes. That is plenty for today.',
  'Somewhere in the house a plant may need water.',
  'Call someone you have not called in a while.',
  'There may be a paper book nearby.',
  'Shoulders down, feet on the floor, up you get. That was # minutes.',
  'Try to retell the last story without looking.',
  'Wow, already # minutes. Enough for today?',
  'Let the last story settle before the next one.',
  'After # minutes in here, try outside. There are odd stories there too.',
  '# minutes. Time to touch grass?',
  'Leave while you still want one more. # minutes is a good length.',
  '~Leave the phone in another room for a while. It has had # minutes.',
  'Do one small job, then come back.',
  'How about some music instead? You have read for # minutes.',
  '# minutes, and nothing here is urgent.',
  'The next card will be better after a break.',
];

/**
 * A message not used yet, with its place in the list. `used` holds the places drawn so far and is
 * changed here: once every message that fits has been used, it starts again. `wide` is the Mac.
 */
export function draw(used, wide, minutes, random = Math.random) {
  const fits = STOPS.map((s, i) => i).filter((i) => !wide || STOPS[i][0] !== '~');
  let left = fits.filter((i) => !used.includes(i));
  if (!left.length) {
    const last = used.at(-1);
    used.length = 0;
    left = fits.filter((i) => i !== last);
  }
  const i = left[Math.floor(random() * left.length)];
  used.push(i);
  return STOPS[i].replace(/^~/, '').replace('#', minutes);
}
