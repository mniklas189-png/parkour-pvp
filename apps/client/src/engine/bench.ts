import type { Renderer } from './renderer';

/**
 * GPU/CPU frame profiler. GPU time uses EXT_disjoint_timer_query_webgl2 when available,
 * which measures real GPU work independent of vsync (so 144/240 Hz targets can be judged).
 */
export class FrameProfiler {
  private ext: any;
  private gl: WebGL2RenderingContext;
  private queries: { q: WebGLQuery; cpu: number }[] = [];
  private active: WebGLQuery | null = null;
  gpu: number[] = [];
  cpu: number[] = [];
  private t0 = 0;
  constructor(r: Renderer) {
    this.gl = r.gl.getContext() as WebGL2RenderingContext;
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  get supported() { return !!this.ext; }
  begin() {
    this.t0 = performance.now();
    if (!this.ext || this.active) return;
    const q = this.gl.createQuery()!;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }
  end() {
    const cpu = performance.now() - this.t0;
    this.cpu.push(cpu);
    if (this.ext && this.active) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this.queries.push({ q: this.active, cpu });
      this.active = null;
    }
    const gl = this.gl;
    while (this.queries.length && gl.getQueryParameter(this.queries[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q } = this.queries.shift()!;
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) this.gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
  }
  static stats(a: number[]) {
    if (!a.length) return { avg: 0, p95: 0, p99: 0 };
    const s = [...a].sort((x, y) => x - y);
    return { avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3), p95: +s[Math.floor(s.length * 0.95)].toFixed(3), p99: +s[Math.floor(s.length * 0.99)].toFixed(3) };
  }
}
