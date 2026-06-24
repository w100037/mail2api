const API_BASE = 'http://localhost:2925';
let currentPage = 1;
const PAGE_SIZE = 20;
let connectionTestPassed = false;

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    loadStats();
    loadAccounts();
    setupTabs();
    setupFormValidation();
});

// 标签页切换
function setupTabs() {
    const tabs = document.querySelectorAll('.tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const target = tab.dataset.tab;

            // 更新标签状态
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            // 更新内容显示
            document.querySelectorAll('.tab-content').forEach(content => {
                content.classList.remove('active');
            });
            document.getElementById(`${target}-content`).classList.add('active');

            // 加载对应数据
            if (target === 'emails') {
                loadEmails();
            }
        });
    });
}

// 表单验证设置
function setupFormValidation() {
    const form = document.getElementById('addAccountForm');

    // 实时验证
    form.querySelectorAll('input, select').forEach(input => {
        input.addEventListener('blur', () => {
            validateField(input);
        });

        input.addEventListener('input', () => {
            // 清除错误状态
            input.classList.remove('error');
            const errorId = 'error' + input.id.replace('newAccount', '');
            const errorEl = document.getElementById(errorId);
            if (errorEl) {
                errorEl.classList.remove('show');
            }

            // 如果是关键IMAP参数，检测修改并重置测试状态
            const keyFields = ['Host', 'Port', 'Security', 'Username', 'Password'];
            const fieldName = input.id.replace('newAccount', '');
            if (keyFields.includes(fieldName) && connectionTestPassed) {
                resetConnectionTestState();
            }
        });
    });
}

function resetConnectionTestState() {
    connectionTestPassed = false;
    document.getElementById('saveBtn').disabled = true;

    // 清除之前的成功提示
    const testResult = document.getElementById('testResult');
    if (testResult.classList.contains('success')) {
        testResult.classList.remove('show', 'success', 'error');
        testResult.innerHTML = '';
    }
}

function validateField(input) {
    const field = input.id.replace('newAccount', '');
    const errorId = 'error' + field;
    const errorEl = document.getElementById(errorId);
    const value = input.value.trim();

    if (!errorEl) return true;

    let error = '';

    switch (field) {
        case 'Email':
            if (!value) {
                error = '邮箱地址不能为空';
            } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                error = '邮箱地址格式不正确';
            }
            break;

        case 'Password':
            if (!value) {
                error = '密码不能为空';
            }
            break;

        case 'Host':
            if (!value) {
                error = 'IMAP服务器地址不能为空';
            } else if (value.includes('://')) {
                error = '服务器地址不应包含协议头（如 https:// 或 imap://）';
            }
            break;

        case 'Port':
            const port = parseInt(value);
            if (!value) {
                error = '端口号不能为空';
            } else if (isNaN(port) || port < 1 || port > 65535) {
                error = '端口号必须是1-65535之间的整数';
            }
            break;

        case 'PollInterval':
            if (value && (isNaN(parseInt(value)) || parseInt(value) <= 0)) {
                error = '轮询间隔必须为正整数';
            }
            break;
    }

    if (error) {
        input.classList.add('error');
        errorEl.textContent = error;
        errorEl.classList.add('show');
        return false;
    } else {
        input.classList.remove('error');
        errorEl.classList.remove('show');
        return true;
    }
}

function validateForm() {
    const form = document.getElementById('addAccountForm');
    const inputs = form.querySelectorAll('input[required], select[required]');
    let isValid = true;

    inputs.forEach(input => {
        if (!validateField(input)) {
            isValid = false;
        }
    });

    return isValid;
}

// 加载统计信息
async function loadStats() {
    try {
        const response = await fetch(`${API_BASE}/api/stats`);
        const { data } = await response.json();

        document.getElementById('totalAccounts').textContent = data.total_accounts;
        document.getElementById('enabledAccounts').textContent = data.enabled_accounts;
        document.getElementById('totalEmails').textContent = data.total_emails;

        // 加载未读邮件数
        const emailsResponse = await fetch(`${API_BASE}/api/emails?is_read=false&limit=1`);
        const emailsData = await emailsResponse.json();
        document.getElementById('unreadEmails').textContent = emailsData.pagination.total;

    } catch (error) {
        console.error('加载统计信息失败:', error);
    }
}

