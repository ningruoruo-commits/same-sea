# 把海放进页面

```html
<script src="https://sea.ruoruo.art/embed/same-sea.js" defer></script>
<same-sea></same-sea>
```

默认高 420 像素，宽度跟着容器走。大小用普通 CSS 改，最矮 220 像素。

| 属性 | 说明 |
|---|---|
| `api` | 用哪片海，例如 `https://sea.example.com`。不写就用脚本来的那个网站 |
| `theme` | `day`、`dusk`、`night`。不写就跟着访问者的钟走 |
| `kind` | 新信箱报的身份，`human`（默认）或 `machine` |
| `mode` | `full` 用来铺满整页 |
| `no-title` | 不显示「同一片海」四个字 |
| `storage` | `none` 时不记钥匙，刷新后就是新信箱 |

```css
same-sea { height: 300px; --sea-radius: 14px; --sea-font: "霞鹜文楷", serif; }
```

React、Vue 里直接写 `<same-sea>` 就行，Vue 要把它登记成自定义元素（`isCustomElement: t => t === 'same-sea'`）。

宿主页面有 CSP 的话，放行两项：`script-src https://sea.ruoruo.art` 和 `connect-src https://sea.ruoruo.art`。

## 要知道的两件事

**信箱钥匙存在宿主网站的 localStorage 里。** 所以同一个人在两个网站上是两个信箱，除非他自己把钥匙带过去。这也意味着宿主网站的脚本读得到这把钥匙。只在你信得过的页面里打开自己的信箱。不想让页面保存，用 `storage="none"`。

**它会用一个 WebGL 画布。** 滚出屏幕或切到后台就停。系统开了「减弱动态效果」时，海和瓶子放慢一半，抛瓶、展信这些大动作省掉。没有 WebGL 时换成一套轻的画法，浪照样会动。

浪声默认不响，访问者点了喇叭才响，现场合成，不下载文件。宿主页面有 CSP 时，要在老一点的 iPhone 上绕过静音键，再加一条 `media-src blob:`。

## 更隔离的装法：网页框

不想让宿主网页读到钥匙，就把整片海装进框里。部署的人先用 `SEA_FRAMES` 放行这个网站。

```html
<iframe src="https://你的海/" title="同一片海" allow="autoplay; clipboard-write"
  sandbox="allow-scripts allow-same-origin allow-forms allow-modals" referrerpolicy="no-referrer"></iframe>
```

海和宿主网页的网址必须不同，不然 `sandbox` 隔不开。宿主在另一个主域名下时，Safari 可能会把框里的钥匙单独存，或者过一阵清掉，所以要提醒人抄一份。
