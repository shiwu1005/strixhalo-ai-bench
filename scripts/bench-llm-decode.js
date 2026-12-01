// 用引擎日志里的权威指标测：prefill eval / decode eval / tg
const http = require('http');
const fs = require('fs');
const path = require('path');

const LOGDIR = 'F:/AI-Tools/qwenox-0.1.5-win64/logs';

function latestLog() {
  const files = fs.readdirSync(LOGDIR).filter((f) => /^engine-api-.*\.log$/.test(f))
    .map((f) => ({ f, t: fs.statSync(path.join(LOGDIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files.length ? path.join(LOGDIR, files[0].f) : null;
}
function post(body, timeout = 900000) {
  return new Promise((r) => {
    const d = Buffer.from(JSON.stringify(body));
    const q = http.request({ host: '127.0.0.1', port: 8731, path: '/v1/chat/completions', method: 'POST', timeout,
      headers: { 'content-type': 'application/json', 'content-length': d.length } }, (s) => {
      let x = ''; s.setEncoding('utf8'); s.on('data', (c) => x += c);
      s.on('end', () => { let j = null; try { j = JSON.parse(x); } catch {} r({ status: s.statusCode, body: j }); });
    });
    q.on('error', (e) => r({ status: 0, body: { error: e.message } }));
    q.write(d); q.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const M = 'qwen3.8-flash-next';
  const log = latestLog();
  const before = log ? fs.statSync(log).size : 0;
  const t0 = Date.now();
  const r = await post({
    model: M,
    messages: [{ role: 'user', content: '编号 ' + Math.random().toString(36).slice(2, 10) + '：写一篇约 900 字的中文说明文，主题是本地大模型如何利用显存与磁盘协同运行，纯连续段落，不要列表、不要小标题。' }],
    max_tokens: 1200, temperature: 0, enable_thinking: false,
  });
  const el = ((Date.now() - t0) / 1000).toFixed(2);
  const u = r.body?.usage || {};
  console.log(`请求完成 | 端到端 ${el}s | prompt ${u.prompt_tokens} | 输出 ${u.completion_tokens}`);
  console.log(`端到端吞吐（含 prefill/首字）: ${(u.completion_tokens / el).toFixed(1)} tok/s`);

  await sleep(500);
  const text = fs.readFileSync(log, 'utf8').slice(before);
  const lines = text.split('\n').filter((l) => /prefill eval|decode eval|tg =/.test(l));
  console.log('\n=== 引擎日志（权威指标）===');
  for (const l of lines.slice(-6)) console.log('  ' + l.trim());
  const pre = lines.find((l) => /prefill eval/.test(l));
  const dec = lines.find((l) => /decode eval/.test(l));
  if (pre) {
    const m = pre.match(/([\d.]+) ms\/token, ([\d.]+) tok\/s/);
    if (m) console.log(`\n→ prefill: ${m[2]} tok/s (${m[1]} ms/token)`);
  }
  if (dec) {
    const m = dec.match(/([\d.]+) ms\/token, ([\d.]+) tok\/s/);
    if (m) console.log(`→ decode : ${m[2]} tok/s (${m[1]} ms/token)`);
  }
})();