// 加载账号列表
async function loadAccounts() {
    try {
        const response = await fetch(`${API_BASE}/api/accounts`);
        const { data: accounts } = await response.json();

        const tbody = document.getElementById('accountsBody');

        if (accounts.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="empty-state">暂无账号，点击右上角添加</td></tr>';
            return;
        }

        tbody.innerHTML = accounts.map(account => `
            <tr>
                <td>${account.id}</td>
                <td>${escapeHtml(account.display_name || account.email.split('@')[0])}</td>
                <td>${escapeHtml(account.email)}</td>
                <td>${account.imap_host && account.imap_port ? `${escapeHtml(account.imap_host)}:${account.imap_port} (${account.security_type || 'N/A'})` : '未配置'}</td>
                <td>
                    <span class="badge ${account.enabled ? 'badge-success' : 'badge-danger'}">
                        ${account.enabled ? '启用' : '禁用'}
                    </span>
                </td>
                <td>${account.email_count || 0}</td>
                <td>${account.last_sync ? new Date(account.last_sync).toLocaleString('zh-CN') : '未同步'}</td>
                <td class="action-buttons">
                    <button class="btn btn-sm btn-primary" onclick="syncAccount(${account.id})">同步</button>
                    <button class="btn btn-sm ${account.enabled ? 'btn-secondary' : 'btn-success'}"
                            onclick="toggleAccount(${account.id}, ${!account.enabled})">
                        ${account.enabled ? '禁用' : '启用'}
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="deleteAllEmailsForAccount(${account.id}, '${escapeHtml(account.email)}')">清空邮件</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteAccount(${account.id})">删除</button>
                </td>
            </tr>
        `).join('');

        // 更新邮件筛选器中的账号列表
        updateAccountFilter(accounts);

    } catch (error) {
        console.error('加载账号列表失败:', error);
        document.getElementById('accountsBody').innerHTML =
            '<tr><td colspan="8" class="empty-state">加载失败</td></tr>';
    }
}

// 更新账号筛选器
function updateAccountFilter(accounts) {
    const select = document.getElementById('filterAccount');
    select.innerHTML = '<option value="">全部账号</option>' +
        accounts.map(acc => `<option value="${acc.id}">${escapeHtml(acc.email)}</option>`).join('');
}

// 加载邮件列表
async function loadEmails(page = 1) {
    currentPage = page;

    const accountId = document.getElementById('filterAccount').value;
    const from = document.getElementById('filterFrom').value;
    const subject = document.getElementById('filterSubject').value;
    const isRead = document.getElementById('filterRead').value;

    const params = new URLSearchParams({
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE
    });

    if (accountId) params.append('account_id', accountId);
    if (from) params.append('from', from);
    if (subject) params.append('subject', subject);
    if (isRead) params.append('is_read', isRead);

    try {
        const response = await fetch(`${API_BASE}/api/emails?${params}`);
        const { data: emails, pagination } = await response.json();

        const tbody = document.getElementById('emailsBody');

        if (emails.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="empty-state">暂无邮件</td></tr>';
            document.getElementById('pagination').innerHTML = '';
            return;
        }

        tbody.innerHTML = emails.map(email => `
            <tr onclick="showEmailDetail(${email.id})" style="cursor: pointer;">
                <td>
                    ${email.is_read
                        ? '✓'
                        : '<span class="badge badge-unread">未读</span>'}
                </td>
                <td>${escapeHtml(email.from_address || 'Unknown')}</td>
                <td>${escapeHtml(email.subject || '(无主题)')}</td>
                <td>${new Date(email.date).toLocaleString('zh-CN')}</td>
                <td class="action-buttons" onclick="event.stopPropagation()">
                    <button class="btn btn-sm btn-secondary"
                            onclick="markAsRead(${email.id}, ${!email.is_read})">
                        ${email.is_read ? '标为未读' : '标为已读'}
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="deleteEmail(${email.id})">删除</button>
                </td>
            </tr>
        `).join('');

        // 分页
        renderPagination(pagination);

    } catch (error) {
        console.error('加载邮件列表失败:', error);
        document.getElementById('emailsBody').innerHTML =
            '<tr><td colspan="5" class="empty-state">加载失败</td></tr>';
    }
}

