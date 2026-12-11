# 大坝位移监测网页版

网站：https://zhihaochen-sudo.github.io/dam-deformation-lab/

[使用说明 PDF](https://zhihaochen-sudo.github.io/dam-deformation-lab/manual.pdf) · [可编辑说明源文件](docs/manual.json)

这是在浏览器内处理监测文件的静态应用。公开演示使用独立模拟数据，所选监测文件不上传服务器。

## 三个分析入口

| 入口 | 输入 | 功能 |
| --- | --- | --- |
| 单序列分析 | 单测点位移，日期可选 | 趋势周期、剩余序列AR、PCF/PACF、AIC/BIC、拟合与预测精度、方法对比、参数实验 |
| 环境因子解释 | 位移、水位、气温、雨量四类文件；雨量可选 | TS/HST/HTT/HTTR、岭回归、日期对齐、统计分量、删组、相关与响应曲线 |
| 引张线空间分析 | 一份含多个测点的位移工作簿 | 沿线插值、局部位移差、三维坝体示意、时空图与时间播放 |

单序列设定建模N、预测验证M、候选阶数P、周期T和滚动步长H。系数只用前N期估计。三种模式为滚动一步（全部M期）、多步滚动（共同起点）、固定起点递推；一次运行中系数固定。方法对比在相同目标上比较上一期值、仅趋势周期、趋势周期加AR。

环境页使用目标日期已观测环境量进行条件估计与留出检验。真实未来预测还需要未来环境预报或情景输入。水位A/B物理含义及雨量记录口径由使用者确认。方法详见[环境分析说明](docs/environment-analysis.md)。

三个页面右上角均可下载当前使用说明。图表可交互缩放、导出SVG/PNG，分析ZIP保留数值结果、配置和独立HTML报告。统计误差、条件区间和离群提示不自动转化为工程安全判断。

## 本地使用与验证

需要Node.js，服务端不存储监测文件。

```sh
node tools/serve.mjs
node tests/run.mjs
```

浏览器访问 http://127.0.0.1:4173 ，不要直接双击HTML。Excel/CSV/TSV读取依赖已随站点提供，无需外部CDN。

数值检查覆盖参数估计隔离、预测任务、数据导入、精度明细和图表渲染。浏览器检查另需Playwright Chromium，运行 `node tests/browser.mjs`。说明书构建使用ReportLab、Pillow、CairoSVG、pypdf及文泉驿字体；命令见GitHub Actions工作流。

## 目录与发布

- `dist/`：网页部署文件、计算核心、第三方资源与使用说明PDF。
- `docs/manual.json`：当前说明书内容；`tools/build_manual.py`生成PDF。
- `tests/`：使用已知数学例和模拟数据的公开检查。
- `native/`：独立保留的桌面计算参照文件，不受本次网页界面整理影响。

main保存源码，gh-pages根目录发布dist的内容。先通过数值、图表、浏览器和PDF检查，再同步dist；保留两分支现有历史。工作流会生成当前PDF、说明Markdown、模拟测试摘要与排版预览。

未实现多测点联合建模、空间形变反演、未来日期向导或云端档案。公开仓库只含程序与模拟数据。

## 引张线空间分析

[打开空间分析](https://zhihaochen-sudo.github.io/dam-deformation-lab/spatial.html)。默认模拟数据；真实文件本地读取。一条测线支持沿线位移和局部差异分析；整坝形状按明确的运动学假设扩展，尚未实现完整三维反演或多点未来预测。详见[空间方法与操作](docs/spatial-analysis.md)。
