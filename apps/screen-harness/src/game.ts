// What the turn loop needs to know about one outside game (ADR 30, Proposed). Everything specific to a
// game lives in a definition like this, so the loop knows no game.

export interface GameDefinition {
  /** The game's id, as given on the command line (`--game`). */
  readonly id: string;
  /** Matches the owner (the app's name) of the game's window. */
  readonly windowOwner: RegExp;
  /**
   * The keys the contestant may press, as macOS virtual key codes. A code names a physical key and the
   * active layout decides its character: on QWERTY layouts each key types what its name says.
   */
  readonly keys: Readonly<Record<string, number>>;
  /** Keys held down until the next screenshot has been taken, because a tap shows nothing. */
  readonly heldKeys: ReadonlySet<string>;
  /** The quick-save key (pressed by the harness only), and where a save shows up as a new file. */
  readonly quickSave: { readonly key: number; readonly folder: string; readonly filePrefix: string };
  /** The rules of play the contestant reads, fixed for the run. */
  rules(contestantName: string): string;
}
