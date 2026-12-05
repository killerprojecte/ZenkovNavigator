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

- **网页 / 手机**：生产版静态托管 `dist/`，用 HTTPS 或 localhost 安装 PWA；首次安装缓存完成后可离线。鼠标左拖旋转、右拖平移；触屏单指拖动旋转，可切换单指平移；双指同时平移、捏合缩放，轻点仍然选区。可缩放，并在 0°–78° 之间改变俯视倾角。能源层和实验层可以剖切隐藏高处遮挡。
- **桌面**：安装 [Tauri 先决条件](https://v2.tauri.app/start/prerequisites/)，运行 `npm run tauri -- dev` 或 `npm run tauri -- build`。桌面壳提供置顶地图小窗，网页是普通独立弹窗。小窗跟随确认后的所在楼层，自动取景本段路线和目标；庄园上、下段不叠画，支持手动预览。从主窗口可收起小窗，退出主窗口时也会一并关闭。
- **原生手机**：共用 Tauri/Rust 入口和触屏前端。在装好 Android SDK/NDK 或 Xcode 后运行 `npm run tauri -- android init` / `npm run tauri -- ios init`，再 `android dev` / `ios dev`。本版本不提供签名移动安装包。手机网页可单独使用。

## 网页发布

`main` 每次推送都会运行 **Publish Web**。单测、构建和浏览器回归通过后，同一份 `dist/` 会并行发布到 GitHub Pages 和 EdgeOne Pages（`zzznav` 生产环境）。也可以从 Actions 手动重跑；其他分支不会发布到线上。

- **GitHub Pages**：在 **Settings → Pages → Source** 选择 **GitHub Actions**。
- **EdgeOne Pages**：从仓库的 Actions secret `EDGEONE_API_TOKEN` 读取部署令牌，只在 EdgeOne 发布步骤使用。

构建产物使用相对路径，同时支持 GitHub Pages 的 `/ZenkovNavigator/` 子路径和 EdgeOne 的站点根路径，不需要分别构建，也不提交 `dist/`。

## 局内流程

1. 选全部区域，或在立体地图上点房间地面或图标直接选区。不需要知道区域名称；有箱和卡房用不同图标区分。从 56 个命名区域细分出 113 个可单独选择的立体空间；顶层仍按全图或所有有箱区域自动选目标。
2. 选是否上顶层。有顶层时锁定顶层撤离；不上顶层时可选终局（终结之役）或怪物撤离（供电中心）；奇遇撤离不参与导航。
3. 在能源层地图上点 1–5 号出生点，点击开始导航。本局保存在本机。浏览其他楼层不会改位置；「更新所在位置」或完成当前交通步骤后才会重新规划。
4. 按顺序确认电闸、交通、探索和撤离。能源层电闸是必须达成的条件，不是额外强制固定顺序；已经经过/确认时不要求再回去。

## 路网精度

- 使用 FBX 的地面/空轨与参考地图的建筑网格，保留真实高度和遮挡，并用建筑墙面约束路网。坐标换算、点位校准和数据许可边界见 [数据与导航说明](docs/map-data.md)。
- 顶层专用梯厅在路线算法中无移动代价；两入口允许经梯厅折返到另一入口。优先从所在平台步行进入传送门；普通电梯有非零权重。终结之役裂隙是不可逆路线终点，与传送梯厅不同。空轨用独立交通权重，不按轨道长度计算，默认只考虑上部空轨。
- 单段采用 Dijkstra，按步行长度、交通类别和换乘次数择路。自选不超过五个区域时会搜索区域顺序和末段撤离；全图按可达网络代价逐个规划，不宣称全图扫荡为数学全局最优。界面不估算或显示完成时间。
- 参考站没有公布完整落点配对、全部门禁状态。庄园入口和撤离点已按用户标图配准到 FBX。参考连接在路线中标明；可关闭参考连接，仅规划有足够资料的路段。没有可达撤离时不会把候选标成已确认。

组件取自 [shadcn/ui 官方 Radix registry](https://ui.shadcn.com/docs/components/radix/)，网页和小窗统一用 Neutral 黑白灰主题。设计流程来自 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 的固定修订；[设计规则](design-system/zenkovnavigator/IMPLEMENTATION.md) 与可复现命令在仓库里。地图参考 [DUKE 黑水基地立体地图](https://dukezzz.com/darkwater-tactical)。
