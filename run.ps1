[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = "莹川CircuitLab · 网页"
Set-Location $PSScriptRoot
Write-Host "============================"
Write-Host "   莹川CircuitLab 启动中..."
Write-Host "============================"
python -c "import flask,numpy" 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "正在安装依赖..."
    pip install -r requirements.txt
}
Start-Process "http://127.0.0.1:5798"
$env:PYTHONIOENCODING = "utf-8"
python app.py