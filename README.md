---
license: mit
language:
  - zh
  - en
tags:
  - strix-halo
  - ryzen-ai-max
  - amd
  - rocm
  - gfx1151
  - comfyui
  - benchmark
  - local-llm
  - sdxl
  - musetalk
pretty_name: Strix Halo (Ryzen AI Max+ 395) Local AI Benchmarks
task_categories:
  - text-to-image
  - text-generation
---

# Strix Halo 本地 AI 实测（Ryzen AI Max+ 395 / Radeon 8060S / 96GB 统一内存）

在 **Windows 11 + ROCm(torch 2.12.0+rocm7.14.0) + ComfyUI 0.44 + qwenox 0.1.5** 上，
对本机可运行的语言模型、生图模型、超分模型、TTS、数字人做的实测记录。

> 所有数字都是本机跑出来的，脚本在 `scripts/`，原始 JSON 在 `data/`。
> 不是引用别人的结果；凡是没测的都会标「未测」。

---

## 硬件与系统

| 项 | 值 |
|---|---|
| 主机 | Ryzen AI Max+ 395（16C/32T，Radeon 8060S 40CU，gfx1151） |
| 内存 | 128 GB LPDDR5X-8000（8×16GB，Micron），实测 256 GB/s 级 |
| 显存分配 | BIOS UMA = **96 GiB**（Windows 只剩 31.6 GB 内存） |
| 页面文件 | **131072 MB 固定**（提交上限 159.6 GB，否则大模型 + 生图会 OOM） |
| 系统 | Windows 11，电源计划「卓越性能」（实测无用，见下文） |
| GPU 栈 | torch 2.12.0+rocm7.14.0（ComfyUI 自带 venv，Python 3.13） |
| 生图 | ComfyUI 0.44.0 |
| LLM 引擎 | qwenox 0.1.5（hgn v2 权重，Halogen 系） |

---

## 一、语言模型：qwen3.8-flash-next（qwenox，262k 上下文）

权重：hgn v2（主体 62.1 GiB + PLE n-gram 47.7 GiB 走磁盘），CVEC 去拒答已开启。
引擎常驻 `device 78.83 GiB`，HIP 剩余 27.96 GiB。

### 解码速度（取决于 MTP 投机接受率，实测）

| 任务类型 | 接受率 | decode |
|---|---|---|
| 数数 1→300 | 99.7% | **78.4 tok/s** |
| 重复文本 40 遍 | 98.3% | **78.6 tok/s** |
| 代码输出（100 行 Python） | 94.6% | **68.0 tok/s** |
| 中文创意长文 | 55.2% | **35.1 tok/s** |

> 结论：官方宣称 58.5 tok/s 是「可预测输出」场景的数字；创意写作场景只有 35 tok/s，
> 相差 2.2 倍，全部由投机解码接受率解释。

### Prefill

| prompt 长度 | prefill |
|---|---|
| ~4k token | 1322 tok/s |
| ~24k token | 1368 tok/s |
| ~14k token（64k 上下文时） | 1413 tok/s |

### 上下文大小的影响（64k vs 262k）

| 项目 | 64k | 262k |
|---|---|---|
| arena 显存 | 69.45 GiB | 78.83 GiB |
| decode（同任务） | 35.8 tok/s | 35.1 tok/s |
| prefill 4k / 24k | 1413 / 1413 tok/s | 1322 / 1368 tok/s |
| HIP 剩余 | 37.69 GiB | 27.96 GiB |

### 其它测过但无效的优化

- **电源计划**：平衡 vs 卓越性能，decode 6.0 vs 6.2（噪声内）；prefill 有时平衡更快（1106 vs 937）。
  APU 有 58-75W 功耗墙，改 Windows 电源计划不改变它。
- **MTP gamma**：2 / 8 / 自适应 分别 38.7 / 40.5 / 37.5 tok/s，±8% 噪声。

启动加载 62 GiB 权重约 25-35 秒（热缓存）。

---

## 二、生图（ComfyUI 0.44，ROCm）

### 模型速度（引擎运行时共存，1024×1024）

| 模型 | 步数 | 1024² | 1536² | 2048² |
|---|---|---|---|---|
| **SDXL-Lightning**（DreamShaperXL） | 4-6 | **12.2-19.2 s** | 43.6-60.8 s | 70.5-75.2 s（会多画主体） |
| **krea2**（int8-convrot turbo） | 8 | 49.6-55.8 s | 113.0 s | 333 s（需停 LLM 引擎） |
| **Qwen-Image-2.1**（Omni-UC fp8） | 8 | 55.7 s | 未测 | 未测 |
| Qwen-Image-2.1 | 20 | 141.2 s | 未测 | 未测 |

关键经验：

- **SDXL 原生 2048² 会「外推」**：提示词一只狐貍，出图三只。2048×1152 宽幅正常（24.8s）。
- **krea2 生成时若 LLM 引擎占着显存**，会走动态显存加载，1024 从 60s 变 53s（反而更快）；2048 会失败。
- 小图 + 超分比直出大图快一个数量级：SDXL 512 → UltraSharp 4x → 2048²，**16-19 s**。

