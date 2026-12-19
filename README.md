# Afterlight · Piscine des Ormes

https://github.com/user-attachments/assets/17dfe5ea-a86b-481e-9109-4168d6de0460

[English](#english) | [中文](#中文)

## English

An explorable WebGL scene of an abandoned swimming pool (three.js r185 + Vite). This project is a recreation based on the official OpenAI article:

> [Building a photorealistic browser game with GPT-6.3 Astra](https://developers.openai.com/blog/building-afterlight-with-astra) by Thomas Ricouard, OpenAI Developers Blog, 2026-12-13.
>
> Original showcase: [developers.openai.com/showcase/afterlight](https://developers.openai.com/showcase/afterlight)

The video above is a layered breakdown. It starts from a clay blockout and adds geometry layer by layer. Then it stacks albedo, sunlight, baked sky light, GI, surface detail, specular, volumetric light, dust, bloom, reflections and lens effects. It ends with a walkthrough of the scene and a flashlight walk into a dark room.

### Run

```
npm install
npm run dev      # http://localhost:8086/
npm run build    # outputs to dist/
```

Controls: WASD to walk, mouse to look, Shift to run, C to crouch, F for the flashlight, Esc to pause or open settings. Add `?qa` to the URL to expose the `window.afterlight` debug API.

### Layout

| Path | Contents |
|---|---|
| `src/main.js` | Boot, render pipeline, shaders, walk controller, sound |
| `src/scene/pool.js` | Pool hall, roof, gallery, courtyard |
| `src/scene/wing.js` | Foyer, locker rooms, showers, infirmary, filtration room |
| `src/scene/debris.js` | Room clutter, collapsed rubble, demolition yard |
| `src/workers/scree.worker.js` | Rubble instance generation |
| `public/` | Textures, baked lighting and other runtime assets |
| `showcase/` | Offline render scripts and output for the breakdown video (`showcase/out/`); see `showcase/README.md` |

The 1080p master `showcase/out/afterlight_breakdown.mp4` is stored with Git LFS. Install git-lfs before cloning.

## 中文

可漫游的废弃泳池 WebGL 场景（three.js r185 + Vite）。本项目根据 OpenAI 官方文章复刻：

> [Building a photorealistic browser game with GPT-6.3 Astra](https://developers.openai.com/blog/building-afterlight-with-astra) — Thomas Ricouard，OpenAI Developers Blog，2026-12-13
>
> 原作展示页：[developers.openai.com/showcase/afterlight](https://developers.openai.com/showcase/afterlight)

上面的视频是分层拆解展示：从白盒开始逐层加几何，再依次叠加颜色、阳光、烘焙天光、GI、表面细节、高光、体积光、尘埃、Bloom、反射和镜头效果，最后进入场景漫游，并打开手电走进暗房间。

### 运行

```
npm install
npm run dev      # http://localhost:8086/
npm run build    # 输出到 dist/
```

操作：WASD 行走，鼠标看，Shift 加速，C 下蹲，F 手电，Esc 暂停/设置。URL 加 `?qa` 暴露 `window.afterlight` 调试接口。

### 目录

| 路径 | 内容 |
|---|---|
| `src/main.js` | 启动、渲染管线、着色器、行走控制、声音 |
| `src/scene/pool.js` | 泳池大厅、屋顶、回廊、庭院等 |
| `src/scene/wing.js` | 门厅、更衣室、淋浴间、医务室、滤水机房 |
| `src/scene/debris.js` | 各房间杂物、坍塌碎石、拆迁场 |
| `src/workers/scree.worker.js` | 碎石实例生成 |
| `public/` | 贴图、烘焙光照等运行时资源 |
| `showcase/` | 分层拆解展示视频的离线渲染脚本与成片（`showcase/out/`），见 `showcase/README.md` |

1080p 成片 `showcase/out/afterlight_breakdown.mp4` 用 Git LFS 存储，克隆前请先安装 git-lfs。
