# 镜头与场景制作

## 选择镜头

先确定本场景解释的关系，再决定观察距离。远景建立整体，近景解释局部结构，运动将两者连接。镜头运动应有可指出的目标，例如穿过对象、揭示背面、比较尺度或跟随信息流。

在 presentation.json 的 scene.camera 声明镜头关键帧。每帧包含 atMs、position、target、fov 和可选 ease。position 与 target 是世界坐标，fov 单位为度。首帧时间为零，后续递增。sampleCamera 按虚拟内容时间求值，回退和直接定位得到相同镜头。ease 可取 linear、smooth、cinematic。

相邻关键帧避免穿过目标或让 position 与 target 重合。需要绕行时增加中间控制点。cameraPath 可选 segments 或 spline。segments 保留逐段缓动，spline 在内部关键帧保持时间导数连续。减少动态效果时缩短节拍动画并采用淡化，维持内容可达。详细的镜头与文字时序见 [叙事与镜头编排](storytelling.md)。

## 独立控制取景与焦点

电影级场景可在 camera 同级增加 lens 数组。position 和 target 决定观察方向，frame 决定 target 在画布上的位置。焦点可以先落在近处边缘，再移向中景主体，观察方向无需跟着变化。示例中把主体从右侧送回中央，同时让标题离开主体路径。

```json
{
  "fitAspect": 1.6,
  "lens": [
    {"atMs":0, "frame":[0.69,0.48], "mobileFrame":[0.5,0.57], "focusOffset":-0.7, "blur":5, "exposure":1},
    {"atMs":800, "focusOffset":0, "ease":"cinematic"},
    {"atMs":2100, "frame":[0.5,0.42], "blur":2, "exposure":0.9}
  ]
}
```

- 时间严格递增，范围从 0 到本幕末节拍。每个通道独立插值，通道首尾之外保持相应端值。起点需要默认值时显式给出首帧。ease 作用于到达此键的段，默认 smooth，另有 linear、cinematic。
- frame 和 mobileFrame 从画布左上角量起，取值 0 到 1。小于 800 CSS 像素时只读取 mobileFrame，省略时使用原有窄屏偏移。未配置 frame 的宽屏按 scene.layout 取景。fitAspect 用于桌面较窄的视口，在实际宽高比低于设定值时按比例拉远，适合横向图示。look 镜头保持原定路径。
- focusOffset 按世界单位加到相机至 target 的距离上，负值对向前景。blur 为 0 到 12 的模糊半径上限，按渲染比例缩放。exposure 为正数，覆盖 grade.exposure。减弱动态和低画质停用此景深。frame.lens 包含实际取景参数，供场景取用。若深度主要来自透明物体，先核对深度写入，再判断是否启用景深。
- beat.layout 在本节拍文案揭示时切换 #app 的 data-layout，缺省回到 scene.layout。该字段控制 CSS，镜头移动由 lens 连续完成。电影样例有 left、right、masthead 和 caption，定制时同步编写新布局与窄屏规则。应检查字幕刚离开原位置时的画面。

## 组织场景

电影级 art.js 注册 factories，key 对应 scene.visual。每个工厂接收 definition、seed、environment，返回以下内容。

- world 为 THREE.Scene。
- sample(frame) 从 timeMs、seconds、params、parametersByScene、viewport 与 quality 重建可见状态。viewport 包含 CSS 像素宽高，可用于调整标签的最小可读尺寸。
- checksum() 返回影响画面的有限数值数组，用于恢复验证。
- landmarks 为可选的名称到 Object3D 的映射，例如 { hinge, dial }。登记关键特征的中心或文字标签，幕内不要求出现时将对应对象 visible 设为 false。查看 [验收流程](qa.md)。
- anchor 为可选 Object3D，提供跨场景共享概念的投影位置。
- dispose() 释放本工厂拥有的材质、几何、纹理和监听。

stage.js 统一管理镜头、RenderTarget、环境光、画质和图形恢复。工厂延迟创建，已创建实例缓存到演示结束。大型作品应按实际资源预算加入 LRU 淘汰与重建，不能仅凭小样例断言大型工程可无限扩展。

复用对象时明确所有权。GLB 原型克隆可共享几何，最后一个所有者释放底层资源。模型加载放在 main.js 的可取消 prepare 阶段。加载错误显示可理解的状态，旧异步结果不能激活作品。

## 构图与排版

默认镜头按 left、right 或居中分配负空间。分别检查排版和相机视口偏移。为新作品直接修改布局 CSS，必要时创建场景专用布局。图表与文字必须能在明暗场景中阅读。

避免让所有场景都复用同一构图。可以组合全幅主体、局部解构、二维解释、比较视图和参数实验。相邻场景可保持一个共享对象帮助观众定位，也可通过明确的章节转场改变空间。

同一空间也可以用镜头尺度形成段落。远景先交代环境与主体，低机位让剖面或内部关系可读，最后绕出全景回应开场。针对观察目标安排停顿，避免全程等速绕着模型转。近景允许有意裁切主体边缘，必须保证当前讲述的关系和下一镜头的定位线索仍清楚。

按前、中、后景安排环境。近处工作物、主体及远处庭院可以交代制作过程和尺度；每层都需服务主题。成批细节可用实例化降低绘制调用，检查阴影、画质降级及资源释放。先比较细节是否提高理解，再决定保留数量。

对象细节与文字安全区同时检查。用镜头轨迹的中间截图检查主体边缘、近裁剪、光束与文字重叠。移动端提供缩远镜头、纵向阅读与更少的同时可见细节。

## 主题表达

“光的旅程”仅演示上述接口。新的历史、算法或商业主题需要自己的叙事与对象。把用户观点映射为可观察的变化，例如结构拆解、路径分支、数据密度或因果链。设计参数时先写出观众改变它后应该理解的事情。
