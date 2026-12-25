// Story content: the seven great lanterns, star shard hiding places,
// villagers with something to say, and the quest chain that pulls the
// player across the whole island.
import { landmark } from './world.js';

export const LANTERNS = [
  { id: 'village', name: 'Village Lantern', x: 7, z: 88 },
  { id: 'windmill', name: 'Windmill Lantern', x: -121, z: 55 },
  { id: 'forest', name: 'Mothwood Lantern', x: -131, z: -35 },
  { id: 'castle', name: 'Emberkeep Lantern', x: 18, z: -128 },
  { id: 'volcano', name: 'Cinderpeak Lantern', x: -116, z: -136 },
  { id: 'snowpeak', name: 'Frostveil Lantern', x: 130, z: -119 },
  { id: 'lighthouse', name: 'Dawnspire Lantern', x: 160, z: 121 },
];

export const SHARDS = [
  [4, 132], [-44, 104], [-96, 96], [-124, 74], [-140, 8], [-128, -52],
  [-76, -66], [-30, -96], [10, -120], [44, -140], [96, -128], [132, -104],
  [112, -52], [92, 12], [70, 44], [118, 52], [148, 88], [172, 140],
  [36, 88], [14, 40], [-18, 152], [-150, -110], [-104, -140], [58, -88],
].map(([x, z], i) => ({ id: i, x, z, taken: false }));

export const NPCS = [
  {
    id: 'maren', name: 'Elder Maren', x: 3, z: 92, home: 'village',
    tunic: '#7a4a72', hat: 'hood', hair: '#d8d8dc',
    lines: [
      'Ah, a lantern-bearer at last. Seven great lanterns kept Emberfall safe — until the ember sprites nested in their flames and snuffed them out.',
      'Take my staff. Its light is small, but every lantern you relight will make it stronger. Start with our own, here in the village.',
      'Follow the roads, mind the sprites, and gather star shards where you find them. The island rewards those who look around.',
    ],
  },
  {
    id: 'pip', name: 'Pip the Fisher', x: -8, z: 162, home: 'harbor',
    tunic: '#3d7ea6', hat: 'cap',
    lines: [
      'Sprites scared all the fish off, they did. Relight Dawnspire and maybe the gulls come back too.',
      'My boat is yours if you need her — press E (or tap 交互) at the pier to sail, E again to step ashore. She handles like a dream in a following wind.',
    ],
  },
  {
    id: 'bram', name: 'Bram the Miller', x: -122, z: 68, home: 'windmill',
    tunic: '#a86a2e', hat: 'straw',
    lines: [
      'Windmill sails turn, wheat grows, but without the lantern the sprites steal the grain by night.',
      'Climb the hill and light her up. From the top you can see half the island — plan your route from up there.',
    ],
  },
  {
    id: 'wren', name: 'Wren of Mothwood', x: -132, z: -22, home: 'forest',
    tunic: '#2c6e3a', hat: 'hood',
    lines: [
      'The moths follow lantern light. Since ours died they circle my head instead. It is… a look.',
      'Sprites nest thickest near the old camp, north-east of here. Swing your lantern with F (or tap 攻击) — they hate a bright flame.',
    ],
  },
  {
    id: 'sella', name: 'Sella the Farmer', x: -86, z: 102, home: 'farm',
    tunic: '#c2503c', hat: 'straw',
    lines: [
      'Pumpkins, wheat, and sprites in the rows again. A lit lantern over the farm would save my harvest.',
      'Star shards fell all over the island the night the lanterns died. Twenty-four of them, I counted the streaks.',
    ],
  },
  {
    id: 'odo', name: 'Keeper Odo', x: 158, z: 134, home: 'lighthouse',
    tunic: '#2e7d7b', hat: 'cap', hair: '#e8e4da',
    lines: [
      'Forty years I kept Dawnspire lit. One dark night and the sprites moved into the lamp room like they owned it.',
      'Light the lantern at the cape and I will ring the harbor bell myself. Ships will find us again.',
    ],
  },
];

// Quest chain: each step names a target the compass and map can point to.
export const QUESTS = [
  {
    id: 'meet', title: 'The Dimming',
    text: 'Follow the gold arrow and trail north to Elder Maren in Lantern Village. Talk to her (E / 交互).',
    target: () => ({ x: 3, z: 92, label: 'Elder Maren' }),
  },
  {
    id: 'first', title: 'First Light',
    text: 'Follow the gold trail to the Village Lantern and relight it (E / 交互 beside it).',
    target: () => LANTERNS[0],
  },
  {
    id: 'windmill', title: 'Bread and Sails',
    text: 'Follow the west road to Sunpatch Farm and the Wheatwhistle Windmill. Relight its lantern.',
    target: () => LANTERNS[1],
  },
  {
    id: 'forest', title: 'Moths Without a Moon',
    text: 'Head north into Mothwood Forest and relight its lantern. Beware the sprite camp.',
    target: () => LANTERNS[2],
  },
  {
    id: 'castle', title: 'The Ruined Crown',
    text: 'Cross the island to the Ruins of Emberkeep and relight the keep lantern.',
    target: () => LANTERNS[3],
  },
  {
    id: 'volcano', title: 'Heart of Cinder',
    text: 'Climb Cinderpeak, the volcano in the north-west, and relight its lantern.',
    target: () => LANTERNS[4],
  },
  {
    id: 'snowpeak', title: 'Frostveil',
    text: 'Journey east past Mirror Lake and climb Frostveil Peak to its lantern.',
    target: () => LANTERNS[5],
  },
  {
    id: 'lighthouse', title: 'Dawnspire',
    text: 'Sail or walk the east coast to Dawnspire Lighthouse and relight the last lantern.',
    target: () => LANTERNS[6],
  },
  {
    id: 'done', title: 'Emberfall Shines Again',
    text: 'All seven lanterns burn. The island is yours to explore — find every star shard!',
    target: () => landmark('village'),
  },
];
