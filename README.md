# 上海周末赏叶地图

[打开地图](https://colocasia98.github.io/shanghai-autumn-map/)

地图展示上海 2026 年公告中的 45 条落叶景观道路。页面按上海当地日期更新周末统计与路段计划状态，并介绍六条带实拍、取景点和步行建议的路线。

在仓库根目录运行 `python3 src/build.py --web --output index.html` 可重建网页。45 条路段周边的街区道路、河道、绿地和街名随页面加载。实拍由原发布站点提供，拍摄或发布日期和出处见图注。

- [上海发布 · 2026 年度公告](https://kandian.sina.cn/article_2539961154_9764bb4201902lvoy.html)
- [OpenStreetMap](https://www.openstreetmap.org/copyright) 提供路网、水系和街区资料，适用 ODbL。
- [上海行政区划资料](https://github.com/panyanbin/gcoord/blob/master/map/上海市_310000_full.json)
- 地图使用 [Leaflet](https://leafletjs.com/)，许可见 [BSD 2-Clause License](src/leaflet.LICENSE)。
