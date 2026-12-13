// The books on the shelf. Each book is one photo album.
//
// To add real photos: put the files in assets/albums/<book>/ and list them in that
// chapter's `photos`. Each photo is either a path or { src, caption }.
// Every chapter becomes a chapter opener followed by one page per photo, and the
// contents page is built from the chapter titles automatically.

const PLACEHOLDER = {
  editorial:  'assets/art/breadth-i/img_020.webp',
  lifestyle:  'assets/art/breadth-i/img_015.webp',
  commercial: 'assets/art/breadth-i/img_012.webp',
  street:     'assets/art/breadth-i/img_029.webp',
  portraits:  'assets/art/breadth-i/img_024.webp',
};
const four = src => [src, src, src, src];

export const ALBUMS = [
  {
    id: 'editorial', title: 'Editorial', year: '2024',
    cloth: '#6b1d22', foil: '#d8b25c',
    chapters: [
      { title: 'Cover stories',  photos: four(PLACEHOLDER.editorial) },
      { title: 'Studio light',   photos: four(PLACEHOLDER.editorial) },
      { title: 'Off the record', photos: four(PLACEHOLDER.editorial) },
    ],
  },
  {
    id: 'lifestyle', title: 'Lifestyle', year: '2024',
    cloth: '#c56f27', foil: '#1a1a1a',
    chapters: [
      { title: 'Slow mornings', photos: four(PLACEHOLDER.lifestyle) },
      { title: 'Golden hour',   photos: four(PLACEHOLDER.lifestyle) },
      { title: 'Sunday table',  photos: four(PLACEHOLDER.lifestyle) },
    ],
  },
  {
    id: 'commercial', title: 'Commercial', year: '2025',
    cloth: '#b59c35', foil: '#1a1a1a',
    chapters: [
      { title: 'Campaign',       photos: four(PLACEHOLDER.commercial) },
      { title: 'Product',        photos: four(PLACEHOLDER.commercial) },
      { title: 'Behind the set', photos: four(PLACEHOLDER.commercial) },
    ],
  },
  {
    id: 'street', title: 'Street Photography', spine: 'Street Photography', year: '2025',
    cloth: '#232c66', foil: '#d8b25c',
    chapters: [
      { title: 'Crosswalks',   photos: four(PLACEHOLDER.street) },
      { title: 'Corner store', photos: four(PLACEHOLDER.street) },
      { title: 'Night shift',  photos: four(PLACEHOLDER.street) },
    ],
  },
  {
    id: 'portraits', title: 'Portraits', year: '2025',
    cloth: '#2d5a3d', foil: '#d8b25c',
    chapters: [
      { title: 'Family',    photos: four(PLACEHOLDER.portraits) },
      { title: 'Friends',   photos: four(PLACEHOLDER.portraits) },
      { title: 'Strangers', photos: four(PLACEHOLDER.portraits) },
    ],
  },
];
