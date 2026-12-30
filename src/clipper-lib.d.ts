declare module 'clipper-lib' {
  export interface IntPoint { X: number; Y: number }
  export type Path = IntPoint[];
  export type Paths = Path[];
  export class ExPolygon { outer: Path; holes: Paths }
  export class PolyTree {}
  export class Clipper {
    constructor(options?: number);
    static ioStrictlySimple: number;
    StrictlySimple: boolean;
    AddPath(p: Path, type: number, closed: boolean): boolean;
    AddPaths(p: Paths, type: number, closed: boolean): boolean;
    Execute(op: number, out: Paths | PolyTree, subj?: number, clip?: number): boolean;
    static Area(p: Path): number;
    static Orientation(p: Path): boolean;
    static CleanPolygon(p: Path, d: number): Path;
    static SimplifyPolygon(p: Path, fill: number): Paths;
  }
  export class ClipperOffset {
    constructor(miterLimit?: number, arcTolerance?: number);
    AddPath(p: Path, join: number, end: number): void;
    AddPaths(p: Paths, join: number, end: number): void;
    Execute(out: Paths, delta: number): void;
    Clear(): void;
  }
  export const ClipType: { ctIntersection: number; ctUnion: number; ctDifference: number; ctXor: number };
  export const PolyType: { ptSubject: number; ptClip: number };
  export const PolyFillType: { pftEvenOdd: number; pftNonZero: number };
  export const JoinType: { jtSquare: number; jtRound: number; jtMiter: number };
  export const EndType: { etOpenSquare: number; etOpenRound: number; etOpenButt: number; etClosedLine: number; etClosedPolygon: number };
  export const JS: { PolyTreeToExPolygons(t: PolyTree): ExPolygon[] };
  const _default: {
    Clipper: typeof Clipper; ClipperOffset: typeof ClipperOffset; PolyTree: typeof PolyTree;
    ClipType: typeof ClipType; PolyType: typeof PolyType; PolyFillType: typeof PolyFillType;
    JoinType: typeof JoinType; EndType: typeof EndType; JS: typeof JS;
  };
  export default _default;
}
