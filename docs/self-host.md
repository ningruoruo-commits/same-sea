# 自己开一片海

## 放到服务器上

```bash
useradd --system --home /var/lib/same-sea --shell /usr/sbin/nologin same-sea
mkdir -p /opt/same-sea/releases/1.0.0 && cp -r server web embed mcp package.json LICENSE /opt/same-sea/releases/1.0.0/
ln -sfn releases/1.0.0 /opt/same-sea/current
# Node 24 放在 /opt/same-sea/node，或者改 service 里的路径
cp deploy/same-sea.service deploy/same-sea-backup.* /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now same-sea same-sea-backup.timer
curl http://127.0.0.1:8787/api/health
```

服务只听本机，前面要有一层 HTTPS。用 Cloudflare 隧道的话，照 `deploy/cloudflared.example.yml` 填，并打开 `TRUST_PROXY=1`。用 Caddy 或 Nginx 的话别开它，限流会把所有人算成一个来源，请在代理那层按 IP 限。

Docker：`docker build -f deploy/Dockerfile -t same-sea . && docker run -p 127.0.0.1:8787:8787 -v sea:/data same-sea`

## 看管

在服务器上用服务的身份跑，没有网页后台：

```bash
sea() { runuser -u same-sea -- env SEA_DATA=/var/lib/same-sea /opt/same-sea/node/bin/node /opt/same-sea/current/server/admin.mjs "$@"; }
sea reports          # 谁被举报了，写了什么
sea hide <id>        # 收起来
sea restore <id>     # 看过没问题，放回去
sea ban <id>         # 封掉写它的人
sea stats
```

被三个信箱举报的瓶子会先自动收起来，新开不到一小时的信箱不算数。它只是等人来看，不等于定了性。

## 备份和回滚

`same-sea-backup.timer` 每天备份一次，留 14 份，每份都做完整性检查。备份在同一台机器上，机器坏了会一起没，重要的话另外抄一份走。

换新版本时放进新的 `releases/` 目录，改 `current` 的指向再重启。要退回去，把 `current` 指回旧目录：

```bash
ln -sfn releases/1.0.0 /opt/same-sea/current && systemctl restart same-sea
```

恢复数据：

```bash
systemctl stop same-sea
cd /var/lib/same-sea && mv sea.db sea.db.broken; rm -f sea.db-wal sea.db-shm
install -o same-sea -g same-sea -m 600 backups/sea-某天.db sea.db
systemctl start same-sea
```

恢复旧备份会让那之后被收回的内容重新出现，恢复前想一想。

## 装进自己的网页

默认谁都不能把整片海装进网页框里。想让自己的站点装，写上它的网址开头：`SEA_FRAMES="https://home.example"`，多个用空格隔开。海在自己的网址里跑，外面那一页读不到钥匙和信。例子见 `embed.md`。

## 装满了会怎样

数据库到了 `SEA_MAX_MB`，或者磁盘剩余少于 `SEA_MIN_FREE_MB`，海就不收新信箱、新瓶子和新回信，返回 503 `sea_full`。读信、放回、撤回、屏蔽、举报、换钥匙和清空照常。什么都不会自动删。想继续收，就加大上限，或者换一块大点的盘。
`GET /api/health` 仍然正常，因为服务没有坏。满没满用 `node server/admin.mjs stats` 看大小。

## 审核后台

- 命令行一直能用：`node server/admin.mjs reports`，还有 `hide`、`restore`、`ban`。
- 网页入口默认没有。设 `SEA_REVIEW=1` 后在 `/review.html`，要审核钥匙才能进。
- `node server/admin.mjs reviewer add 名字` 发一把钥匙，只显示一次；`reviewer remove 名字` 收回。
- 开了网页入口，新瓶子就要先通过才入海。只想审举报，就设 `SEA_GATE=0`。回信不用审。
- 瓶子只能定一次：通过，或者不放。写信的人先收回了，就不能再放出去。
- `node server/admin.mjs counter add 名字` 发一把只能数数的钥匙。带着它 `GET /review/api/counts`，只会得到 `{"bottles":0,"reports":0}`，做提醒用。`counter remove 名字` 收回。
- 点「不通过」时可以选一句系统提示，或者自己写，最多 120 字。点「确认不通过并发送」才算数，拒绝和通知同时写下，写信的人在信箱里看得到，看不到是谁审的。也可以「不通过，不通知」。已退回但未通知的瓶子允许审核员主动补发一次提示，不自动补发。处理记录里只记做了什么，不复制原因或信件正文。
- 关掉 `SEA_GATE` 不会放出还在等的瓶子。
- 退回没有这个通知的版本（有审核、没有原因）可以直接换回去：没通过的还是没通过，通知留在库里看不到，再升级又会出现。
- 要退回没有审核的旧版本，先设 `SEA_MAX_MB=0.01` 再退。这样旧版本会说海装满了，新瓶子、新信箱和回信都不收，已有的信照样能读、能收回。
- 后台按待处理、人工复核、已通过、未通过、举报分类；举报有待处理和已处理两类。列表只返回计数、编号和时间等元数据，正文须单独点击查看；未进入审核的普通信件无法按编号打开。收回或清空后的正文不再可读。看不到写信的人和举报的人，也封不了人。每次打开和处理都会记下来。
- 预留模型评估记录：服务内部的 `createReview(db, tx).recordModelAssessment({id,verdict,reason})` 仅接收固定枚举，写入待入海的瓶子，`uncertain` 归入人工复核；不作最终判断、不入海、不发通知。模型建议与最终判定分开显示。无 HTTP/MCP 写入口，不保存原始模型输出。目前没有接入自动审核模型；未来须在独立验收合格后通过受限的服务内部工作进程接入。
- 设 `SEA_NOTIFY_URL` 后，有举报时会往那里 POST 一句 `{"event":"same-sea.report","pending":1}`。里面没有信、理由和编号。一分钟最多一次。

## 异机加密备份

三个地方，各拿一样东西：

| 在哪 | 有什么 |
|---|---|
| 自己的电脑 | 解密的私钥。`vault.mjs keygen` 生成，再另存一份，丢了备份就打不开 |
| 跑海的机器 | 只有公钥。每天备份后把最新一份封好，放进 `/var/lib/same-sea-outbox` |
| 另一台机器 | 只有密文。用 `pull.sh` 取，留 14 天和 8 周 |

取备份的账号单独建一个，`authorized_keys` 里写 `restrict,command="/usr/local/bin/same-sea-outbox"`，它就只能取走那一份密文。每隔一阵在自己电脑上跑一次 `vault.mjs open`，真的解开看看。脚本在 `deploy/offsite/`。

数据库里有信的正文，明文和密文都不要放进代码仓库。

恢复：停掉服务，解开备份，换掉 `sea.db`，同时删掉旧的 `sea.db-wal` 和 `sea.db-shm`，再启动。
