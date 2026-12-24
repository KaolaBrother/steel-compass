# 部署指南

**[English](deployment.md) | [简体中文](deployment.zh-CN.md)**

钢铁罗盘是纯静态网站，没有后端、数据库和账号，进度存在玩家自己的浏览器里。只想在自己电脑上玩，
看[在本地运行](../README.zh-CN.md#在本地运行)就够了。

部署只能用于非商业用途，并须附上许可证条款，见 [LICENSE](../LICENSE)。

## 1. 生成网站文件夹

需要 git、Node.js 20.19 或更新版本和 npm。以下命令用于 macOS 或 Linux。

```sh
git clone https://github.com/KaolaBrother/steel-compass.git
cd steel-compass
(cd web && npm ci)
mkdir ../steel-compass-site
cp -R web slice ../steel-compass-site/
cd ../steel-compass-site
rm -rf web/.certs
mv web/node_modules web/lib
sed 's#node_modules/#lib/#g' ../steel-compass/web/index.html > web/index.html
echo '<!doctype html><meta http-equiv="refresh" content="0; url=web/">' > index.html
```

文件夹约 125 MB。`web/` 和 `slice/` 必须并排放，因为页面从 `../slice/` 加载模拟逻辑。把引擎从
`node_modules/` 移到 `lib/`，是因为有些托管平台会跳过名为 `node_modules` 的文件夹。

## 2. 先试一下

在 `steel-compass-site` 里运行：

```sh
python3 -m http.server 8000 --directory .
```

打开 <http://localhost:8000>，应该看到主菜单。

## 3. 放到网上

把 `steel-compass-site` 里的全部内容上传到任意静态托管，放在网站的子目录里也可以。

- **必须用 HTTPS。** 浏览器只在 HTTPS 页面和 `localhost` 上提供 WebGPU。
- **文件类型要对。** `.mjs` 须为 `text/javascript`，`.wasm` 须为 `application/wasm`。
- **留意平台限制：** 约 2200 个文件，最大的约 14 MB。

nginx 示例（请换成自己的域名和路径；这份配置没有实际运行过）：

```nginx
server {
    listen 443 ssl;
    server_name game.example.com;
    ssl_certificate     /etc/ssl/game.example.com.pem;
    ssl_certificate_key /etc/ssl/game.example.com.key;

    root /var/www/steel-compass-site;
    index index.html;

    location ~ \.mjs$  { types {} default_type text/javascript; }
    location ~ \.wasm$ { types {} default_type application/wasm; }
}
```

## 4. 更新和回退

拉取新版本，用另一个名字重新生成文件夹，试过之后再让网站指向它。旧文件夹留着，切回去就是回退。

## 打不开时

| 现象 | 原因 |
| --- | --- |
| 提示没有 WebGPU | 浏览器不支持，或页面不是 HTTPS |
| 空白页，控制台提到 “MIME type” | `.mjs` 或 `.wasm` 的文件类型不对 |
| `/slice/...` 报 404 | `slice/` 没有和 `web/` 并排上传 |
| `lib/@vrpai/...` 报 404 | 没有执行 `npm ci`，或平台丢掉了这个文件夹 |
| 直接双击文件后是空白页 | 页面必须经过网页服务器 |
