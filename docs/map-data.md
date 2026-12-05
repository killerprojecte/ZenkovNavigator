# 黑水基地资料与验证口径

- 地形输入是用户提供的 `Map3D_Stage_Zenkov1_3.fbx`（SHA-256 `96da07afa88e0c48cb34ee7fba6a670202684763c4a879a6514bfb64ca2992c3`）。它确实含 01/02/03 三层和两条实验层空轨。原始 FBX 与参考站 JS、图标、贴图和三维网格均不入库。仓库包含独立实现和压缩后的功能路网，不含箱子数量和单箱记录。
- [参考地图](https://dukezzz.com/darkwater-tactical) 的点位文件 `research/darkwater-3.4.json`、空间分区 `research/darkwater-regions-3.4.json` 和 `research/darkwater-minimap-3.4.json` 用于核对 3.4.0 的房间、点位事实和高度。上游游戏数据修订 `c767f21763d0359890c0a7b9f24a6ec35347a48b`。点位从世界坐标转换到地图网格 `(-x, 1.5y, z)`，Blender 的同一网格为 `(100x, 100z, -100y)`。
- 烘焙每 1.6 个模型单位对低坡度表面采样；允许同高度及小梯度边，不跨楼层。如果两个面在 XY 投影重叠，高度仍独立；对角线需要两侧邻格均可达，不任意切角。网格是可视 FBX 的导航近似，不是官方碰撞网格。
- 区域选择使用原始区域名称和「可见容器是否存在」「是否有关联门禁」两个布尔值。没有绑定到有效区域的点位不用于捏造房间分类；可用卡与不可破坏门需用实际局内状态判断。
- 两个公开点位标记为「进入顶层专用梯厅」；0 秒与可从另一个入口离开依据用户描述。终结之役本身的点位信息为单向裂隙。专用梯厅中心在配置中另建参考落脚点，不代表精确进门位置。
- `scripts/transit.json` 带 `reference=true` 的连接是显式待实机核对候选，包括能源层上下段电梯配对、实验层部分内部换层、跨区落脚、空轨方向和顶层出口。空轨以 FBX 两条轨道的几何端点为参考，采用估算乘坐时间；不是实测。顶层出口走廊的撤离坐标不是参考站公布的精确撤离锚点。
- 重建：把三份资料分别下载为 `pois.json`、`regions.json`、`minimap.json` 到一个本地目录（不要提交原资料），导出用户自己的 FBX，然后从项目根目录执行：

```sh
blender -b -P scripts/extract-fbx.py -- /path/to/Map3D_Stage_Zenkov1_3.fbx /path/to/inputs
python3 scripts/build-darkwater.py /path/to/inputs public/data/darkwater.mapdata
npm test
```

校验收录 5 个不同的出生点、三层及可用高度、0 秒有向捷径、能源层开关、默认空轨规则、终局与庄园撤离限制。合成测试与本地浏览器交互测试不等于实际游戏内核对。
