// Two Berkeley superstitions, shared by the map (model.js draws the seals) and the crowd (life/life.js walks round the
// seals and rubs the ball). World metres: x east, z south.
//   * The three University seals set into the paving round Memorial Glade: step on one and there goes your 4.0.
//   * The "4.0 ball": the granite ball on the Mitchell Monument on the Campanile Esplanade, rubbed for luck before exams.
// The three seal spots are on glade paths of the walk graph (two on the south walk, one on the south-west diagonal).
export const PATH_LIFT = 0.082;                 // the paving (grounds_asphalt) stands 8 cm over the terrain there
// the way each seal reads upright (book and star at the far end, 1868 near): along the path it sits on (walk graph edges 663, 665, 1019),
// as seen by someone walking in this direction (unit x, z)
export const SEAL_HEAD = [[0.992, -0.129], [-0.999, 0.04], [0.924, 0.382]];
export const SEAL_R = 0.9;                      // radius of the bronze disc (m)
export const SEALS = [[-176.4, -90.3], [-132.7, -88.8], [-169.2, -97.4]];
// the ball: Mitchell Monument at (u, v) = (-1.0, -45.5) in the Campanile frame (15.2 deg), ball centre 1.65 m over the floor
const TH = 15.2 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [-1.03 + CS * u + SN * v, -SN * u + CS * v];
const [bx, bz] = toW(-1.0, -45.5);
export const BALL = { x: bx, z: bz, h: 1.65, r: 0.35 };
// three places to stand at the pedestal (0.9 m from the ball centre, on the pedestal's east, west and north faces)
export const BALL_SLOTS = [toW(-1.0 + 0.9, -45.5), toW(-1.0 - 0.9, -45.5), toW(-1.0, -45.5 - 0.9)];
