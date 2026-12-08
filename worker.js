importScripts('vendor/lunar.js', 'vendor/iztro.min.js', 'engine.js');

let jobId = 0;
self.onmessage = (e) => {
  const { id, days, opts } = e.data;
  jobId = id;
  let i = 0;
  const slots = [];
  days.forEach(([y, m, d]) => { for (let k = 0; k < 12; k++) slots.push([y, m, d, k]); });
  const step = () => {
    if (jobId !== id) return; // 已有新的計算請求
    const batch = [];
    const end = Math.min(i + 6, slots.length);
    for (; i < end; i++) {
      const [y, m, d, k] = slots[i];
      try {
        batch.push(Engine.evaluateSlot(y, m, d, k, opts));
      } catch (err) {
        batch.push({ y, m, d, k, error: String(err) });
      }
    }
    self.postMessage({ id, batch, done: i, total: slots.length });
    if (i < slots.length) setTimeout(step, 0);
  };
  step();
};
