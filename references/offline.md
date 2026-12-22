# 离线构建

构建工具使用 esbuild 将 main.js 及 Three.js 合并为内嵌 IIFE，内嵌 CSS 与经转义的 presentation.json。产物以 file:// 直接打开。源码项目需 Node.js 和构建依赖，观众只需要浏览器。

默认脚手架使用系统字体与程序化几何。电影级脚手架还包含本地原创 detector.glb，构建时直接内嵌。构建器支持 glb、png、jpg、webp、woff2、mp3、ogg、wav 的 data URL 和 glsl 文本导入。新增资源时使用内存解析或 data URL，验证实际运行。不要留下动态 import、CDN、远程字体、相对 fetch、外链纹理或依赖服务器的加载流程。Blob URL 要登记并释放。许可证随源码交付。

脚本拒绝覆盖未知源码，创建工具要求空目标目录。build 只写 dist/presentation.html。内嵌文本转义 HTML script 边界，避免内容破坏页面结构。

静态 URL 检查可以提示疑点，浏览器禁网遍历负责验证实际依赖。使用新上下文，禁用 Service Worker，并记录所有 HTTP、HTTPS 和 WebSocket 尝试。测试中文和空格路径，不能用已有浏览器缓存证明离线可用。

发布时保留 package-lock.json 与 THIRD-PARTY-NOTICES.md。新增素材需要来源与许可。单文件 25 MiB 作为初始目标，超出时报告资源体积和真实启动时间。
