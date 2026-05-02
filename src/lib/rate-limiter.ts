// 분당 N회 제한 간이 레이트리미터

export class RateLimiter {
  private timestamps: number[] = [];
  constructor(private readonly maxPerMinute: number) {}

  async acquire(): Promise<void> {
    const now = Date.now();
    // 최근 60초 이내 호출만 유지
    this.timestamps = this.timestamps.filter((t) => now - t < 60_000);
    if (this.timestamps.length >= this.maxPerMinute) {
      const oldest = this.timestamps[0];
      const waitMs = 60_000 - (now - oldest) + 50;
      await new Promise((r) => setTimeout(r, waitMs));
      return this.acquire();
    }
    this.timestamps.push(Date.now());
  }
}

// Gemini 무료 티어 안전마진: 분당 14회
export const geminiLimiter = new RateLimiter(14);

// Claude Haiku: 분당 30회 (안전 마진 크게 — 429 방지)
export const claudeLimiter = new RateLimiter(30);
