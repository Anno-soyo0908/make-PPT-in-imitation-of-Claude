# 运行时协议 1.0

入口为 `src/main.js`。`createDeck(manifest, createArt)` 接受演示描述和自定义图形工厂。运行时管理标题、节拍、导航、参数、时钟及总览。每个作品可以替换图形实现。

## 描述文件

`schemaVersion` 为字符串 `1.0`。`title`、`subtitle`、`seed`、`scenes` 必填。scene 包含唯一 `id`、`title`、`eyebrow`、`description`、`notes`、`beats`、`transition`。beat 包含唯一 `id`、`label`、`atMs`、`holdMs` 和 `text`。首个 atMs 为 0，后续严格递增。所有时间使用毫秒，必须有限且非负。最后一个节拍定义场景内容终点。

`transition` 包含 `type` 和 `durationMs`。基础渲染器支持 semantic 和 fade。电影级合成器另外支持 dissolve、portal、fold、match、travel、occlude，可通过 customTransitions 扩展。它定义进入该场景的方式。可选 push 和 arc 控制转场镜头的距离与绕行，范围为 -0.5 到 0.5。可选 `parameters` 数组的每项包含 `id`、`label`、`min`、`max`、`step`、`default`、`unit`，默认值必须在范围内并落在步长上。原有单个 parameter 字段继续兼容，parameters 存在时优先使用数组。

电影级场景另外声明 visual 工厂 ID、layout、theme、camera、cameraPath、可选 lens 和 grade。camera 为从零开始的 position、target、fov 关键帧，grade 定义后处理。beat.copy 和 revealAtMs 定义文字揭示，beat.layout 控制这一节拍的文字布局。parameterRevealMs 可让参数面板在场景时间到达后出现。audio 可定义合成氛围声。详细字段和工厂契约见 [镜头与场景制作](cinematography.md)、[叙事与镜头编排](storytelling.md) 及 [材质 Shader 与转场](effects.md)。

校验器在构建和浏览器入口执行。此版本采用可执行校验器，尚未提供外部 JSON Schema。修改协议时同时修改校验器、脚手架和测试。

## 图形适配器

工厂输入 `{ canvas, manifest, onStatus, onContext }`，返回 `render(frame)`、`resize(width,height,pixelRatio)`、`dispose()` 与可选 `diagnostics()`。onContext(true/false) 添加或解除 context 暂停原因。handlesTransitions 为真时，运行时把转场合成完整交给适配器。

frame 包含 current 和可空 from，两者包含 sceneIndex、timeMs、beatIndex、参数 params。另有 mix、transitionId、transitionType、parametersByScene、ambientMs、reducedMotion、quality。mix 为 0 到 1，transitionId 每次重新发起时递增。parametersByScene 为各场景参数的采样副本，可用于后续叙事。适配器从完整输入采样，不累计位置。seed 用于可复现随机数。语义转场需提供对象对应关系，淡化时可以使用运行时的 opacity 围幕。

render 由唯一 requestAnimationFrame 驱动。适配器不再注册独立动画循环。resize 只更新布局及渲染尺寸。dispose 幂等释放监听、几何、材质和渲染器。共享资源使用明确所有权。

## 导航与时间

内容在节拍锚点间播放并停靠，环境时间允许轻微持续运动。P 或暂停按钮冻结两者。页面隐藏和探索模式各有独立暂停原因。恢复仅在所有原因解除后发生。返回、直接定位和重置直接采样目标状态，副作用不能承担状态恢复。

每帧 delta 限制到 50ms，页面恢复重置真实时间基准。自动播放使用每个 beat 的 holdMs，末节拍后进入下一场景，最后一场景结束后停止自动播放。探索模式保存位置和参数，支持保留参数继续及恢复进入状态。参数按场景保存。

跨场景导航先计算目标，转场期间后续导航以待到达目标累计。转场中再次推进同一目标场景的节拍，也会生成新的 transitionId。电影级合成器冻结当前线性 HDR 合成画面，并从该画面继续，曝光和调色保持连续。基础点阵适配器仍按逻辑场景采样。所有场景同步可用。未来异步 prepare 必须支持 AbortSignal 和递增请求编号，旧结果不得提交。

按键包括方向键、Space、PageUp/Down、F、A、P、O、R、Esc。有 audio 时 M 切换声音。控件焦点优先处理自身输入。

诊断入口 `window.__CINEDECK__` 提供 snapshot、captureCanvas、go(scene,beat)、next、previous、reset、pause、mode、parameter(value,id)、quality(level)、contextLoss、contextRestore、step(ms)、dispose。captureCanvas 在同一调用栈内重绘并读取 PNG，适合检查 WebGL 真实输出。step 进入手动时钟并推进虚拟时间，resumeClock 返回实时。测试完成后恢复实时或关闭页面。

## 当前边界

基础适配器保留二维叠字与点阵网络。电影级适配器提供统一主时钟、关键帧镜头、场景工厂、物理材质、程序化环境、Shader、粒子、双场景合成、多参数探索、合成环境声、内嵌 GLB、画质控制和上下文恢复。

画质根据持续 120 帧的 75 分位帧耗时调整，档位变化后冷却 180 帧，允许手动固定。上下文丢失时释放旧 GPU 所有权并暂停，恢复后重建合成器、环境和场景，从当前位置采样。大型外部资源的缓存、复杂物理、压缩模型解码器、采样级音频同步和大场景 LRU 仍需按项目扩展。
# 入口与点击导航

可选顶层 `interaction` 支持布尔字段 `startScreen`、`advanceOnClick`、`manual`、`clickSound`、`orbit`、`scrub`，以及 `controls: 'compact' | 'full'`。未配置的旧作品保持既有操作。旋转、任意进度与触屏冲突处理见 [旋转与状态交互](interaction.md)。

`manual: true` 使演讲模式在每个锚点停住内容与环境时钟，只有点击下一节才继续变化。配合 `startScreen: false`，打开就显示第一步；紧凑控制条省去启动页、自动播放及大排按钮。`clickSound` 在用户实际操作时解锁 Web Audio 并播放约 55ms 的原创合成短音，默认开启，可通过 ♪ 或 M 静音；不生成背景音乐。声音不可用不影响导航，结束与释放时清理音频节点。

`startScreen` 可用于用户明确选择的入口页，入口点击后按 manual 配置进入手动或自动模式。`advanceOnClick` 让画面点击推进一节；已暂停时先恢复，探索时等待明确继续，播放结束后回到开头并保留手动配置。按钮、输入框、下拉框、链接、弹窗和参数面板不冒泡推进。拖动和触摸滑动会抑制随后产生的点击，已有触摸翻页逻辑继续使用。

入口画面使用作品标题和副标题，视觉样式可由 `.entry-screen`、`.enter-button` 和 `.click-hint` 定制。调试接口 `start()` 与入口按钮使用同一路径。真实验收应点击按钮，不只调用调试接口。

