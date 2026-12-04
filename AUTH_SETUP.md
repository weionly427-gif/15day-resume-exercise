# 账号同步部署

站点使用 Supabase Auth 管理密码与会话，使用 Postgres 的行级权限规则（RLS）按用户隔离学习进度。网页上的用户名会被规范化并哈希成内部登录标识；页面和进度表都不存密码。纯用户名注册没有找回邮箱，忘记密码后无法自助找回。

## 新建 Supabase 项目

1. 在 [Supabase](https://supabase.com/dashboard) 新建项目。区域尽量选离主要用户较近的节点。
2. 在 **Authentication → Providers → Email** 开启 Email provider 与新用户注册，关闭 **Confirm email**。本站使用内部生成的保留域名邮箱标识，不会向它发验证邮件。
3. 在 **SQL Editor** 执行 [supabase/schema.sql](supabase/schema.sql) 的全部内容，创建进度表及按 auth.uid() 限制的 RLS 策略。
4. 在 **Project Settings → API** 找到 Project URL 和 publishable/anon key，填入 [config.js](config.js)。这两个值会公开给网页访问者。**不要**放入数据库密码、service_role/secret key 或真实用户密码。
5. 将更新后的站点部署到 GitHub Pages。项目未配置前，当前主页继续使用浏览器本地进度；启用云同步后必须先登录，旧进度仅能从明确的“导入此设备旧进度”按钮导入。

## 上线核验

用电脑与手机（或两个独立浏览器）完成以下检查：

1. 注册账号 A，在电脑上完成 Day 1 一项任务，等状态显示“已同步”，在手机用 A 登录，确认该任务和复盘内容出现。
2. 注册账号 B，确认看不到 A 的任务与复盘；在 B 下完成另一项任务，返回 A 确认 B 的内容不可见。
3. 在 Supabase SQL Editor 检查 learning_progress 已启用 RLS，并用两个用户的登录会话分别尝试读取、写入另一用户的 user_id。预期读取为空、写入被拒绝。仅靠浏览器界面检查不足以证明权限隔离。
4. 验证退出后页面要求登录，重新登录原账号能恢复进度；断网时显示“待同步/离线”，恢复网络后显示“已同步”。

如果 Supabase 拒绝内部的 @users.invalid 标识，应先停止开放注册并调整账号映射方案，重新验证两个账号的隔离和跨设备同步。

同一账号的同一项内容若在两台设备同时改动，较晚到达服务器的值会覆盖较早的值。等待“已同步”再切换设备。
