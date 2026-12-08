export const createIpRateLimiter = ({ limit, windowMs, now = () => Date.now() }) => {
  const clients = new Map();
  let nextSweepAt = 0;

  return (req, res, next) => {
    const timestamp = now();
    if (timestamp >= nextSweepAt) {
      for (const [ip, entry] of clients) {
        if (entry.resetAt <= timestamp) clients.delete(ip);
      }
      nextSweepAt = timestamp + Math.min(windowMs, 60_000);
    }

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const current = clients.get(ip);
    if (!current || current.resetAt <= timestamp) {
      clients.set(ip, { count: 1, resetAt: timestamp + windowMs });
      return next();
    }

    if (current.count >= limit) {
      const retryAfter = Math.max(1, Math.ceil((current.resetAt - timestamp) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        message: 'Terlalu banyak percobaan. Silakan coba kembali setelah jeda.',
        retry_after_seconds: retryAfter,
      });
    }

    current.count += 1;
    return next();
  };
};
