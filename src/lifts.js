// Lift alignment data. The mountain-wide network is represented here as fixed
// alignments with stations; the trail map draws them and the base/top stations
// carry lift name signs.

export const LIFTS = [
  {
    id: 'village-express',
    name: 'Village Express',
    type: 'gondola',
    stations: [
      { x: 10, z: 700, name: 'Base Station', altitude: 1585 },
      { x: -26, z: 300, name: 'Mid Station', altitude: 1695 },
      { x: -70, z: -170, name: 'Saddle Station', altitude: 1960 },
    ],
    line: [[10, 690], [-10, 420], [-26, 300], [-50, 70], [-70, -168]],
  },
  {
    id: 'summit-quad',
    name: 'Summit Quad',
    type: 'chairlift',
    stations: [
      { x: -96, z: -240, name: 'North Summit Station', altitude: 2090 },
      { x: -70, z: -170, name: 'Saddle Station', altitude: 1960 },
    ],
    line: [[-70, -172], [-82, -206], [-96, -240]],
  },
  {
    id: 'west-face-quad',
    name: 'West Face Quad',
    type: 'chairlift',
    stations: [
      { x: -230, z: 612, name: 'West Base Station', altitude: 1598 },
      { x: -250, z: 110, name: 'West Ridge Station', altitude: 1755 },
    ],
    line: [[-230, 610], [-232, 500], [-244, 390], [-253, 280], [-249, 194], [-250, 108]],
  },
  {
    id: 'summit-chaser',
    name: 'Summit Chaser',
    type: 'chairlift',
    stations: [
      { x: -290, z: -330, name: 'West Summit Station', altitude: 2190 },
      { x: -252, z: -80, name: 'Hangman\'s Junction', altitude: 1855 },
    ],
    line: [[-252, -82], [-266, -152], [-280, -222], [-290, -332]],
  },
  {
    id: 'east-ridge-quad',
    name: 'East Ridge Quad',
    type: 'chairlift',
    stations: [
      { x: 176, z: 616, name: 'East Base Station', altitude: 1590 },
      { x: 225, z: 150, name: 'East Ridge Station', altitude: 1720 },
    ],
    line: [[176, 614], [196, 520], [216, 420], [226, 320], [224, 230], [225, 148]],
  },
  {
    id: 'east-summit-gondola',
    name: 'East Summit Gondola',
    type: 'gondola',
    stations: [
      { x: 225, z: 150, name: 'East Ridge Station', altitude: 1720 },
      { x: 315, z: -355, name: 'East Summit Station', altitude: 2240 },
    ],
    line: [[225, 148], [242, 60], [258, -28], [278, -120], [296, -196], [308, -278], [315, -354]],
  },
  {
    id: 'magic-carpet',
    name: 'Magic Carpet',
    type: 'carpet',
    stations: [
      { x: -168, z: 520, name: 'Carpet Bottom', altitude: 1624 },
      { x: -150, z: 430, name: 'Carpet Top', altitude: 1618 },
    ],
    line: [[-168, 520], [-162, 492], [-156, 460], [-150, 432]],
  },
];

export const LIFT_TYPES = {
  gondola: { label: 'Gondola', color: '#1f5fa8', icon: 'gondola' },
  chairlift: { label: 'Chairlift', color: '#2b3440', icon: 'chair' },
  carpet: { label: 'Carpet', color: '#c9762b', icon: 'carpet' },
};