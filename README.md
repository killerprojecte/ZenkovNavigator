# Zenkov Navigator

《绝区零》黑水基地非官方局内导航。React + shadcn 组件、Vite、Tauri 2。没有在线服务依赖，不接入游戏进程、不读存档、不修改游戏。

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

- **网页 / 手机**：生产版静态托管 `dist/`，用 HTTPS 或 localhost 安装 PWA；首次安装缓存完成后可离线。触屏可拖地图，用按钮缩放、滑杆旋转和倾斜。
- **桌面**：安装 [Tauri 先决条件](https://v2.tauri.app/start/prerequisites/)，运行 `npm run tauri -- dev` 或 `npm run tauri -- build`。桌面壳提供置顶路线小窗，网页是普通独立弹窗，置顶由操作系统控制。
- **原生手机**：共用 Tauri/Rust 入口和触屏前端。在装好 Android SDK/NDK 或 Xcode 后运行 `npm run tauri -- android init` / `npm run tauri -- ios init`，再 `android dev` / `ios dev`。本版本不提供签名移动安装包。手机网页可单独使用。

## 局内流程

1. 选全图或自选区域。地图包含三层 56 个带名称、编号和高度的区域。下两层可以按「有箱」「门禁」筛选，不显示箱子数量；顶层只能选全图或所有有箱区域。
2. 选是否上顶层。有顶层时锁定顶层撤离；不上顶层时可选终局或怪物/奇遇撤离。
3. 选五个出生点之一后开始。本局保存在本机。浏览其他楼层不会改位置；「我已到达」加选择实际落点才会重新规划。
4. 按顺序确认电闸、交通、探索和撤离。能源层电闸是必须达成的条件，不是额外强制固定顺序；已经经过/确认时不要求再回去。

## 路网精度

- 由三层 FBX 的地面网格生成导航采样，保留每层内部不同高度；平面重叠不会自动穿层。坐标换算、点位校准和数据许可边界见 [数据与导航说明](docs/map-data.md)。
- 顶层专用梯厅传送 0 秒；两入口允许经梯厅折返到另一入口。终结之役裂隙是不可逆路线终点，与传送梯厅不同。空轨按乘坐时间计算，默认只考虑上部空轨。
- 单段采用 Dijkstra，以预计秒数最少为优先，同耗时再少换乘。自选不超过五个区域时会搜索区域顺序和末段撤离；全图按真实连通时间逐个规划，不宣称全图扫荡为数学全局最优。路线仅估计移动时间，不计战斗、开箱、门禁操作和局内动态陷阱。
- 参考站没有公布完整落点配对、全部门禁状态。庄园入口和撤离点已按用户标图配准到 FBX。参考连接在路线中标明；可关闭参考连接，仅规划有足够资料的路段。没有可达撤离时不会把候选标成已确认。

设计来自 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 的固定修订；[设计系统](design-system/zenkovnavigator/MASTER.md) 与可复现命令在仓库里。地图参考 [DUKE 黑水基地立体地图](https://dukezzz.com/darkwater-tactical)。
