/*
 * The «dice stage»: whatever shows dice falling. It receives the results already decided by
 * the server and only tells when it has finished showing them. The 2D stage is one; the 3D
 * stage implements the same interface.
 */

export interface StageDie {
  faces: number;
  value: number;
  /** `false` for the die that advantage or disadvantage discards. */
  kept: boolean;
}

export interface DiceStageProps {
  dice: readonly StageDie[];
  /** Varies the animation, never the result. */
  seed: number;
  color: string;
  /** Stop now and show the result. */
  skip: boolean;
  /** How hard the player threw (1 is normal). It changes the animation only. */
  strength?: number;
  onSettled: () => void;
}