// 渲染分页
function renderPagination(pagination) {
    const totalPages = Math.ceil(pagination.total / PAGE_SIZE);
    const paginationDiv = document.getElementById('pagination');

    if (totalPages <= 1) {
        paginationDiv.innerHTML = '';
        return;
    }

    let html = '';

    if (currentPage > 1) {
        html += `<button class="btn btn-sm btn-secondary" onclick="loadEmails(${currentPage - 1})">上一页</button>`;
    }

    html += `<span style="padding: 0.5rem 1rem;">第 ${currentPage} / ${totalPages} 页</span>`;

    if (currentPage < totalPages) {
        html += `<button class="btn btn-sm btn-secondary" onclick="loadEmails(${currentPage + 1})">下一页</button>`;
    }

    paginationDiv.innerHTML = html;
}

// 显示添加账号模态框
function showAddAccountModal() {
    document.getElementById('addAccountModal').classList.add('active');
    resetAddAccountForm();
}

function closeAddAccountModal() {
    document.getElementById('addAccountModal').classList.remove('active');
    resetAddAccountForm();
}

function resetAddAccountForm() {
    const form = document.getElementById('addAccountForm');
    form.reset();

    // 重置验证状态
    form.querySelectorAll('.form-input, .form-select').forEach(input => {
        input.classList.remove('error');
    });
    form.querySelectorAll('.form-error').forEach(error => {
        error.classList.remove('show');
    });

    // 重置测试结果
    document.getElementById('testResult').classList.remove('show', 'success', 'error');
    document.getElementById('saveBtn').disabled = true;
    connectionTestPassed = false;
}

// 测试连接
async function testConnection() {
    if (!validateForm()) {
        return;
    }

    const email = document.getElementById('newAccountEmail').value.trim();
    const username = document.getElementById('newAccountUsername').value.trim() || email;
    const password = document.getElementById('newAccountPassword').value;
    const imapHost = document.getElementById('newAccountHost').value.trim();
    const imapPort = parseInt(document.getElementById('newAccountPort').value);
    const securityType = document.getElementById('newAccountSecurity').value;

    const testBtn = document.getElementById('testBtn');
    const saveBtn = document.getElementById('saveBtn');
    const testResult = document.getElementById('testResult');
    const loadingIndicator = document.getElementById('loadingIndicator');

    // 立即禁用按钮并显示加载状态（200ms内完成）
    testBtn.disabled = true;
    testBtn.textContent = '测试中…';
    testResult.classList.remove('show', 'success', 'error', 'fade-out');
    testResult.innerHTML = '';
    loadingIndicator.classList.add('show');
    saveBtn.disabled = true;
    connectionTestPassed = false;

    // 创建超时控制器（5秒超时）
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const startTime = Date.now();

    try {
        const response = await fetch(`${API_BASE}/api/accounts/test-connection`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email,
                username,
                password,
                imapHost,
                imapPort,
                securityType
            }),
            signal: controller.signal
        });
        console.log(response)
        clearTimeout(timeoutId);

        // 模拟最少响应时间（确保用户看到加载状态）
        const elapsed = Date.now() - startTime;
        if (elapsed < 300) {
            await new Promise(resolve => setTimeout(resolve, 300 - elapsed));
        }

        // 移除加载指示器
        loadingIndicator.classList.remove('show');

        const result = await response.json();

        if (result.success) {
            // 成功：绿色横幅，3秒后自动淡出
            testResult.innerHTML = `<span>✓ ${result.message}</span>`;
            testResult.classList.add('show', 'success');
            saveBtn.disabled = false;
            connectionTestPassed = true;

            // 3秒后自动淡出
            setTimeout(() => {
                testResult.classList.add('fade-out');
                setTimeout(() => {
                    testResult.classList.remove('show', 'success', 'fade-out');
                }, 500);
            }, 3000);

        } else {
            // 失败：红色横幅，需手动关闭
            showErrorBanner(result.error);
            saveBtn.disabled = true;
            connectionTestPassed = false;
        }

    } catch (error) {
        clearTimeout(timeoutId);
        loadingIndicator.classList.remove('show');

        let errorMessage = '';

        if (error.name === 'AbortError') {
            // 超时错误
            errorMessage = '连接超时，请检查网络或服务器地址';
        } else if (error.message.includes('fetch') || error.message.includes('network')) {
            // 网络层异常
            errorMessage = '网络异常，请检查网络连接或稍后重试';
        } else {
            // 其他异常
            errorMessage = '测试失败: ' + error.message;
        }

        showErrorBanner(errorMessage);
        saveBtn.disabled = true;
        connectionTestPassed = false;

    } finally {
        testBtn.disabled = false;
        testBtn.textContent = '测试连接';
    }
}

