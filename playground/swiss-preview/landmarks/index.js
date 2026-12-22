// Landmarks in the game (written by tools/landmark/publish.py). hide: official swisstopo buildings that a landmark replaces, [tile, number]; at: their centres (LV95)
export const LANDMARKS = [];
export const HIDE = new Set(LANDMARKS.flatMap((l) => l.hide.map(([u, b]) => u + '|' + b)));
