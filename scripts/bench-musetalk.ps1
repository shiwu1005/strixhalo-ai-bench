# MuseTalk CPU vs DirectML 计时对比（每档跑 2 次，取第二次排除冷启动）
$root = 'C:\ops\MuseTalk\MuseTalk-main'
$ff = 'C:\Users\36322\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0.2-full_build\bin'
$pyCpu = 'C:\ops\MuseTalk\venv310\Scripts\python.exe'
$pyGpu = 'C:\ops\MuseTalk\venv310dml\Scripts\python.exe'
$cfg2s = "$root\configs\inference\api-dml.yaml"
$cfgFull = "$root\configs\inference\api-test1.yaml"

function Run-One($label, $py, $cfg, $work, $useDml) {
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    if ($useDml) { $env:MUSE_DEVICE = 'dml'; $env:TORCHDYNAMO_DISABLE = '1' } else { Remove-Item Env:MUSE_DEVICE -ErrorAction SilentlyContinue; Remove-Item Env:TORCHDYNAMO_DISABLE -ErrorAction SilentlyContinue }
    $env:PYTHONIOENCODING = 'utf-8'
    $t0 = Get-Date
    $log = "D:\ashdsh\downloads\timing-$label.log"
    cmd /c "cd /d $root && `"$py`" -u -m scripts.inference --inference_config `"$cfg`" --result_dir `"$work`" --unet_model_path models\musetalkV15\unet.pth --unet_config models\musetalkV15\musetalk.json --version v15 --ffmpeg_path `"$ff`" > `"$log`" 2>&1"
    $sec = [math]::Round(((Get-Date) - $t0).TotalSeconds, 1)
    $mp4 = Get-ChildItem $work -Recurse -File -Filter '*.mp4' -ErrorAction SilentlyContinue | Select-Object -First 1
    $kb = if ($mp4) { [math]::Round($mp4.Length / 1KB) } else { 0 }
    Write-Output ("{0,-22} {1,7}s  exit={2}  mp4={3}KB" -f $label, $sec, $LASTEXITCODE, $kb)
    Remove-Item Env:MUSE_DEVICE -ErrorAction SilentlyContinue
    Remove-Item Env:TORCHDYNAMO_DISABLE -ErrorAction SilentlyContinue
}

Write-Output '===== 2 秒音频（512 写实人像）====='
Run-One 'CPU-2s-run1'  $pyCpu $cfg2s "$root\results\t-cpu-2s-1" $false
Run-One 'CPU-2s-run2'  $pyCpu $cfg2s "$root\results\t-cpu-2s-2" $false
Run-One 'DML-2s-run1'  $pyGpu $cfg2s "$root\results\t-dml-2s-1" $true
Run-One 'DML-2s-run2'  $pyGpu $cfg2s "$root\results\t-dml-2s-2" $true

Write-Output '===== 7.84 秒音频（768 写实人像）====='
Run-One 'DML-full' $pyGpu $cfgFull "$root\results\t-dml-full" $true
Write-Output 'DONE'