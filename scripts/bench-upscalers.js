const http = require('http');
function req(m, p, b, to = 900000) {
  return new Promise((res) => {
    const d = b ? Buffer.from(JSON.stringify(b)) : null;
    const q = http.request({ host: '127.0.0.1', port: 8188, path: p, method: m, timeout: to,
      headers: d ? { 'content-type': 'application/json', 'content-length': d.length } : {} }, (s) => {
      let x = ''; s.setEncoding('utf8'); s.on('data', (c) => x += c);
      s.on('end', () => { let j = null; try { j = JSON.parse(x); } catch {} res({ status: s.statusCode, body: j, raw: x.slice(0, 300) }); });
    });
    q.on('error', (e) => res({ status: 0, raw: e.message }));
    if (d) q.write(d);
    q.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MODELS = ['RealESRGAN_x4.pth', '4x-UltraSharp.pth', '4x_foolhardy_Remacri.pth'];
const BASE = 'ash_capability_00031_.png'; // 512×512 底图

async function run(model) {
  const wf = {
    '1': { class_type: 'LoadImage', inputs: { image: BASE } },
    '2': { class_type: 'UpscaleModelLoader', inputs: { model_name: model } },
    '3': { class_type: 'ImageUpscaleWithModel', inputs: { upscale_model: ['2', 0], image: ['1', 0] } },
    '4': { class_type: 'ImageScale', inputs: { image: ['3', 0], upscale_method: 'lanczos', width: 2048, height: 2048, crop: 'disabled' } },
    '5': { class_type: 'SaveImage', inputs: { images: ['4', 0], filename_prefix: 'ups_' + model.replace(/[^A-Za-z0-9]/g, '') } },
  };
  const t0 = Date.now();
  const p = await req('POST', '/prompt', { prompt: wf, client_id: 'up' + Date.now() });
  if (p.status !== 200 || !p.body?.prompt_id) return { model, ok: false, err: p.raw };
  const id = p.body.prompt_id;
  for (let i = 0; i < 300; i++) {
    await sleep(500);
    const hh = await req('GET', '/history/' + id);
    const it = hh.body?.[id];
    if (!it) continue;
    if ((it.status || {}).status_str === 'error') return { model, ok: false, err: JSON.stringify(it.status).slice(0, 160) };
    const o = Object.values(it.outputs || {}).flatMap((n) => n.images || []);
    if (o.length) return { model, ok: true, sec: (Date.now() - t0) / 1000, file: o[0].filename };
  }
  return { model, ok: false, err: 'timeout' };
}

(async () => {
  for (const m of MODELS) {
    const r = await run(m);
    console.log(r.ok ? `✅ ${r.model.padEnd(28)} ${r.sec.toFixed(1)}s  ${r.file}` : `❌ ${r.model} ${r.err}`);
  }
})();