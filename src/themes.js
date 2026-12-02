// Paper Ski: the light of each run. Colours and light directions only (the pieces are the same card in every light):
// the sky paper, the far ridges, the clouds and the paper sun, the key / fill / bounce, the colour of the shadows.
// morning = crisp blue-sky daylight (the look of rounds 1-3); golden = a low orange sun, long violet shadows, a peach
// sky; snowfall = a pale overcast sheet, soft light, and cut-paper flakes coming down (snowfall.js).
export const THEMES = {
  morning: {
    sky: '#5d9bd6', shadow: '#96a0e0',
    skyBands: [['#6fabe0', 330, 38], ['#86bbe7', 200, 34], ['#a3cdee', 95, 26]],   // [paper, height of its cut edge above the lens, how far the cut wanders]
    key: '#fff3e0', keyIntensity: 2.7, keyDir: [-0.78, 0.92, 0.5], fill: '#eef0ff', fillIntensity: 0.5, bounceSky: '#f1f3ff', bounceGround: '#cfd6f0', bounce: 0.52,
    ridges: ['#aeb4e4', '#8ea4dc', '#6f8fc9', '#dfe4f3'], caps: ['#f6f4f0', '#eef0f6'],
    cloud: '#f7f5ee', cloudShade: 'rgba(120,140,210,0.18)', clouds: 6,
    sun: { rim: '#f2b63a', disc: '#f8cf55', x: -640, y: 250, scale: 1 },
    range: { tint: '#ffffff', top: 105 },   // the origami range at the back (art.js): hue (a 'color' re-dye), multiply tint, haze, top edge
    flakes: 0,
  },
  golden: {
    sky: '#ef9a63', shadow: '#8f7ad6',
    skyBands: [['#f5ae6a', 340, 38], ['#fac27a', 215, 34], ['#fed996', 105, 26]],
    key: '#ffd4a3', keyIntensity: 2.85, keyDir: [-0.86, 0.5, 0.3], fill: '#dccdff', fillIntensity: 0.62, bounceSky: '#ffe6cf', bounceGround: '#b9a6e0', bounce: 0.6,
    ridges: ['#d79fb4', '#b384bd', '#8669b0', '#f6dccb'], caps: ['#ffe6cc', '#f9d3c0'],
    cloud: '#ffd3b4', cloudShade: 'rgba(214,90,110,0.24)', clouds: 5,
    sun: { rim: '#ffcf3f', disc: '#fff0a6', x: -760, y: 96, scale: 1.75 },
    range: { hue: '#c2709c', hueAmount: 0.5, tint: '#ffe0cc', haze: '#f6a874', amount: 0.1, top: 105 },
    flakes: 0,
  },
  snowfall: {
    sky: '#9db1d3', shadow: '#9aa6dc',
    skyBands: [['#aabcda', 320, 36], ['#b9c8e1', 190, 32], ['#cbd6e8', 90, 24]],
    key: '#f1f4ff', keyIntensity: 2.05, keyDir: [-0.7, 1.0, 0.45], fill: '#e9edff', fillIntensity: 0.72, bounceSky: '#f4f6ff', bounceGround: '#c9d1ee', bounce: 0.78,
    ridges: ['#c5cbe8', '#abb8de', '#93a5d0', '#e7eaf5'], caps: ['#f8f8f6', '#f1f3f8'],
    cloud: '#eceef5', cloudShade: 'rgba(110,125,180,0.22)', clouds: 9,
    sun: { rim: '#dfe5f3', disc: '#f6f6ee', x: -420, y: 300, scale: 0.8 },
    range: { tint: '#ffffff', haze: '#c4cfe4', amount: 0.42, top: 105 },
    flakes: 420,
  },
};
export const themeFor = (light) => THEMES[light] || THEMES.morning;
