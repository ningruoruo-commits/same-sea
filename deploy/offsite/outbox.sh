#!/bin/sh
# 取备份的账号登录后只会执行这一句。对方带什么命令来都不看。
exec cat /var/lib/same-sea-outbox/latest.sea
