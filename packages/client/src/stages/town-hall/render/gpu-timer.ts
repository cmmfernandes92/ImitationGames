/**
 * GPU time of the frame via EXT_disjoint_timer_query_webgl2. One query in
 * flight at a time, read back asynchronously, so it never stalls the GPU.
 */
export class GpuTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private pending = false;
  /** Smoothed milliseconds, or null if the extension isn't available. */
  ms: number | null = null;

  private readonly gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  get supported(): boolean {
    return this.ext !== null;
  }

  begin(): void {
    if (!this.ext || this.pending) return;
    this.query = this.gl.createQuery();
    if (!this.query) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.query);
    this.pending = true;
  }

  end(): void {
    if (!this.ext || !this.query || !this.pending) return;
    if (this.gl.getQuery(this.ext.TIME_ELAPSED_EXT, this.gl.CURRENT_QUERY) === this.query) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    }
  }

  /** Forget what was measured so far (the query in flight, if any, still lands). */
  reset(): void {
    this.ms = null;
  }

  /** Call once per frame; picks up a finished query if there is one. */
  poll(): void {
    if (!this.ext || !this.query || !this.pending) return;
    const gl = this.gl;
    if (gl.getQuery(this.ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) === this.query) return;
    if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    if (!disjoint) {
      const ms = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
      this.ms = this.ms === null ? ms : this.ms * 0.85 + ms * 0.15;
    }
    gl.deleteQuery(this.query);
    this.query = null;
    this.pending = false;
  }
}
