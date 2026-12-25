// Real things and the colour they really are. A word start looks here first; a word that isn't here
// is never guessed at: the caller names what it looks like instead.
export const WORDS = {
  apricot: '#F7A35C', aubergine: '#4B1F3D', avocado: '#6B8E23', banksia: '#D9A02B', basil: '#3E7B3A', beetroot: '#8E1B45', blueberry: '#3E4C8A', bluestone: '#4C5B66', bottlebrush: '#D21F3C',
  brass: '#B8892B', brick: '#A6432D', bronze: '#8C5A2B', butter: '#F9DE7C', cactus: '#4E8A5B', cherry: '#B3122D', chilli: '#D42A1C', cinnamon: '#A4592A', clay: '#B5623F', clover: '#2F8F4E', coal: '#23272B',
  cobalt: '#1F4FBF', cocoa: '#5A3524', copper: '#C06A3A', coral: '#FF6F59', corn: '#F6C945', cornflower: '#5B86E5', denim: '#35588A', emerald: '#0E8A5F', eucalyptus: '#7FA594', fern: '#4A7C3A', fig: '#5B2A46', flamingo: '#F78FA7',
  forest: '#1E4D32', galah: '#E8798F', ginger: '#C8742B', glacier: '#A9D5E2', grapefruit: '#F4695A', grass: '#4D9A3A', gravel: '#8A8780', gumleaf: '#6E8F7A', hibiscus: '#D8275B', honey: '#E2A12C', ice: '#CFE8EF', indigo: '#4B3FA8', ink: '#1C2541', iron: '#5A5550',
  ironbark: '#4A3630', jacaranda: '#8D7CC9', jade: '#1F9E77', kelp: '#4F5B2A', kiwi: '#8DB33A', lavender: '#A79BD6', leather: '#8A4F2A', lemon: '#FBE14B', lime: '#B7D92B', magnolia: '#F1C9D2', mahogany: '#5E2418', mandarin: '#F5871F', mango: '#FBA92C',
  mint: '#9ADBB8', moss: '#6B7B3A', mulberry: '#7C2450', mustard: '#D6A21E', navy: '#1B2C5A', nectarine: '#F2704A', ocean: '#0F5E7D', ochre: '#C7842B', olive: '#75762F', oyster: '#C9CBC4', papaya: '#FF8552', paperbark: '#D9BFA6', peach: '#FFB48A', pear: '#C6CF5A', peony: '#E66A95',
  pine: '#1F5A44', pistachio: '#B4CE85', plum: '#6A2A55', pomegranate: '#B21F3A', pool: '#3FB8CF', poppy: '#E63B24', pumpkin: '#E8771F', rain: '#6F8797', raspberry: '#C81E50', rhubarb: '#C94560', rose: '#D9577A', ruby: '#A3123A', saffron: '#F0A500', sage: '#9DAE8C',
  salmon: '#F58A76', sand: '#D8B98A', sea: '#1D7C93', shell: '#F0CDBE', sky: '#7EC3EA', slate: '#4E5D6C', spinach: '#2F5D34', steel: '#7F8C96', storm: '#46525E', straw: '#E4C767', strawberry: '#E0283F', sun: '#FFC629', sunset: '#F2643D', surf: '#2AA7B5', tan: '#B98552', tangerine: '#F98B1D',
  tea: '#9A5B25', teal: '#0E7C7B', terracotta: '#C65D3B', thistle: '#A06CA6', tobacco: '#7A4A24', tomato: '#E0402A', turmeric: '#E3A018', violet: '#7B3FB5', verdigris: '#43B3A0', walnut: '#5C4030', wasabi: '#A5C05B', waratah: '#C8102E', watermelon: '#F2546B', wattle: '#F5C61A', wheat: '#DDB967', wine: '#6E1431', wisteria: '#9C8AD0', wool: '#D9D2C5',
};
export function lookup(text) {
  const found = [];
  for (const raw of String(text).toLowerCase().match(/[a-z]+/g) || []) {
    const name = [raw, raw.replace(/ies$/, 'y'), raw.replace(/es$/, ''), raw.replace(/s$/, '')].find(form => Object.hasOwn(WORDS, form));
    if (name && !found.some(item => item.name === name)) found.push({ name, hex: WORDS[name] });
  }
  return found;
}
