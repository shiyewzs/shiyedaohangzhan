// 校验 session token：必须与登录时存入 DB 的 token 一致且未过期。
async function validateToken(env, token) {
    if (!token || typeof token !== 'string') return false;
    const rows = await env.DB.prepare("SELECT key, value FROM config").all();
    const cfg = {};
    (rows.results || []).forEach(r => { cfg[r.key] = r.value; });
    if (!cfg.session_token || cfg.session_token !== token) return false;
    if (!cfg.session_expires || Date.now() > parseInt(cfg.session_expires, 10)) return false;
    return true;
}

// 规范化链接：没写协议自动补 https://；非 http/https 一律拒绝（防 javascript: 等注入）
function normalizeUrl(raw) {
    if (typeof raw !== 'string') return null;
    let url = raw.trim();
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    try {
        const u = new URL(url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
        return u.href;
    } catch {
        return null;
    }
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

export async function onRequestGet(context) {
    const { env } = context;
    try {
        const categories = await env.DB.prepare("SELECT * FROM categories ORDER BY order_index ASC").all();
        const links = await env.DB.prepare("SELECT * FROM links ORDER BY order_index ASC").all();

        // 组装数据：按分类归类
        const data = categories.results.map(cat => ({
            ...cat,
            links: links.results.filter(l => l.category_id === cat.id)
        }));

        return json(data);
    } catch (err) {
        return json({ success: false, message: "数据库读取失败: " + err.message }, 500);
    }
}

export async function onRequestPost(context) {
    const { request, env } = context;
    try {
        const body = await request.json();
        const { type, action, token, data } = body;

        if (!(await validateToken(env, token))) {
            return new Response("未授权访问", { status: 401, headers: { "Cache-Control": "no-store" } });
        }

        if (type === 'category') {
            if (action === 'add') {
                await env.DB.prepare("INSERT INTO categories (name, order_index) VALUES (?, ?)")
                    .bind(String(data.name || ''), data.order_index || 0)
                    .run();
            } else if (action === 'delete') {
                await env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(data.id).run();
                await env.DB.prepare("DELETE FROM links WHERE category_id = ?").bind(data.id).run();
            } else if (action === 'update') {
                await env.DB.prepare("UPDATE categories SET name = ?, order_index = ? WHERE id = ?")
                    .bind(String(data.name || ''), data.order_index, data.id)
                    .run();
            }
        } else if (type === 'link') {
            if (action === 'add' || action === 'update') {
                const url = normalizeUrl(data.url);
                if (!url) return json({ success: false, message: "链接地址不合法" }, 400);
                if (action === 'add') {
                    await env.DB.prepare("INSERT INTO links (category_id, title, url, icon, order_index) VALUES (?, ?, ?, ?, ?)")
                        .bind(data.category_id, String(data.title || ''), url, data.icon || '', data.order_index || 0)
                        .run();
                } else {
                    await env.DB.prepare("UPDATE links SET title = ?, url = ?, icon = ?, category_id = ?, order_index = ? WHERE id = ?")
                        .bind(String(data.title || ''), url, data.icon || '', data.category_id, data.order_index, data.id)
                        .run();
                }
            } else if (action === 'delete') {
                await env.DB.prepare("DELETE FROM links WHERE id = ?").bind(data.id).run();
            }
        }

        return json({ success: true });
    } catch (err) {
        return json({ success: false, message: "服务器错误: " + err.message }, 500);
    }
}
