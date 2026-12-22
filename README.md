# CineDeck

CineDeck 用于创作和修改交互式 HTML 演示。你可以直接用 Node.js 在本地创建和构建演示，也可以在 Codex 中通过 Skill 按主题创作。

讲解一个连续变化的过程时，讲者可以把动画停在关键步骤，等观众看清后再继续，也可以现场调节参数，展示结果如何变化。演示可打包成单个 HTML 文件，方便在没有网络的教室或会场播放。

## 主要功能

- **按讲解节奏播放**。把内容拆成场景和节拍。一个节拍对应场景中的一个讲解节点，可前进、回退，也可让过渡动画连续播放。
- **现场探索**。用滑块控制场景参数。纸张样例还支持点击空白处推进、拖拽旋转视角和拖动进度条查看中间形态。
- **编排画面**。通过 Three.js 场景、镜头关键帧、材质和网格形变展示空间关系。项目保留可编辑源码和讲述提示。
- **离线交付与检查**。构建时内嵌脚本、样式和演示配置。使用 Playwright 检查导航、参数交互、不同视口和网络请求，并生成截图供人工复核。

## 没有 Codex 如何使用？

**CineDeck 可以完全脱离 Codex 独立运行。** 创建、修改和构建内置样例无需登录 Codex，也无需提供 AI API Key。若你拿到的是已经构建好的 `presentation.html`，直接用浏览器打开即可，无需安装 Node.js 或启动服务器。

### 1. 准备运行环境

