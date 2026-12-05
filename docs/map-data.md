# 黑水基地地图：几何、选区和路线
- **底图。** 地面和空轨来自用户提供的 `Map3D_Stage_Zenkov1_3.fbx`（SHA-256 `96da07afa88e0c48cb34ee7fba6a670202684763c4a879a6514bfb64ca2992c3`）。FBX 没有建筑网格；[DUKE 黑水基地](https://dukezzz.com/darkwater-tactical) 的三层 floor JSON 提供了匹配坐标的 `3dmap_default_Building` 网格。两方地面顶点对照时，99% 的点到原模型约在 1 个单位内；这不是用建筑外接框重造底图。网页只打包合并后的按需渲染数据，不引入站点脚本。
- **标记。** 从参考站 `map-symbols.js` 提取卡房、通常撤离、奇遇撤离和终结之役四张原始 PNG，不运行站点 JS。卡房按明确门点去重，底层只有 2 号仓库与 2 号检修室，图标固定在刷卡器的平面位置和当地地面高度，点击仍选中对应房间。游戏、模型和图标权利归原权利人所有。
- **选区。** 56 个游戏命名上级区域只是约束，不是点选框。对每个 1.6 单位的可走采样点按其高度、区域约束、实墙阻断和走廊狭口分配到互斥子区；这版有 82 个空间（31/35/16）。划分为几何推导，不表示游戏有 81 个官方命名房间。相邻房间和重叠高度各自可选。WebGL 点选按遮挡深度命中同一空间，高处覆盖可用高度剖切隐藏。默认没有常驻边框；已选地面浅色高亮。只保留有箱与卡房状态，没有单箱点位、数量。
- **导航。** 走边保留原高度。实际墙面拦截近地身体线段，检测到的墙和切角不允许走；在相同采样网格上比上一版少 96 条穿墙/错误切角边。电梯和传送按独立连接处理，不能在地图上显示成穿墙步行直线。步行线以立体深度渲染；小窗仅用低对比虚线提示被遮挡的走段。近似连接需要更大的代价才会优先使用，单向进入且无法去撤离点的候选房间不优先绕进去。
- **实测边界。** 用的是地图墙面，并非游戏的完整碰撞和动态门禁数据。装饰、临时障碍、未标的通道仍可能与实机不同。按玩家截图统一庄园朝向；入口环廊正面不连通，必须绕到后侧，再从通道进入相邻区。庄园花园侧向近高程走边也已切断；正面铁门的刷卡连边靠公开门点与截图推导。主机区下行落点由玩家标图配准到 `(-8,1669.07,-52.8)`，上段上车点和回程仍是待核参考。原截图和原始 FBX 不提交。
- **性能。** 模型按可见地图段静态绘制，按设备像素比提供抗锯齿绘制；点选用独立的单像素目标，图标和模型共用投影。相机变化后按需更新，没有常驻动画循环；路线在 Worker 计算，Worker 不接收渲染网格。没有 WebGL 时用静态软件投影，边缘遮挡点选精度不及 WebGL。

## 重建
将 [参考站](https://dukezzz.com/darkwater-tactical) 的三个 `research/darkwater-{3.4,regions-3.4,minimap-3.4}.json` 分别保存为 `pois.json`、`regions.json`、`minimap.json`；将三个 `assets/darkwater-tactical/floor-N.json` 保存为 `ref-floor-N.json`，另保存 `map-symbols.js`。不提交输入原文件。建筑源 SHA-256：
- 1F `ef7ae874c28d0251d6677cdcaf6fa20fd63317b5dca68e0fa4116dd6a47533c6`
- 2F `38647021b21719336b1dcec455a6b42e5b8e678321967e19866e7b1898be636c`
- 3F `0509c15ad829fca1fdfb042c72e40b9808773cd12d18689726951dad1858dc23`

```sh
blender -b -P scripts/extract-fbx.py -- /path/to/Map3D_Stage_Zenkov1_3.fbx /path/to/inputs
python3 scripts/build-darkwater.py /path/to/inputs public/data/darkwater.mapdata
python3 scripts/extract-markers.py /path/to/inputs/map-symbols.js public/markers
npm test
```
