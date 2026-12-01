// 对比：高可预测输出（数字序列/代码） vs 创意长文 —— 看 MTP 接受率对解码速度的影响
const http = require('http');
const fs = require('fs');
const path = require('path');
const LOGDIR = 'F:/AI-Tools/qwenox-0.1.5-win64/logs';

function latestLog() {
  const f = fs.readdirSync(LOGDIR).filter((x) => /^engine-api-.*\.log$/.test(x))
    .map((x) => ({ x, t: fs.statSync(path.join(LOGDIR, x)).mtimeMs })).sort((a, b) => b.t - a.t);
  return f.length ? path.join(LOGDIR, f[0].x) : null;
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

async function measure(label, prompt, maxTokens) {
  const log = latestLog();
  const before = log ? fs.statSync(log).size : 0;
  const t0 = Date.now();
  const r = await post({ model: 'qwen3.8-flash-next', messages: [{ role: 'user', content: prompt }], max_tokens: maxTokens, temperature: 0, enable_thinking: false });
  const el = ((Date.now() - t0) / 1000).toFixed(1);
  await sleep(400);
  const text = fs.readFileSync(log, 'utf8').slice(before);
  const dec = text.match(/decode eval = ([\d.]+) ms \/ (\d+) tokens \(([\d.]+) ms\/token, ([\d.]+) tok\/s\)/) || [];
  const acc = text.match(/draft acceptance = ([-\d.]+) \(([^)]*)\)/) || [];
  const pre = text.match(/prefill eval = ([\d.]+) ms \/ (\d+) tokens \(([\d.]+) ms\/token, ([\d.]+) tok\/s\)/) || [];
  console.log(`${label.padEnd(22)} 端到端 ${el}s | decode ${dec[4] || '?'} tok/s (${dec[3] || '?'} ms/tok) | 接受率 ${acc[1] || '?'} | prefill ${pre[4] || '-'} tok/s`);
}

(async () => {
  await measure('高可预测（数数）', '从 1 数到 300，用逗号分隔，不要任何解释。', 900);
  await measure('高可预测（重复文本）', '把这句话原样重复 40 遍，每行一遍：「本地模型跑在统一内存里。」', 900);
  await measure('创意长文（不可预测）', '写一篇约 900 字的散文，描写深秋清晨的山谷雾气，句式多变，避免重复用词。', 900);
  await measure('代码输出（半可预测）', '用 Python 写一个 100 行的命令行待办事项程序，包含增删改查和文件持久化，只输出代码。', 900);
})();