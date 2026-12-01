// 全模型速度扫描（qwen3.8 262k 运行中）
const http = require('http');
const wc = require('D:/Ash/App/core/capabilities/workflow-composer');
const fs = require('fs');

function req(m, p, b, to = 1200000) {
  return new Promise((res) => {
    const d = b ? Buffer.from(JSON.stringify(b)) : null;
    const q = http.request({ host: '127.0.0.1', port: 8188, path: p, method: m, timeout: to,
      headers: d ? { 'content-type': 'application/json', 'content-length': d.length } : {} }, (s) => {
      let x = ''; s.setEncoding('utf8'); s.on('data', (c) => x += c);
      s.on('end', () => { let j = null; try { j = JSON.parse(x); } catch {} res({ status: s.statusCode, body: j, raw: x.slice(0, 200) }); });
    });
    q.on('error', (e) => res({ status: 0, raw: e.message }));
    if (d) q.write(d);
    q.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const P = 'a red fox in a snowy forest, detailed fur, soft light';

function sdxl({ w = 1024, h = 1024, steps = 4, seed = 1, ckpt = 'DreamShaperXL_Lightning.safetensors' }) {
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: ckpt } },
    '2': { class_type: 'CLIPTextEncode', inputs: { text: P, clip: ['1', 1] } },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: 'blurry', clip: ['1', 1] } },
    '4': { class_type: 'EmptyLatentImage', inputs: { width: w, height: h, batch_size: 1 } },
    '5': { class_type: 'KSampler', inputs: { seed, steps, cfg: 1.0, sampler_name: 'dpmpp_sde', scheduler: 'karras', denoise: 1.0, model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0] } },
    '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
    '7': { class_type: 'SaveImage', inputs: { images: ['6', 0], filename_prefix: 'speed' } },
  };
}
function krea(w, h, steps) {
  const wf = wc.buildKrea2({ prompt: P, negative: 'blurry', width: w, height: h, seed: Math.floor(Math.random() * 1e9), steps }).workflow;
  for (const k of Object.keys(wf)) if (wf[k].class_type === 'SaveImage') wf[k].inputs.filename_prefix = 'speed';
  return wf;
}
function qi21(w, h, steps) {
  return {
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'Qwen-Image-2.1-Omni-UC-fp8.safetensors', weight_dtype: 'default' } },
    '2': { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen3vl_8b_int8_convrot.safetensors', type: 'qwen_image' } },
    '3': { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_2.1_vae_bf16.safetensors' } },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: P, clip: ['2', 0] } },
    '5': { class_type: 'CLIPTextEncode', inputs: { text: 'blurry', clip: ['2', 0] } },
    '6': { class_type: 'EmptyLatentImage', inputs: { width: w, height: h, batch_size: 1 } },
    '7': { class_type: 'KSampler', inputs: { seed: Math.floor(Math.random() * 1e9), steps, cfg: 2.5, sampler_name: 'euler', scheduler: 'simple', denoise: 1.0, model: ['1', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0] } },
    '8': { class_type: 'VAEDecode', inputs: { samples: ['7', 0], vae: ['3', 0] } },
    '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: 'speed' } },
  };
}

async function run(label, wf) {
  const t0 = Date.now();
  const p = await req('POST', '/prompt', { prompt: wf, client_id: 'sp' + Date.now() });
  if (p.status !== 200 || !p.body?.prompt_id) return console.log(label.padEnd(34), '❌ 提交失败', (p.raw || '').slice(0, 120));
  const id = p.body.prompt_id;
  for (let i = 0; i < 1500; i++) {
    await sleep(1000);
    const hh = await req('GET', '/history/' + id);
    const it = hh.body?.[id];
    if (!it) continue;
    if ((it.status || {}).status_str === 'error') {
      let m2 = '';
      try { m2 = JSON.stringify(it.status).slice(0, 120); } catch { /* ignore */ }
      return console.log(label.padEnd(34), '❌', ((Date.now() - t0) / 1000).toFixed(1) + 's', m2);
    }
    const o = Object.values(it.outputs || {}).flatMap((n) => n.images || []);
    if (o.length) return console.log(label.padEnd(34), '✅', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  }
  console.log(label.padEnd(34), '超时');
}

(async () => {
  const sweep = [
    ['SDXL 1024² (4步)', () => sdxl({ w: 1024, h: 1024, steps: 4 })],
    ['SDXL 1536² (6步)', () => sdxl({ w: 1536, h: 1536, steps: 6 })],
    ['SDXL 2048² 原生 (4步)', () => sdxl({ w: 2048, h: 2048, steps: 4 })],
    ['krea2 1024² (8步)', () => krea(1024, 1024, 8)],
    ['krea2 1536² (8步)', () => krea(1536, 1536, 8)],
    ['Qwen-Image-2.1 1024² (20步)', () => qi21(1024, 1024, 20)],
    ['Qwen-Image-2.1 1024² (8步)', () => qi21(1024, 1024, 8)],
  ];
  for (const [label, mk] of sweep) await run(label, mk());
})();