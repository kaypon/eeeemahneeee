// The books on the shelf. Each book is one photo album.
//
// To add real photos: put the files in assets/albums/<book>/ and list them in that
// chapter's `photos`. Each photo is either a path or { src, caption }.
// Every chapter becomes a chapter opener followed by one page per photo, and the
// contents page is built from the chapter titles automatically.

// Placeholder art until her real photos are in: each album cycles through its own set.
const B = f => `assets/art/breadth-i/${f}`, C = f => `assets/art/chakra-blooms/${f}.webp`;
const SETS = {
  editorial:  [B('img_020.webp'), B('img_013.webp'), B('img_035.webp'), B('eyes.webp'), B('img_031.webp'), B('img_036.webp')],
  lifestyle:  [C('crown'), C('heart'), C('sacral'), C('solar-plexus'), C('throat'), C('third-eye')],
  commercial: [B('img_012.webp'), B('no-ego.webp'), B('zombie-face-stickers.webp'), B('face-sticker.jpg'), B('img_025.webp'), B('img_007.webp')],
  street:     [B('img_029.webp'), B('img_016.webp'), B('img_023.webp'), B('img_028.webp'), B('img_030.webp'), B('img_018.webp')],
  portraits:  [B('img_024.webp'), B('img_015.webp'), B('img_014.webp'), B('img_019.webp'), B('img_026.webp'), B('img_017.webp'), C('root')],
};
// four photos for chapter `ch`, carrying on through the set where the last chapter left off
const four = (set, ch) => [0, 1, 2, 3].map(i => SETS[set][(ch * 4 + i) % SETS[set].length]);

export const ALBUMS = [
  {
    id: 'editorial', title: 'Editorial', year: '2024',
    cloth: '#6b1d22', foil: '#d8b25c',
    chapters: [
      { title: 'Cover stories',  photos: four('editorial', 0) },
      { title: 'Studio light',   photos: four('editorial', 1) },
      { title: 'Off the record', photos: four('editorial', 2) },
    ],
  },
  {
    id: 'lifestyle', title: 'Lifestyle', year: '2024',
    cloth: '#c56f27', foil: '#1a1a1a',
    chapters: [
      { title: 'Slow mornings', photos: four('lifestyle', 0) },
      { title: 'Golden hour',   photos: four('lifestyle', 1) },
      { title: 'Sunday table',  photos: four('lifestyle', 2) },
    ],
  },
  {
    id: 'commercial', title: 'Commercial', year: '2025',
    cloth: '#b59c35', foil: '#1a1a1a',
    chapters: [
      { title: 'Campaign',       photos: four('commercial', 0) },
      { title: 'Product',        photos: four('commercial', 1) },
      { title: 'Behind the set', photos: four('commercial', 2) },
    ],
  },
  {
    id: 'street', title: 'Street Photography', spine: 'Street Photography', year: '2025',
    cloth: '#232c66', foil: '#d8b25c',
    chapters: [
      { title: 'Crosswalks',   photos: four('street', 0) },
      { title: 'Corner store', photos: four('street', 1) },
      { title: 'Night shift',  photos: four('street', 2) },
    ],
  },
  {
    id: 'portraits', title: 'Portraits', year: '2025',
    cloth: '#2d5a3d', foil: '#d8b25c',
    chapters: [
      { title: 'Family',    photos: four('portraits', 0) },
      { title: 'Friends',   photos: four('portraits', 1) },
      { title: 'Strangers', photos: four('portraits', 2) },
    ],
  },
];