1. 安装 [Node.js](https://nodejs.org/zh-cn/download) 和 npm。以下步骤已在 Node.js 24 上验证。
2. 在 [GitHub Releases](https://github.com/Anno-soyo0908/make-PPT-in-imitation-of-Claude/releases/latest) 下载 `CineDeck-版本号.zip` 并解压。进入同时包含 `SKILL.md`、`package.json` 和 `scripts/` 的目录，打开终端。
3. 分别执行 `node --version` 和 `npm --version`，确认两条命令都能显示版本号。

### 2. 创建并构建《光的旅程》

以下命令可在 PowerShell 或 Bash 中逐行执行。`my-deck` 是新项目目录名，脚本会自动创建它。若该目录已有文件，请换一个新目录名，并同步修改第二行。

```sh
node scripts/create-project.mjs my-deck --cinematic
cd my-deck
npm install
npm run build
```

首次安装依赖通常需要联网。保留生成的 `package-lock.json`，之后在新环境中可用 `npm ci` 安装锁定的依赖。

### 3. 打开演示或更换样例

双击 `my-deck/dist/presentation.html`，即可离线观看《光的旅程》。如果只需分享这个样例，发送该 HTML 文件即可。

要试用其他样例，请回到解压后的源码目录，换一个空目录来创建项目，并按下表调整第一条命令末尾的选项。

| 创建选项 | 样例 | 可体验的内容 |
| --- | --- | --- |
| 省略 | 《从点到连接》 | 点阵、空间结构、连接距离 |
| `--cinematic` | 《光的旅程》 | 灯丝特写、棱镜、波的相位与阵列响应 |
| `--paper` | 《纸的跨度》 | 纸面折叠与拱起、逐步点击、旋转观察 |

### 4. 修改内容与功能限制

- **修改已有演示**。在 `my-deck/presentation.json` 中编辑标题、场景、节拍和参数。保存后在 `my-deck` 目录重新执行 `npm run build`，再刷新浏览器。直接编辑生成的 HTML 会在下次构建时被覆盖。
- **创作新主题**。创建脚本只生成上表中的样例，无法根据一句自然语言自动设计分镜、绘制新场景或撰写讲稿。你可以手动修改 `src/art.js`、`src/style.css` 和 `speaker-notes.md`，也可以让 AI 编程助手协助修改。
- **输出格式**。构建命令生成交互式 HTML，不提供 PowerPoint（`.pptx`）导出。

## 使用 Codex 按主题创作（可选）

### 安装到 Codex

以下安装命令适用于 Windows PowerShell。下载并解压源码，在包含 `SKILL.md` 的目录运行以下命令。若本机已有同名 Skill，命令会保留原目录。

```powershell
$skills = Join-Path $HOME ".codex/skills"
$target = Join-Path $skills "cinedeck"
if (Test-Path $target) { throw "已存在 $target，请先核对版本并备份。" }
New-Item -ItemType Directory -Force -Path $target | Out-Null
$items = "agents", "assets", "licenses", "references", "scripts", "tests",
         "LICENSE", "README.md", "SKILL.md", "package.json", "package-lock.json", ".gitignore"
Copy-Item -LiteralPath $items -Destination $target -Recurse -Force
Test-Path "$target/SKILL.md"
```

最后一行应输出 `True`。重新启动 Codex 后，在新会话中输入 `$cinedeck` 调用。

### 输入与预期输出

在目标工作目录打开 Codex，说明主题、受众、时长、交互方式和播放环境。例如：

> 使用 $cinedeck 给初中生做一段 3 分钟的演示，解释点之间如何形成网络。先展示一个点，再展开点阵，最后让学生拖动连接距离滑块，观察连线数量。点击空白处推进一步，到达讲解点后停住。教室没有网络，请交付单文件 HTML、源码、讲述提示和验证记录。

预期交付包括可离线打开的演示、带依赖锁文件和许可的项目源码、讲述提示，以及记录实测环境和未验证项的报告。自定义场景、文案和验证记录由 Codex 按任务编写。

## 命令行示例详解《从点到连接》

在源码目录执行以下命令。这里使用新目录 `points-demo`，避免与前面的 `my-deck` 冲突。

```sh
node scripts/create-project.mjs points-demo
cd points-demo
npm install
npm run build
```

**输出示例**（省略部分文件）

```text
points-demo/
├── presentation.json       场景、节拍、讲述提示和参数
├── src/
│   ├── art.js              场景绘制与交互效果
│   └── style.css           字体、配色和布局
├── speaker-notes.md        样例讲稿
├── licenses/               CineDeck 和第三方组件许可
├── package-lock.json       npm install 生成
└── dist/
    └── presentation.html   npm run build 生成
```

打开演示后，用右方向键或空格前进，左方向键回退。第三场的“亲手探索”允许调节连接距离，页面会显示节点数和连线数。点位由固定种子生成，连线数根据点间距离计算。

**试改一个参数**。在 `presentation.json` 中找到第三场 `connections` 的 `parameter`，把 `default` 从 `0.85` 改为 `1.2`，保留其余字段。重新执行 `npm run build` 并刷新页面，进入第三场即可看到新的初始连接距离。修改主题时同步更新 `src/art.js`、`src/style.css` 和 `speaker-notes.md`，构建脚本不会重写讲稿。

## 验证与交付

浏览器检查默认使用本机 Google Chrome。以下安装命令适用于 Windows PowerShell。在生成的演示项目目录中先运行 `npm run build`。`qa` 和 `qa:story` 包含录屏，首次使用前请在同一项目目录安装 Playwright 的 FFmpeg。

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) ".browser-tools"
npx playwright install ffmpeg
```

随后按需执行以下命令。

| 命令 | 适用范围 | 查看结果 |
| --- | --- | --- |
| `npm run qa` | 全部样例 | 查看 `qa/qa-report.json` 中的检查结果、错误和网络请求记录 |
| `npm run qa:motion` | 全部样例 | 打开 `qa-motion/index.html` 查看动作采样和字幕时机 |
| `npm run qa:framing` | 光、纸张样例 | 检查已标记的三维关键点是否被遮挡 |
| `npm run qa:story` | 光、纸张样例 | 验证样例的播放流程，换主题后需同步修改断言 |

交付前在目标设备上断网打开 `dist/presentation.html`，完整播放一次，检查文字、停顿和交互。新增图片、字体或音频时，按[离线构建说明](references/offline.md)将资源内嵌，外部链接不会自动打包。更多细节见[交互设计](references/interaction.md)、[运行时协议](references/runtime.md)和[验收流程](references/qa.md)。

## 维护 Skill

在仓库根目录运行 `npm ci` 安装锁定版本的依赖，再运行 `npm run validate` 和 `npm test` 检查技能说明、脚本语法、样例配置与单元测试。`npm run demo` 会在当前目录下创建基础样例 `my-deck/`。

回放报告中的 `video` 路径相对于 `qa-playback/playback-report.json` 所在目录。`qa` 和 `qa:story` 写入 JSON 报告时，会用 `[local-path]` 隐去诊断行中的本地绝对路径及其后续文字，保留堆栈末尾的行号和列号。此处理不覆盖终端输出、截图或录屏。发布前仍需检查报告中的设备信息和网络请求。默认忽略规则已排除本地 QA 输出。

## 许可证

CineDeck 的原创代码和文档采用 [MIT 许可证](LICENSE)。Three.js、esbuild 和 Playwright 等第三方组件沿用各自的许可证，详见[第三方组件声明](licenses/THIRD-PARTY-NOTICES.md)。