// 显示错误横幅（可手动关闭）
function showErrorBanner(errorMessage) {
    const testResult = document.getElementById('testResult');
    testResult.innerHTML = `
        <span>✗ ${errorMessage}</span>
        <span class="close-icon" onclick="closeErrorBanner()">&times;</span>
    `;
    testResult.classList.add('show', 'error');

    // 点击横幅自身也可关闭
    testResult.onclick = function(event) {
        if (event.target.classList.contains('close-icon')) {
            return; // 交给close-icon的onclick处理
        }
        closeErrorBanner();
    };
}

// 关闭错误横幅
function closeErrorBanner() {
    const testResult = document.getElementById('testResult');
    testResult.classList.add('fade-out');
    setTimeout(() => {
        testResult.classList.remove('show', 'error', 'fade-out');
        testResult.innerHTML = '';
        testResult.onclick = null;
    }, 500);
}

// 添加账号
async function addAccount(event) {
    event.preventDefault();

    if (!validateForm()) {
        alert('请修正表单中的错误后再提交');
        return;
    }

    if (!connectionTestPassed) {
        alert('请先完成连接测试并确保测试通过');
        return;
    }

    const email = document.getElementById('newAccountEmail').value.trim();
    const username = document.getElementById('newAccountUsername').value.trim() || email;
    const password = document.getElementById('newAccountPassword').value;
    const imapHost = document.getElementById('newAccountHost').value.trim();
    const imapPort = parseInt(document.getElementById('newAccountPort').value);
    const securityType = document.getElementById('newAccountSecurity').value;
    const displayName = document.getElementById('newAccountDisplayName').value.trim();
    const pollInterval = document.getElementById('newAccountPollInterval').value.trim();

    try {
        const response = await fetch(`${API_BASE}/api/accounts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email,
                username,
                password,
                imapHost,
                imapPort,
                securityType,
                displayName: displayName || null,
                pollInterval: pollInterval ? parseInt(pollInterval) : null
            })
        });

        const result = await response.json();

        if (result.success) {
            alert('账号添加成功！');
            closeAddAccountModal();
            loadAccounts();
            loadStats();
        } else {
            alert('添加失败: ' + result.error);
        }
    } catch (error) {
        console.error('添加账号失败:', error);
        alert('添加失败: ' + error.message);
    }
}

// 同步账号
async function syncAccount(id) {
    if (!confirm('确认要手动同步这个账号吗？')) return;

    try {
        const btn = event.target;
        btn.disabled = true;
        btn.textContent = '同步中...';

        const response = await fetch(`${API_BASE}/api/accounts/${id}/sync`, {
            method: 'POST'
        });

        const result = await response.json();

        if (result.success) {
            alert('同步完成！');
            // 刷新账号列表和统计信息，确保邮件计数更新
            await loadAccounts();
            await loadStats();
        } else {
            alert('同步失败: ' + result.error);
        }
    } catch (error) {
        console.error('同步失败:', error);
        alert('同步失败: ' + error.message);
    } finally {
        const btn = event.target;
        btn.disabled = false;
        btn.textContent = '同步';
    }
}

// 启用/禁用账号
async function toggleAccount(id, enabled) {
    try {
        const response = await fetch(`${API_BASE}/api/accounts/${id}/toggle`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled })
        });

        const result = await response.json();

        if (result.success) {
            loadAccounts();
            loadStats();
        } else {
            alert('操作失败: ' + result.error);
        }
    } catch (error) {
        console.error('操作失败:', error);
        alert('操作失败: ' + error.message);
    }
}

// 删除账号
async function deleteAccount(id) {
    if (!confirm('确认要删除这个账号吗？相关邮件也会被删除！')) return;

    try {
        const response = await fetch(`${API_BASE}/api/accounts/${id}`, {
            method: 'DELETE'
        });

        const result = await response.json();

        if (result.success) {
            alert('删除成功！');
            loadAccounts();
            loadStats();
        } else {
            alert('删除失败: ' + result.error);
        }
    } catch (error) {
        console.error('删除失败:', error);
        alert('删除失败: ' + error.message);
    }
}

// 删除账号所有邮件
async function deleteAllEmailsForAccount(accountId, accountEmail) {
    const confirmMsg = `此操作将永久删除账号「${accountEmail}」下的所有已同步邮件，且不可恢复。\n\n确认继续？`;

    if (!confirm(confirmMsg)) return;

    try {
        const btn = event.target;
        const originalText = btn.textContent;
        btn.disabled = true;
        btn.textContent = '删除中...';
        btn.style.opacity = '0.6';

        const response = await fetch(`${API_BASE}/api/accounts/${accountId}/emails`, {
            method: 'DELETE'
        });

        const result = await response.json();

        if (result.success) {
            alert(`✓ ${result.message || '所有邮件已成功删除'}`);
            loadAccounts();
            loadStats();

            // 如果当前在邮件列表页且筛选了该账号，刷新邮件列表
            const filterAccount = document.getElementById('filterAccount');
            if (filterAccount && filterAccount.value == accountId) {
                loadEmails(1);
            }
        } else {
            alert('✗ 删除失败：' + (result.error || '未知错误'));
        }
    } catch (error) {
        console.error('删除失败:', error);
        alert('✗ 删除失败：' + error.message);
    } finally {
        const btn = event.target;
        if (btn) {
            btn.disabled = false;
            btn.textContent = '清空邮件';
            btn.style.opacity = '1';
        }
    }
}

// 显示邮件详情
async function showEmailDetail(id) {
    try {
        const response = await fetch(`${API_BASE}/api/emails/${id}`);
        const { data: email } = await response.json();

        const content = document.getElementById('emailDetailContent');
        content.innerHTML = `
            <div class="email-preview">
                <div style="margin-bottom: 1rem;">
                    <strong>发件人:</strong> ${escapeHtml(email.from_address || 'Unknown')}
                </div>
                <div style="margin-bottom: 1rem;">
                    <strong>收件人:</strong> ${escapeHtml(email.to_address || 'Unknown')}
                </div>
                ${email.cc ? `<div style="margin-bottom: 1rem;"><strong>抄送:</strong> ${escapeHtml(email.cc)}</div>` : ''}
                <div style="margin-bottom: 1rem;">
                    <strong>主题:</strong> ${escapeHtml(email.subject || '(无主题)')}
                </div>
                <div style="margin-bottom: 1rem;">
                    <strong>日期:</strong> ${new Date(email.date).toLocaleString('zh-CN')}
                </div>
                ${email.attachments && email.attachments.length > 0 ? `
                    <div style="margin-bottom: 1rem;">
                        <strong>附件:</strong> ${email.attachments.map(a => escapeHtml(a.filename)).join(', ')}
                    </div>
                ` : ''}
                <div class="email-body">
                    <strong>正文:</strong>
                    <div id="emailBodyContainer" style="margin-top: 0.5rem;"></div>
                </div>
            </div>
            <div style="margin-top: 1rem; display: flex; gap: 0.5rem;">
                <button class="btn btn-primary" onclick="markAsRead(${email.id}, ${!email.is_read}); closeEmailDetailModal();">
                    ${email.is_read ? '标为未读' : '标为已读'}
                </button>
                <button class="btn btn-secondary" onclick="closeEmailDetailModal()">关闭</button>
            </div>
        `;

        // 使用沙箱渲染邮件正文
        const bodyContainer = document.getElementById('emailBodyContainer');
        const sanitizedBody = sanitizeEmailHtml(email.body_html || escapeHtml(email.body_text || '(无内容)'));
        renderEmailBodyInSandbox(bodyContainer, sanitizedBody);

        document.getElementById('emailDetailModal').classList.add('active');

        // 自动标记为已读
        if (!email.is_read) {
            markAsRead(id, true, false);
        }

    } catch (error) {
        console.error('加载邮件详情失败:', error);
        alert('加载失败: ' + error.message);
    }
}

function closeEmailDetailModal() {
    document.getElementById('emailDetailModal').classList.remove('active');
    loadEmails(currentPage); // 刷新列表
}

// 标记已读/未读
async function markAsRead(id, isRead, showAlert = true) {
    try {
        const response = await fetch(`${API_BASE}/api/emails/${id}/read`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_read: isRead })
        });

        const result = await response.json();

        if (result.success) {
            if (showAlert) {
                loadEmails(currentPage);
                loadStats();
            }
        } else {
            if (showAlert) alert('操作失败: ' + result.error);
        }
    } catch (error) {
        console.error('操作失败:', error);
        if (showAlert) alert('操作失败: ' + error.message);
    }
}

// 删除邮件
async function deleteEmail(id) {
    if (!confirm('确认要删除这封邮件吗？')) return;

    try {
        const response = await fetch(`${API_BASE}/api/emails/${id}`, {
            method: 'DELETE'
        });

        const result = await response.json();

        if (result.success) {
            alert('删除成功！');
            loadEmails(currentPage);
            loadStats();
        } else {
            alert('删除失败: ' + result.error);
        }
    } catch (error) {
        console.error('删除失败:', error);
        alert('删除失败: ' + error.message);
    }
}

// HTML 转义
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 邮件HTML净化处理
function sanitizeEmailHtml(html) {
    if (!html) return '';

    // 创建临时容器解析HTML
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;

    // 移除危险标签
    const dangerousTags = ['script', 'iframe', 'object', 'embed', 'link', 'base', 'meta'];
    dangerousTags.forEach(tag => {
        const elements = tempDiv.querySelectorAll(tag);
        elements.forEach(el => el.remove());
    });

    // 移除事件处理器属性
    const allElements = tempDiv.querySelectorAll('*');
    allElements.forEach(el => {
        // 移除所有on*事件属性
        Array.from(el.attributes).forEach(attr => {
            if (attr.name.startsWith('on')) {
                el.removeAttribute(attr.name);
            }
        });

        // 处理style属性
        if (el.hasAttribute('style')) {
            const style = el.getAttribute('style');
            // 移除position: fixed/absolute可能导致的溢出
            const sanitizedStyle = style
                .replace(/position\s*:\s*(fixed|absolute)/gi, 'position: relative')
                .replace(/!important/gi, ''); // 移除!important
            el.setAttribute('style', sanitizedStyle);
        }
    });

    // 处理<style>标签内容
    const styleTags = tempDiv.querySelectorAll('style');
    styleTags.forEach(styleTag => {
        let css = styleTag.textContent;

        // 移除影响全局的选择器
        css = css.replace(/(\s|^)(body|html|\*)\s*\{/gi, '.email-sandbox-root {');

        // 移除!important
        css = css.replace(/!important/gi, '');

        // 移除fixed定位
        css = css.replace(/position\s*:\s*fixed/gi, 'position: relative');

        styleTag.textContent = css;
    });

    // 处理图片和超大元素
    const imgs = tempDiv.querySelectorAll('img');
    imgs.forEach(img => {
        const style = img.getAttribute('style') || '';
        img.setAttribute('style', style + '; max-width: 100%; height: auto;');
    });

    const tables = tempDiv.querySelectorAll('table');
    tables.forEach(table => {
        const style = table.getAttribute('style') || '';
        table.setAttribute('style', style + '; max-width: 100%; table-layout: auto;');
    });

    return tempDiv.innerHTML;
}

// 在沙箱环境中渲染邮件正文
function renderEmailBodyInSandbox(container, sanitizedHtml) {
    // 创建iframe沙箱
    const iframe = document.createElement('iframe');

    // 设置沙箱属性
    iframe.setAttribute('sandbox', 'allow-same-origin'); // 允许读取内容但禁止脚本
    iframe.style.cssText = `
        width: 100%;
        min-height: 400px;
        max-height: 800px;
        border: 1px solid #e0e0e0;
        border-radius: 8px;
        background: white;
        overflow: auto;
    `;

    // 构建完整的HTML文档
    const iframeContent = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <style>
                /* CSS Reset - 隔离外部样式 */
                * {
                    margin: 0;
                    padding: 0;
                    box-sizing: border-box;
                }

                html, body {
                    width: 100%;
                    height: auto;
                    overflow: visible;
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', sans-serif;
                    font-size: 14px;
                    line-height: 1.6;
                    color: #333;
                    background: white;
                }

                /* 邮件内容根容器 */
                .email-sandbox-root {
                    padding: 1rem;
                    word-wrap: break-word;
                    overflow-wrap: break-word;
                    max-width: 100%;
                }

                /* 防止内容溢出 */
                .email-sandbox-root * {
                    max-width: 100%;
                    word-wrap: break-word;
                }

                /* 图片响应式 */
                .email-sandbox-root img {
                    max-width: 100% !important;
                    height: auto !important;
                    display: block;
                }

                /* 表格响应式 */
                .email-sandbox-root table {
                    max-width: 100% !important;
                    table-layout: auto !important;
                    border-collapse: collapse;
                }

                /* 链接样式 */
                .email-sandbox-root a {
                    color: #007bff;
                    text-decoration: none;
                }

                .email-sandbox-root a:hover {
                    text-decoration: underline;
                }

                /* 段落间距 */
                .email-sandbox-root p {
                    margin-bottom: 0.5rem;
                }

                /* 防止绝对定位溢出 */
                .email-sandbox-root [style*="position: absolute"],
                .email-sandbox-root [style*="position: fixed"] {
                    position: relative !important;
                }
            </style>
        </head>
        <body>
            <div class="email-sandbox-root">
                ${sanitizedHtml}
            </div>
        </body>
        </html>
    `;

    container.appendChild(iframe);

    // 通过srcdoc注入内容（更安全）
    iframe.srcdoc = iframeContent;

    // 监听iframe加载完成，自动调整高度
    iframe.addEventListener('load', () => {
        try {
            const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
            const height = iframeDoc.body.scrollHeight;

            // 设置最小和最大高度
            const adjustedHeight = Math.min(Math.max(height + 40, 400), 800);
            iframe.style.height = adjustedHeight + 'px';
        } catch (e) {
            // 跨域情况下无法访问contentDocument，使用默认高度
            console.warn('无法自动调整iframe高度:', e);
        }
    });
}

// 定时刷新统计信息
setInterval(() => {
    loadStats();
}, 60000); // 每分钟刷新一次
