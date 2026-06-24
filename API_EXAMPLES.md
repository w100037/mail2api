# API 测试示例

## 基础测试

### 1. 健康检查
curl http://localhost:3000/health

### 2. 添加邮箱账号
curl -X POST http://localhost:3000/api/accounts \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"your-email@2925mail.com\",\"password\":\"your-password\"}"

### 3. 查看所有账号
curl http://localhost:3000/api/accounts

### 4. 手动触发同步
curl -X POST http://localhost:3000/api/accounts/1/sync

### 5. 查询邮件列表
curl "http://localhost:3000/api/emails?limit=10"

### 6. 查询未读邮件
curl "http://localhost:3000/api/emails?is_read=false"

### 7. 按发件人筛选
curl "http://localhost:3000/api/emails?from=example.com"

### 8. 查看统计信息
curl http://localhost:3000/api/stats

### 9. 标记邮件为已读
curl -X PATCH http://localhost:3000/api/emails/1/read \
  -H "Content-Type: application/json" \
  -d "{\"is_read\":true}"

### 10. 停用账号
curl -X PATCH http://localhost:3000/api/accounts/1/toggle \
  -H "Content-Type: application/json" \
  -d "{\"enabled\":false}"

### 11. 删除邮件
curl -X DELETE http://localhost:3000/api/emails/1

### 12. 删除账号
curl -X DELETE http://localhost:3000/api/accounts/1
