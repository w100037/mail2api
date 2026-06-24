# 🔧 故障排查指南

## 常见错误及解决方案

### ❌ Error: Client network socket disconnected before secure TLS connection was established

**原因**：IMAP TLS 连接失败，通常由以下原因引起：

1. **没有添加账号** - 服务启动后尝试轮询，但没有配置账号
2. **IMAP 服务器地址错误** - imap.2925mail.com 可能不正确
3. **网络连接问题** - 防火墙阻止 993 端口
4. **账号密码错误** - 认证失败导致连接中断

**解决方案**：

#### 方案 1：测试 IMAP 连接
```bash
node test-imap.js your-email@2925mail.com your-password
```

这会测试连接并显示详细信息。

#### 方案 2：检查 IMAP 服务器地址
确认 2925mail.com 的 IMAP 服务器地址。编辑 `.env`：

```env
# 尝试不同的服务器地址
IMAP_HOST=imap.2925mail.com   # 或
IMAP_HOST=mail.2925mail.com    # 或
IMAP_HOST=2925mail.com
```

#### 方案 3：检查网络连接
```bash
# 测试端口是否可达
Test-NetConnection -ComputerName imap.2925mail.com -Port 993
```

#### 方案 4：暂时禁用 TLS（不推荐）
编辑 `.env`（仅用于测试）：
```env
IMAP_TLS=false
IMAP_PORT=143
```

#### 方案 5：忽略网络错误
当前版本已优化，网络连接错误不会显示为 ERROR，而是 DEBUG 级别。

如果你还没有添加账号，这个错误可以忽略 - 添加账号后会自动消失。

---

### ❌ 服务无法启动

**症状**：运行 `npm start` 后服务立即退出

**检查清单**：
- [ ] 是否运行了 `npm install`
- [ ] `.env` 文件是否存在
- [ ] 端口 2925 是否被占用
- [ ] `data/` 和 `logs/` 目录是否可写

**解决方案**：
```bash
# 检查端口占用
netstat -ano | findstr :2925

# 如果被占用，修改 .env 中的 PORT
PORT=3000

# 确保目录存在
New-Item -ItemType Directory -Force -Path data, logs
```

---

### ❌ Web 界面打不开

**症状**：浏览器显示"无法访问此网站"

**解决方案**：

1. **确认服务运行**：
```powershell
Invoke-RestMethod http://localhost:2925/health
```

2. **检查端口**：
查看 `.env` 中的 `PORT` 值，确保访问正确的地址。

3. **查看日志**：
```powershell
Get-Content ./logs/combined.log -Tail 20
```

---

### ❌ 添加账号后无邮件

**症状**：账号添加成功，但邮件列表为空

**解决方案**：

1. **手动触发同步**：
   - 在 Web 界面点击"同步"按钮
   - 或使用 API：
   ```powershell
   Invoke-RestMethod -Uri "http://localhost:2925/api/accounts/1/sync" -Method Post
   ```

2. **检查账号状态**：
   - 确保账号为"启用"状态
   - 查看"最后同步"时间

3. **查看日志**：
   ```powershell
   Get-Content ./logs/combined.log | Select-String "sync"
   ```

4. **测试 IMAP 连接**：
   ```bash
   node test-imap.js your-email@2925mail.com your-password
   ```

---

### ❌ 邮件内容显示异常

**症状**：邮件详情中内容格式错乱

**原因**：部分复杂 HTML 邮件可能显示不完整

**解决方案**：
- 查看纯文本版本（body_text）
- 使用 API 获取原始 HTML 自行渲染
- 当前版本主要用于邮件预览，不适合复杂富文本

---

### ❌ 数据库错误

**症状**：`SQLITE_CONSTRAINT` 或其他数据库错误

**解决方案**：

1. **重建数据库**：
```powershell
# 备份旧数据库
Copy-Item ./data/emails.db ./data/emails.backup.db

# 删除并重启服务（会自动创建新数据库）
Remove-Item ./data/emails.db
```

2. **检查磁盘空间**：
```powershell
Get-PSDrive C | Select-Object Used,Free
```

---

### ❌ 轮询不工作

**症状**：5 分钟后没有自动同步新邮件

**检查清单**：
- [ ] 服务是否持续运行
- [ ] 账号是否启用
- [ ] 日志中是否有轮询记录

**解决方案**：

1. **查看轮询日志**：
```powershell
Get-Content ./logs/combined.log | Select-String "Polling"
```

2. **修改轮询间隔**（测试用）：
编辑 `.env`：
```env
POLL_INTERVAL=1  # 改为 1 分钟
```

3. **手动触发验证**：
在 Web 界面点击"同步"，如果成功说明轮询逻辑正常。

---

## 诊断工具

### 1. 健康检查
```bash
curl http://localhost:2925/health
```

### 2. 查看统计信息
```bash
curl http://localhost:2925/api/stats
```

### 3. IMAP 连接测试
```bash
node test-imap.js your-email@2925mail.com your-password
```

### 4. API 完整测试
```bash
node test-api.js
```

### 5. 查看实时日志
```powershell
Get-Content ./logs/combined.log -Wait -Tail 10
```

---

## 日志级别配置

编辑 `.env` 中的 `LOG_LEVEL`：

```env
LOG_LEVEL=debug   # 显示所有日志（调试用）
LOG_LEVEL=info    # 显示一般信息（默认）
LOG_LEVEL=warn    # 仅显示警告和错误
LOG_LEVEL=error   # 仅显示错误
```

重启服务后生效。

---

## 性能问题

### 邮件加载慢
- 减少单页显示数量（编辑 `public/app.js` 中的 `PAGE_SIZE`）
- 使用筛选器缩小范围
- 定期清理旧邮件

### 数据库变大
- 定期删除不需要的邮件
- 考虑导出归档后清空数据库

---

## 安全问题

### 密码泄露风险
当前版本密码明文存储在数据库中。生产环境建议：
- 使用加密存储（AES-256）
- 限制数据库文件访问权限
- 不对外暴露服务

### API 无认证
当前版本 API 无认证机制。如需外网访问：
- 添加 JWT 或 API Key 认证
- 使用反向代理限制访问 IP
- 启用 HTTPS

---

## 获取帮助

### 查看日志
```powershell
# 查看所有日志
Get-Content ./logs/combined.log

# 查看错误日志
Get-Content ./logs/error.log

# 实时监控
Get-Content ./logs/combined.log -Wait -Tail 20
```

### 检查服务状态
```powershell
# 检查进程
Get-Process -Name node

# 检查端口监听
netstat -ano | findstr :2925
```

### 重启服务
```powershell
# 停止服务（Ctrl+C 或）
Get-Process -Name node | Stop-Process -Force

# 重新启动
npm start
```

---

## 联系支持

如以上方案无法解决问题：

1. 收集以下信息：
   - 错误日志（`logs/error.log`）
   - 操作步骤
   - 系统环境（Node.js 版本、操作系统）

2. 检查相关文档：
   - `README.md` - 安装指南
   - `WEB_GUIDE.md` - Web 界面说明
   - `API_EXAMPLES.md` - API 文档

3. 使用诊断工具测试各个组件

---

## 预防措施

### 定期维护
- 每周检查日志
- 定期清理旧邮件
- 备份数据库文件

### 监控
- 设置磁盘空间告警
- 监控服务运行状态
- 关注错误日志

### 更新
- 定期更新依赖包：`npm update`
- 查看安全漏洞：`npm audit`
