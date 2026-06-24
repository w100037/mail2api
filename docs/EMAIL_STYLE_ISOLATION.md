# 邮件样式隔离方案

## 实现概述

本系统实现了完整的邮件内容样式隔离，确保邮件正文中的CSS样式不会污染外部页面布局。

## 核心技术方案

### 1. iframe 沙箱隔离

**实现位置:** `public/app.js` → `renderEmailBodyInSandbox()`

**隔离机制:**
- 使用 `<iframe sandbox="allow-same-origin">` 创建隔离环境
- 通过 `srcdoc` 属性注入完整的HTML文档（避免跨域问题）
- iframe内部拥有独立的DOM树和CSS作用域
- 禁止脚本执行（sandbox属性默认禁止脚本）

**关键代码:**
```javascript
const iframe = document.createElement('iframe');
iframe.setAttribute('sandbox', 'allow-same-origin');
iframe.srcdoc = iframeContent; // 注入完整HTML文档
```

### 2. HTML 净化预处理

**实现位置:** `public/app.js` → `sanitizeEmailHtml()`

**净化步骤:**

#### 2.1 移除危险标签
```javascript
const dangerousTags = ['script', 'iframe', 'object', 'embed', 'link', 'base', 'meta'];
```
- 移除所有可执行脚本的标签
- 防止嵌套iframe导致的递归加载
- 移除外部资源引用（link/base/meta）

#### 2.2 移除事件处理器
```javascript
Array.from(el.attributes).forEach(attr => {
    if (attr.name.startsWith('on')) {
        el.removeAttribute(attr.name);
    }
});
```
- 移除所有 `onclick`、`onerror` 等事件属性
- 防止内联JavaScript执行

#### 2.3 样式重写规则

**内联样式处理:**
```javascript
const sanitizedStyle = style
    .replace(/position\s*:\s*(fixed|absolute)/gi, 'position: relative')
    .replace(/!important/gi, '');
```
- 将 `position: fixed/absolute` 转换为 `relative`（防止溢出容器）
- 移除所有 `!important` 声明（防止覆盖沙箱样式）

**`<style>` 标签处理:**
```javascript
css = css.replace(/(\s|^)(body|html|\*)\s*\{/gi, '.email-sandbox-root {');
css = css.replace(/!important/gi, '');
css = css.replace(/position\s*:\s*fixed/gi, 'position: relative');
```
- 将全局选择器（`body`/`html`/`*`）重写为 `.email-sandbox-root`
- 移除 `!important` 和 `fixed` 定位

#### 2.4 响应式处理

**图片自适应:**
```javascript
img.setAttribute('style', style + '; max-width: 100%; height: auto;');
```

**表格自适应:**
```javascript
table.setAttribute('style', style + '; max-width: 100%; table-layout: auto;');
```

### 3. iframe 内部样式复位

**实现位置:** iframe 的 `<style>` 标签

**复位策略:**

#### 3.1 全局CSS Reset
```css
* {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
}
```
- 消除浏览器默认样式
- 防止继承外部页面样式

#### 3.2 根容器样式
```css
.email-sandbox-root {
    padding: 1rem;
    word-wrap: break-word;
    overflow-wrap: break-word;
    max-width: 100%;
}
```
- 设置默认内边距和文本换行
- 限制最大宽度防止溢出

#### 3.3 防溢出保护
```css
.email-sandbox-root * {
    max-width: 100%;
    word-wrap: break-word;
}

.email-sandbox-root [style*="position: absolute"],
.email-sandbox-root [style*="position: fixed"] {
    position: relative !important;
}
```
- 所有子元素限制最大宽度
- 强制重写绝对/固定定位

### 4. 自动高度调整

**实现位置:** `renderEmailBodyInSandbox()` → `load` 事件监听器

```javascript
iframe.addEventListener('load', () => {
    const height = iframeDoc.body.scrollHeight;
    const adjustedHeight = Math.min(Math.max(height + 40, 400), 800);
    iframe.style.height = adjustedHeight + 'px';
});
```

**高度策略:**
- 最小高度: 400px
- 最大高度: 800px（超出显示滚动条）
- 动态计算实际内容高度

## 安全性保证

### 1. XSS 防护
- 移除所有 `<script>` 标签
- 移除所有 `on*` 事件处理器
- iframe 禁止脚本执行（`sandbox` 属性）

### 2. 样式注入防护
- 重写全局CSS选择器
- 移除 `!important` 声明
- 限制 `position: fixed/absolute`

### 3. 点击劫持防护
- 移除嵌套 `<iframe>` 标签
- 禁止 `<object>` 和 `<embed>` 标签

## 测试场景

### 场景1: 恶意CSS样式
**输入邮件:**
```html
<style>
    body { background: red !important; }
    * { font-size: 50px !important; }
</style>
```

**预期结果:** 
- 外部页面样式不受影响
- 邮件内容正常显示（样式被重写为 `.email-sandbox-root`）

### 场景2: 固定定位元素
**输入邮件:**
```html
<div style="position: fixed; top: 0; left: 0; z-index: 9999;">
    覆盖整个页面
</div>
```

**预期结果:**
- 元素被限制在 iframe 内
- `position: fixed` 被改写为 `relative`

### 场景3: 超大图片
**输入邮件:**
```html
<img src="large-image.jpg" width="5000" height="3000">
```

**预期结果:**
- 图片自动缩放为容器宽度
- 保持宽高比
- 不会撑破页面布局

### 场景4: XSS攻击
**输入邮件:**
```html
<img src=x onerror="alert('XSS')">
<a href="javascript:alert('XSS')">点击</a>
```

**预期结果:**
- `onerror` 属性被移除
- JavaScript 伪协议无法执行（iframe 禁止脚本）

## 性能考虑

### 优势
- iframe 是浏览器原生隔离机制，性能开销低
- 每次只渲染一封邮件，不会累积内存占用

### 优化
- 关闭邮件详情时，iframe 自动销毁释放内存
- HTML 净化仅在显示时执行一次

## 浏览器兼容性

- **Chrome/Edge:** 完全支持
- **Firefox:** 完全支持
- **Safari:** 完全支持（iOS 10+）
- **IE11:** 支持（需 polyfill `Array.from`）

## 已知限制

1. **外部资源加载**
   - 邮件中的外部图片/CSS仍会加载
   - 可能导致隐私泄露（追踪像素）
   - 未来可通过代理服务器解决

2. **复杂交互**
   - 邮件内的表单、按钮等交互无法正常工作
   - 符合邮件查看器的安全设计原则

3. **打印支持**
   - iframe 内容在某些浏览器中打印可能不完整
   - 可通过提取 iframe 内容到新窗口打印解决

## 未来增强方向

1. **Shadow DOM 替代方案**
   - 使用 Web Components 的 Shadow DOM
   - 更轻量，但需要额外处理样式隔离

2. **内容安全策略 (CSP)**
   - 在 iframe 中添加 CSP meta 标签
   - 进一步限制内联脚本和外部资源

3. **图片代理**
   - 通过后端代理所有外部图片
   - 防止邮件发送者追踪阅读状态

4. **可选的纯文本模式**
   - 对于安全敏感用户，提供纯文本查看选项
   - 完全禁用HTML渲染
