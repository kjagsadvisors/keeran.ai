// CHANGE THE GAME HERE. You don't have to touch anything else.
// Save this file, then refresh the game. Or just tell Claude what you want different.
export default {
  title: 'The Fight Before Christmas',

  lives: 3,              // how many times you can get knocked off before you're out
  minutes: 3,            // how long a match lasts
  players: 4,            // the computer plays extra family members until there are this many (2 to 8)
  computerSkill: 2,      // 1 = easy, 2 = normal, 3 = hard

  knockback: 1,          // 1 = normal, 1.5 = everybody flies, 0.7 = longer fights
  speed: 1,              // 1 = normal, 1.2 = faster
  presentsEvery: 9,      // seconds between presents falling from the sky (0 = no presents)
  music: true,

  santaHats: true,       // leave this on. It's Christmas.
  sweaters: ['#c8202f', '#1f7a46', '#2456a8', '#e0a11b', '#7b3fa0', '#e2622b', '#1b8f9c', '#d6447f'],

  // What the announcer says when somebody gets knocked off. {a} did it, {b} got hit.
  knockouts: ['{a} sent {b} to the North Pole', '{b} is on the naughty list', '{a} regifted {b}', '{b} got sleighed by {a}', 'Coal for {b}'],
  fell: ['{b} slipped on the ice', '{b} went home early', '{b} forgot the ground'],
};
