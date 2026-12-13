// What the site says and shows before anything is published from the editor.
// Once the editor publishes, /api/content takes over and this is only a fallback.

const B = f => `assets/art/breadth-i/${f}`, C = f => `assets/art/chakra-blooms/${f}.webp`;
const SETS = {
  editorial:  [B('img_020.webp'), B('img_013.webp'), B('img_035.webp'), B('eyes.webp'), B('img_031.webp'), B('img_036.webp')],
  lifestyle:  [C('crown'), C('heart'), C('sacral'), C('solar-plexus'), C('throat'), C('third-eye')],
  commercial: [B('img_012.webp'), B('no-ego.webp'), B('zombie-face-stickers.webp'), B('face-sticker.jpg'), B('img_025.webp'), B('img_007.webp')],
  street:     [B('img_029.webp'), B('img_016.webp'), B('img_023.webp'), B('img_028.webp'), B('img_030.webp'), B('img_018.webp')],
  portraits:  [B('img_024.webp'), B('img_015.webp'), B('img_014.webp'), B('img_019.webp'), B('img_026.webp'), B('img_017.webp'), C('root')],
};
const photo = (src, i) => ({ id: `p${i}-${src.split('/').pop().split('.')[0]}`, page: src, thumb: src, original: src, w: 0, h: 0, name: '', caption: '' });
// four photos for chapter `ch`, carrying on through the set where the last chapter left off
const four = (set, ch) => [0, 1, 2, 3].map(i => photo(SETS[set][(ch * 4 + i) % SETS[set].length], ch * 4 + i));
const chapters = (set, titles) => titles.map((title, i) => ({ id: `${set}-${i + 1}`, title, photos: four(set, i) }));

export const DEFAULT_CONTENT = {
  version: 1,
  site: {
    home: { headline1: "We're All", headline2: 'We Got.', tagline: "eemahnee's universe" },
    about: {
      title: 'About',
      pull: 'I want to use the power of art to *unify* people.',
      bio: [
        "Born in New York to immigrant parents from Trinidad and Jamaica and raised in South Florida, the multiculturalism I've grown accustomed to makes you look at things with a worldview.",
        "Ask anyone of my family members and they'll tell you Imani has been about art her whole life. In this experience there are many things we are uncertain of, art isn't one of those things for me.",
        "I see art as a tool to communicate, educate, and entertain. Since adolescence I've been drawing and painting. In high school I started studying photography, a big passion of mine, and digital design.",
        'Art permeates into every aspect of my life. Art is all around us. I want to use the power of art to unify people. This world has become so caught up in our differences I feel like my talents can be used to remind everyone around me that we\'re all not that much different from each other. That we need to unify, lift each other up. Especially in our recent climate. Hence the name for my little section of the internet We’re All We Got.',
        'In high school I founded [PRSNLTY](http://www.prsnlty.com/) with my partner Shawn. This is my passion project that reflects my love for the art of fashion design.',
        'We are all apart of this world sharing the same experience, here is where we relate to one another. I like to use my talents to tell stories and open up the eyes of our communities. I believe I was given a gift and gifts are meant to share.',
      ],
      closing1: 'Welcome to my universe.', closing2: "We're All We Got.",
    },
    socials: [
      { label: 'Threads', url: 'https://www.threads.net/@eemahnee' },
      { label: 'VSCO', url: 'http://vsco.co/eemahnee' },
      { label: 'iTunes', url: 'https://itunes.apple.com/profile/eemahnee' },
      { label: 'Instagram', url: 'http://www.instagram.com/eemahnee' },
      { label: 'YouTube', url: 'http://www.youtube.com/@BarCentric' },
    ],
  },
  albums: [
    { id: 'editorial', title: 'Editorial', year: '2024', cloth: '#6b1d22', foil: '#d8b25c',
      chapters: chapters('editorial', ['Cover stories', 'Studio light', 'Off the record']) },
    { id: 'lifestyle', title: 'Lifestyle', year: '2024', cloth: '#c56f27', foil: '#1a1a1a',
      chapters: chapters('lifestyle', ['Slow mornings', 'Golden hour', 'Sunday table']) },
    { id: 'commercial', title: 'Commercial', year: '2025', cloth: '#b59c35', foil: '#1a1a1a',
      chapters: chapters('commercial', ['Campaign', 'Product', 'Behind the set']) },
    { id: 'street', title: 'Street Photography', year: '2025', cloth: '#232c66', foil: '#d8b25c',
      chapters: chapters('street', ['Crosswalks', 'Corner store', 'Night shift']) },
    { id: 'portraits', title: 'Portraits', year: '2025', cloth: '#2d5a3d', foil: '#d8b25c',
      chapters: chapters('portraits', ['Family', 'Friends', 'Strangers']) },
  ],
};
