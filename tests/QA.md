# 当前网页验证

当前网站有单序列分析、环境因子解释与引张线空间分析三个入口。计算核心保持不变；界面没有计算方法选择器。

运行 `node tests/run.mjs` 检查数值、数据导入、序列范围、精度明细和SVG输出。运行 `node tests/browser.mjs` 检查两个页面、三种预测模式、精度表、完整ZIP、PDF下载及窄屏入口。

使用 `node tools/manual_figures.mjs`、`python tools/build_manual.py` 生成当前说明书。构建验证页数、文本、必要术语与数值；Poppler渲染全部页面，生成可视化预览。公开测试只使用模拟数据。

`docs/test-results.json` 为本次模拟结果，`docs/manual-preview.png` 为PDF排版预览。GitHub Actions提供每项检查的实际输出。

新增19项空间数值与几何检查，以及模拟Excel的网页导入、播放、两个场景模式、高程规则、参考日、ZIP和窄屏检查。真实课程工作簿只在本地验证。
