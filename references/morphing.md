# 连续网格形变

需要保持复杂对象身份时读取本文件。内置模块位于 `src/engine/morph.js`。它在一个真实网格上更新顶点，剖面、轮廓、阴影与法线随几何改变。普通 match 仍是画面构图匹配，不应称作网格形变。

## 建立对应关系

`createSurfaceMorph({ segmentsU, segmentsV, poses })` 为每个 `(u,v)` 分配稳定顶点，poses 中每个函数返回 `[x,y,z]`。全部姿态共用 UV 和三角索引。适合薄壳、纸张、织物概念、地形和已知参数域的曲面。网格最大每边 512 段，应依实际帧耗时选取更小分辨率。

已制作好对应顶点的复杂模型用 `createMeshMorph({ geometry, targets })`。targets 为名称到绝对位置 Float32Array 或 BufferAttribute 的映射。可使用未压缩 GLB 中的 morph target，但必须将相对目标先加回基准位置，并核对导出器保留的顶点身份。默认克隆 geometry，避免修改导入模型；调用者持有的原始模型仍需释放。

仅有相同顶点数量不能证明对应正确。不同拓扑模型需要先制作重拓扑、蒙皮或表面对应，当前模块不会自动把任意两个 GLB 变成合法形变。多部件需按部件对应、保留父子变换，并让标注与附属物从实际变形后顶点取样。

```js
const surface = createSurfaceMorph({
  segmentsU: 96, segmentsV: 48,
  poses: {
    flat: (u,v) => [u*6-3, 0, v*4-2],
    arch: (u,v) => [u*6-3, Math.sin(u*Math.PI)*2, v*4-2]
  }
});
// Geometry belongs to the visible Mesh. No Mesh replacement during sampling.
const weights = sampleMorphWeights([
  { atMs: 0, pose: 'flat' }, { atMs: 4000, pose: 'arch' }
], frame.timeMs);
surface.apply(weights);
```

权重为有限非负数且总和为一。采样使用统一内容时钟，不能累加上帧顶点。模块重算法线和包围球；回退、直接定位与反复采样保持确定性。`sampleMorphWeights` 采用五次缓动，姿态停点速度和加速度归零。姿态中途的线性混合允许拉伸和体积变化，不能当作等距折纸、布料或有限元模拟。

## 场景之间延续同一物体

相邻场景工厂返回相同的 `morphFamily`、`captureMorph()` 和遵守以下契约的 `sample(frame)` 时，Stage 使用真实网格延续。

- `morphFamily` 必须编码稳定顶点、索引和局部坐标版本，例如 `paper-shell-145x65-v1`。一个家族内所有工厂使用相同对应关系。
- `captureMorph()` 返回当前可见顶点的独立 Float32Array 副本。
- `sample` 将当前内容时间转换成目标权重，调用 `surface.apply(weights, { source: frame.morphSource, progress: frame.morphProgress ?? 1 })`。
- 转场开始或被打断时 Stage 保存最近实际画面的几何与镜头，向新目标插值。此分支只渲染一张网格，合成器不混合两个对象的画面。不同家族继续走既有转场。
- 共享场景中的灯光、环境、标注和附属物也须保持连续或由当前几何驱动。仅连续顶点不能避免文字贴图或人物突然切换。

支持中断位置连续，尚未保存顶点速度或实现惯性续接。镜头按已显示位置、观察目标和视场角续接，视口构图偏移应在家族内保持一致。用户主动重置、直接定位、设备尺寸或图形上下文重建允许重建状态。二维降级只保证可理解的几何关系，不保证三维形变转场。

`diagnostics().morphSourceActive` 标识当前是否使用几何快照，`morphTransitions` 记录该分支次数。工厂可提供 `morphDiagnostics()` 暴露可验证的形态结果，避免用仅参数文字变化代替网格验证。

## 画面验收

检查每段 0、25、50、75、100% 的实体轮廓、剖面、法线与阴影。确认没有意外塌陷、翻面、部件分离或自交。线性对应不自动保证这些性质。复杂折叠需要增加中间姿态或项目专用约束。

比较同一形态的直接定位与回退结果。转场中途连续快速导航，比较操作前后真实 canvas 像素，检查下一帧继续向新姿态前进。检查参数端点、降低画质、手机构图、上下文恢复与反复导航后的资源数量。

`--paper` 创建《纸的跨度》三幕九节拍示例，包含 9,425 顶点、18,432 三角面、跟随曲面的剖面线、支柱和比例人物。其 `npm run qa:story` 按真实时间记录播放并验证滑块改变实际几何。它是另一种艺术方向的范例，不能证明所有主题自动获得相同审美质量。
