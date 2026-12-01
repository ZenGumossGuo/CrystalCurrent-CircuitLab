# 莹川五号 · CircuitLab（Crystal Current V）

一款面向电子电工学习、教学与工程验算的**离线直流/交流电路分析工具**。在深色工程画布上摆放元件、连线、填写参数，点一下「计算」即可得到全部结点电压、各元件电流与电压、功率，并用功率平衡自动校验结果是否自洽。

全部计算在本机完成，不联网、不上传数据，适合课堂演示、作业验算、自学推导与快速估算。

> 本仓库为 **Windows 桌面版**（Flask + pywebview）源码。HarmonyOS 手机/平板版使用 ArkTS 实现，不在本仓库内。

## 下载

Windows 10 / 11 安装包（无需安装 Python）：

**[⬇ CircuitLab-Setup-1.0.5.exe](https://github.com/ZenGumossGuo/CrystalCurrent-CircuitLab/releases/download/v1.0.5/CircuitLab-Setup-1.0.5.exe)**

- 大小：117,754,695 字节（约 112 MB）
- MD5：`C2E6772E626A0F6E94EDADA4F904C27D`
- 全部版本见 [Releases](https://github.com/ZenGumossGuo/CrystalCurrent-CircuitLab/releases)

---

## 功能概览

| 模块 | 能力 |
|---|---|
| 元件库 | R / R0 / RV / RV0 / 三端电位器 / 独立 V、I 源 / VCVS / VCCS / CCVS / CCCS / C / L / GND / OC 开路端口 / 导线，共 15 类 |
| 求解方法 | 结点电压法（MNA）、网孔电流法，可随时切换；网孔自动识别并列出 KVL 方程组 |
| 电路定理 | 戴维南 / 诺顿等效、最大功率传输、可变负载最大功率、叠加定理、R/C/L 串并联化简 |
| 交流稳态 | 单一频率复数结点法，输出幅值 / 相位 / 有效值，以及 P、Q、S、功率因数 |
| 暂态分析 | 一阶 RC/RL 三要素法（f(0+)、f(∞)、τ、响应式、0～5τ 曲线）；任意多 C/L 的通用时域数值积分 |
| 辅助功能 | 等效电阻、结点查询、目标量高亮、反求模式、参数扫描、电路自检、示例电路库 |
| 导出 | `.sav` 存档、画布 PNG、HTML 报告、A4 PDF 报告（含二维码，可扫码回导） |
| 界面 | 深色 / 浅色投影模式；中文、English、日本語、한국어、Deutsch、Français、Русский、Español、العربية 9 种语言，阿拉伯语自动 RTL |

桌面版额外提供 **AI 电路图识别**：上传电路图，由大模型返回元件与连线，自动在画布上重建电路。

---

## 技术栈

- **后端**：Python 3.10+、Flask、NumPy（线性方程组求解）
- **前端**：原生 HTML / CSS / JavaScript + Canvas，无前端构建步骤
- **桌面壳**：pywebview（WebView2）+ waitress 本地服务，仅监听 `127.0.0.1:5798`
- **报告**：reportlab（PDF）、qrcode（二维码）、Pillow + pyzbar（扫码导入）
- **打包**：PyInstaller（见 `build-specs/`）

---

## 快速开始

### 1. 安装依赖

```bat
python -m pip install -r requirements.txt
```

### 2. 浏览器模式

双击 `run.bat`，或在项目目录执行：

```bat
python app.py
```

然后访问 <http://127.0.0.1:5798>。

### 3. 桌面窗口模式（推荐）

```bat
python winapp.py
```

弹出 1480×920 独立窗口，无地址栏；关闭窗口即退出后台服务。

---

## AI 电路图识别配置

AI 识别需要一个兼容 OpenAI Chat Completions 协议的接口。

1. 复制示例配置：

   ```bat
   copy ai_config.example.json ai_config.json
   ```

2. 编辑 `ai_config.json`，填入 `api_key`、`base_url`、`model`。

也可以运行图形化配置工具：

```bat
python apikey_setup.py
```

> `ai_config.json` 已在 `.gitignore` 中，**请勿提交真实密钥**。

---

## 运行测试

```bat
python -m pytest tests -q
```

覆盖表达式解析、可变元件求解与通用时域暂态三个模块。

---

## 目录结构

```
GitHubUpload/
├─ app.py                     # Flask 入口与全部 API
├─ winapp.py                  # 桌面独立窗口（pywebview + waitress）
├─ apikey_setup.py            # APIKey 设置小工具
├─ installer.py               # 安装向导
├─ uninstall.py               # 独立卸载程序
├─ circuit_solver.py          # MNA / 网孔 / 等效电阻 / 参数扫描 / 自检
├─ circuit_theorems.py        # 戴维南 / 诺顿 / 叠加 / 最大功率 / 串并联
├─ circuit_ac.py              # 交流相量稳态
├─ circuit_transient.py       # 一阶暂态三要素法
├─ circuit_transient_gen.py   # 通用时域暂态数值积分
├─ circuit_expr.py            # 数学表达式与分段函数解析
├─ report_pdf.py              # A4 PDF 报告生成
├─ run.bat / run.ps1          # 一键启动脚本
├─ templates/index.html       # 单页界面
├─ static/                    # css / js / img / vendor
├─ fonts/                     # PDF 中文字体（含 OFL 授权文件）
├─ tests/                     # pytest 测试
├─ testdata/                  # 测试数据
├─ build-specs/               # PyInstaller 打包配置
├─ tools/_verify.py           # 打包后自检脚本
└─ docs/                      # 功能说明、设计文档、打包经验
```

---

## 打包为 Windows 安装包

使用 `requirements-dev.txt` 安装 PyInstaller 后，按以下顺序执行：

1. `build-specs/CircuitLab.spec` → 主程序
2. `build-specs/CircuitLabApiKey.spec` → APIKey 设置工具
3. `build-specs/uninstall.spec` → 卸载程序
4. 刷新 `payload/`（把上述产物放入 `payload/`）
5. `build-specs/CircuitLab-Setup-1.0.5.spec` → 安装包

详细说明见 `docs/打包经验_Windows安装包与卸载包.txt`。

> 打包前请先关闭所有正在运行的 `CircuitLab*.exe`，否则文件被占用会导致替换失败。

---

## 多语言

界面文案集中在前端 `static/js/i18n.js`（8 种语言）与 `static/js/i18n_ar.js`（阿拉伯语）。新增文案需同步全部 9 种语言，阿拉伯语需检查 RTL 下的排版。

---

## 已知限制

- 仅面向**线性电路**，不含二极管、晶体管等非线性器件与 SPICE 模型。
- 交流分析为单一频率正弦稳态，不含谐波与三相系统。
- 三要素法仅适用一阶 RC/RL；二阶及以上请使用「时域暂态」数值分析。
- 网孔电流法适用于平面电路，非平面电路请使用结点电压法。
- 精度设置过高时可能出现数值不稳定，界面会给出提示。

---

## 许可

本项目采用 [MIT License](LICENSE) 开源，可自由使用、修改与分发，请保留版权声明。

字体文件（`fonts/`）遵循其目录内附带的 OFL 授权，与项目许可证相互独立。

## 免责声明

本工具用于学习、教学与工程验算，计算结果取决于所填参数与理想元件假设，不构成工程设计的最终依据。