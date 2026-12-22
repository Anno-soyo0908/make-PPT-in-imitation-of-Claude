# 材质 Shader 与转场

## 材质和灯光

engine/materials.js 提供金属、石墨、瓷、玻璃与发光材质。根据主题修改粗糙度、金属度、折射率与透射厚度。玻璃外观依赖背景和环境，不宜仅改变透明度模拟所有透明介质。

stage.js 用 RoomEnvironment 和 PMREM 生成离线环境反射。每个场景安排主光、补光和轮廓光。避免用过曝泛光代替可辨认的结构。模型尺度、相机裁剪面和阴影偏差应一致，低档可关闭阴影。

## 让环境响应动作

engine/practicals.js 提供三个独立工具。只有题材适合时才使用，按物件尺寸和镜头距离调参数。

- brushedMetal(color,seed,roughness) 创建带细槽的标准材质，共用线性粗糙度和凹凸图。检查 UV 方向，让高光沿加工方向变化。特写还需要真实轮廓，例如倒角、压圈或接合缝。纸、木、石与接触阴影见 engine/surface-finish.js。
- response(t,start,peak,release,end) 按内容毫秒求平滑起落。省略最后两个值时保持峰值，指定衰减时按 start ≤ peak ≤ release ≤ end 排列。延迟用 t - delay，避免定时器和逐帧累加。灯丝、桌面反光、环境尘埃可以在不同时间读同一个驱动值。物理传播过程若被放慢，在讲述提示中注明。
- practical(parent,position,{color,power,range,diameter,opacity}) 返回 light、sprite 和 set(value)。光源位置为父节点局部坐标，set 接收 0 到 1 的强度。PointLight 负责照亮附近材质，附着的光晕参与深度测试。场景销毁用 disposeTree 释放。多处小光点优先用实例化发光面，避免为每个像素都增加光源。

例如在工厂里创建 const lamp = practical(world,[0,0,0],{color:'#ffb15d',power:3,range:5,diameter:2})，在 sample 中调用 lamp.set(response(frame.timeMs,200,950))。镜头对比时固定曝光，先检查邻近物体是否真的亮起，再决定光晕强度。

## 程序化图形

createWaveMaterial 使用顶点位移与解析法线生成波动场，uTime、uAmplitude、uPhase 控制形状。它是场的视觉隐喻，准确的学科模拟需独立定义数学模型。任意自定义 Shader 必须在浏览器中检查编译日志及所有使用分支。

createParticleField 在 GPU 内按时间采样位置与亮度，支持确定种子、morph 与粒子数量。新增几何形变时应显式提供对应顶点或采样点，避免把不同拓扑直接逐顶点连接。共享采样数量和稳定 ID 可以连接不同形态。

所有可恢复状态从输入求值。物理模拟需固定时间步长及检查点回放。使用随机源时接收 seed。禁止在每帧反复创建材质、纹理或大型数组。

## 转场合成

compositor.js 在两个 HDR RenderTarget 中分别渲染来源和目标，另外使用线性合成目标与中断快照目标。内置 fade、semantic、dissolve、portal、fold、match、travel、occlude。occlude 用软边前景遮住切口，适合借门框或机件完成换景，属于屏幕空间遮罩。进入场景的 transition.type 决定连接方式，durationMs 定义持续时间。快照保存在调色前，后处理只执行一次。

semantic 在两侧场景间匹配 anchor 的屏幕投影，连续移动代表共享概念的光点。它同时混合两侧场景。需要几何形态转换时实现对象级映射，当前默认 anchor 转场没有任意网格拓扑重构能力。

自定义转场通过 createCinematicStage 的 customTransitions 传入名称与 GLSL 函数体。函数接收 uv，可调用 from(uv)、to(uv) 并读取 uProgress。把名称加入 manifest.customTransitions。采样端点必须严格返回来源或目标，并检查 25%、50%、75% 画面。

电影级合成器在快速导航时保存当前合成画面，后续转场从快照开始。尺寸变化会重建目标并恢复可重建场景采样。纹理在重建和 dispose 时释放，需把四个目标的显存加入项目预算。match、travel 及节拍时序的使用见 [叙事与镜头编排](storytelling.md)。

## 后处理

合成器提供阈值邻域泛光、轻量边缘平滑、暗角、曝光与深度相关的四方向近似模糊。scene.grade 包含 bloom、vignette、exposure、focus、aperture。focus 为深度纹理的归一化深度，当前近似景深适合轻量强调，前景遮挡与透明表面的复杂景深需要专门管线。

需要随镜头转移清晰面时，使用 [lens](cinematography.md) 的 focusOffset 与 blur。按 near 和 far 还原视深，在每个场景进入合成前做十二点近似散焦，模糊半径由相对离焦程度决定。启用时复用一个额外的 HDR 颜色和深度缓冲，总预算约增加每像素 12 字节。低档或减弱动态时跳过这一遍。使用时将旧 grade.aperture 设为 0，避免混用两种深度单位。透明物件、前景遮挡边缘和离焦亮斑仍有近似误差。

先保证主体、轮廓和文字，再增加效果。截图检查高光细节，低画质仍应能读出内容。Shader 中输出在线性流程中处理，最终通过 Three.js 色调映射与颜色空间转换显示。

## 声音与离线资产

manifest.audio 声明 frequencies 数组与 volume。当前声音为 Web Audio 三个正弦振子的氛围和声，用户点击后开启，暂停与页面隐藏时静音。它不提供采样级音乐时间轴。节奏音效或录音需按内容时间定位并验证回退、解码及权限行为。

构建器可将 glb、图片、字体与常见音频以 data URL 内嵌。loadEmbeddedGLB 使用内存解析，拒绝外部 URI 与需要额外解码器的压缩扩展，支持加载前后取消检查。模型中的扩展纹理等特殊引用需另行核查并通过禁网测试。

相关 API 可查阅 [Three.js 文档](https://threejs.org/docs/)。上下文恢复测试使用浏览器的 WEBGL_lose_context 扩展。[MDN 文档](https://developer.mozilla.org/en-US/docs/Web/API/WEBGL_lose_context)