### 超分模型对比（512 → 2048，同一底图）

| 模型 | 耗时 | 锐度（拉普拉斯方差） | 高频能量 | 观感 |
|---|---|---|---|---|
| **4x-UltraSharp** | **12.4 s** | **185.3** | 2.794 | 最锐，最接近原生 |
| RealESRGAN_x4 | 14.6 s | 155.8 | 2.580 | 略软 |
| 4x_foolhardy_Remacri | 11.7 s | 25.7 | 1.358 | 过平滑，毛发糊 |

> 与底图构图相关系数：三个超分都是 0.998-1.000（同构图）；直出 2048 是另一张画（0.427）。

---

## 三、语音

| 项目 | 耗时 |
|---|---|
| Breeze TTS（breeze-tts-2 q4_k，Vulkan） | **1.2-3.9 s**（约 5 秒语音，115-368 KB wav） |
| faster-whisper ASR | 未测 |

---

## 四、数字人（MuseTalk v1.5）

同一张写实人像、同一段 2 秒音频（512×512 输入）：

| 后端 | 第 1 次 | 第 2 次（热） |
|---|---|---|
| CPU（torch 2.0.1+cpu，py3.10） | 116.4 s | **111.2 s** |
| **DirectML（torch 2.4.1 + torch-directml 0.2.5）** | 92.3 s | **76.7 s**（≈1.45×） |

完整 7.84 秒音频：

| 后端 | 耗时 |
|---|---|
| CPU | **366.5 s**（≈47× 实时） |
| DirectML | ❌ 768 图崩溃：`RuntimeError` in `torch._C._nn.silu`（DirectML 不支持该算子） |

结论：

- MuseTalk 在 256×256 嘴部 patch + batch=8 下 GPU 利用率低，**DirectML 只有约 1.45 倍**，不是数量级提升。
- DirectML 算子覆盖不全（silu 缺失），**不建议**作为 MuseTalk 后端。
- 动漫角色：人脸检测能过（S3FD 检出 bbox 186×206），但 MuseTalk 训练域是真人，唇形是「真人逻辑」，二次元效果不合格。

### 嘴巴模糊的根因（实测）

MuseTalk 内部只生成 256×256 嘴部区域再贴回原分辨率：

| 输入图 | 人脸 bbox | 256/bbox | 结果 |
|---|---|---|---|
| 768×768 大头照 | 469×550 | 0.47（放大 2.1×） | 嘴糊 |
| 512×512 半身 | 186×206 | 1.24（缩小） | 清晰 |

→ **人脸在画面里占 200-260 像素时最清晰**，不要用大头照。

---

## 五、避坑记录（Windows + ROCm + 老依赖）

1. **页面文件必须固定大**（131072 MB）：qwenox 引擎 77 GB 提交量 + ComfyUI 20 GB，页面文件懒增长会 OOM 杀进程。
2. **qwenox 的 96 GB arena 在 APU 上计入进程提交量**，不是「显存」概念，任务管理器看的是 commit。
3. **hf-mirror 大文件直连会断**（code=000），走 huggingface.co + 代理；hf CLI 在镜像上会锁死。
4. **aria2 `-x16` 会直接报错**，`-x8` 稳定（20-23 MiB/s）。
5. **mmcv 与 torch 版本强绑定**：torch 2.0.1 的 mmcv 轮子在 torch 2.4 上 `DLL load failed`；openmmlab 的轮子索引在部分网络下不可达 → 最后把 MuseTalk 的 mmpose 依赖改成 face_alignment 68 点，彻底绕开 mmcv。
6. **torch.load(map_location=<device>) 在 DirectML 上崩**：`'>=' not supported between torch.device and int`；改 `map_location="cpu"` 后再 `.to(device)`。
7. **torch.compile 在 Windows 上会因路径转义失败**：设 `TORCHDYNAMO_DISABLE=1`。
8. **ComfyUI 有结果缓存**（同参数 0.5s 返回）；qwenox 有前缀缓存（同前缀 0.17s）→ 做基准必须换随机 seed 或把随机串放最前面。

---

## 复现

```powershell
# 1) 显存与页面文件
#    BIOS: UMA 96GB；页面文件 131072-131072（固定）
# 2) ComfyUI（自带 ROCm torch）
#    python main.py --listen 127.0.0.1 --port 8188
# 3) qwenox
#    F:\AI-Tools\qwenox-0.1.5-win64\build\qwenox-win.exe
#    POST http://127.0.0.1:8731/admin/engine/start
# 4) 跑基准
node scripts/bench-llm.js        # 语言模型 decode/prefill
node scripts/bench-image.js      # 生图各模型各分辨率
node scripts/bench-upscaler.js   # 超分对比
```

脚本都会从引擎/ComfyUI 的日志里读权威指标（`decode eval` / `prompt eval` / `Prompt executed`），
不靠墙钟猜。

---

## 许可证

MIT（数据与脚本）。模型权重各自遵循原许可证（FLUX 系列为 FLUX Kommunity License 等）。