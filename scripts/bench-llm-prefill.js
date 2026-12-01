const http = require('http');
const fs = require('fs');
const path = require('path');
const LOGDIR = 'F:/AI-Tools/qwenox-0.1.5-win64/logs';

function latestLog() {
  const names = fs.readdirSync(LOGDIR).filter((x) => x.startsWith('engine-api-') && x.endsWith('.log'));
  if (!names.length) return null;
  const best = names.map((x) => ({ x, t: fs.statSync(path.join(LOGDIR, x)).mtimeMs })).sort((a, b) => b.t - a.t);
  return path.join(LOGDIR, best[0].x);
}
function post(body, timeout = 900000) {
  return new Promise((r) => {
    const d = Buffer.from(JSON.stringify(body));
    const q = http.request({ host: '127.0.0.1', port: 8731, path: '/v1/chat/completions', method: 'POST', timeout,
      headers: { 'content-type': 'application/json', 'content-length': d.length } }, (s) => {
      let x = ''; s.setEncoding('utf8'); s.on('data', (c) => x += c);
      s.on('end', () => { let j = null; try { j = JSON.parse(x); } catch {} r({ status: s.statusCode, body: j }); });
    });
    q.on('error', (e) => r({ status: 0, body: {} }));
    q.write(d); q.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const filler = '这是一段用于填充上下文的中文测试文本，内容重复但没有害处。';
  for (const n of [250, 1500]) {
    const log = latestLog();
    const before = log ? fs.statSync(log).size : 0;
    const prompt = '编号' + Math.random().toString(36).slice(2, 10) + '。' + filler.repeat(n) + '\n\n只回答 OK。';
    const t0 = Date.now();
    const r = await post({ model: 'qwen3.8-flash-next', messages: [{ role: 'user', content: prompt }], max_tokens: 4, temperature: 0, enable_thinking: false });
    const el = ((Date.now() - t0) / 1000).toFixed(1);
    const pt = r.body?.usage?.prompt_tokens || 0;
    await sleep(500);
    const text = fs.readFileSync(log, 'utf8').slice(before);
    const pe = text.match(/prompt eval = ([\d.]+) ms \/ (\d+) tokens \(([\d.]+) ms\/token, ([\d.]+) tok\/s\)/);
    console.log(`prompt ${pt} tokens | 端到端 ${el}s | prefill ${pe ? pe[4] + ' tok/s (' + pe[1] + 'ms / ' + pe[2] + ' tok)' : '未捕获'}`);
  }
})();