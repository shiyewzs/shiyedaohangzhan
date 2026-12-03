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

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

export async function onRequestGet(context) {
    const { env } = context;
    try {
        const items = await env.DB.prepare("SELECT key, value FROM config").all();
        const config = {};
        items.results.forEach(row => {
            config[row.key] = row.value;
        });

        const response = {
            backgroundUrl: config.background_url || "",
            backgroundOpacity: config.background_opacity || "0.4",
            backgroundBrightness: config.background_brightness || "1",
            themeMode: config.theme_mode || "dark",
            cardOpacity: config.card_opacity || "0.6",
            siteName: config.site_name || "十夜导航系统",
            adminUsername: config.admin_username || "admin",
            themeColor: config.theme_color || "#00f3ff"
        };

        return json(response);
    } catch (err) {
        return json({ success: false, message: "数据库读取失败: " + err.message }, 500);
    }
}

export async function onRequestPost(context) {
    const { request, env } = context;
    try {
        const body = await request.json();
        const { token } = body;

        if (!(await validateToken(env, token))) {
            return new Response("未授权访问", { status: 401, headers: { "Cache-Control": "no-store" } });
        }

        const mapping = {
            backgroundUrl: 'background_url',
            backgroundOpacity: 'background_opacity',
            backgroundBrightness: 'background_brightness',
            themeMode: 'theme_mode',
            cardOpacity: 'card_opacity',
            themeColor: 'theme_color',
            siteName: 'site_name',
            adminUsername: 'admin_username',
            adminPassword: 'admin_password'
        };

        // 用户名/密码/站名不允许清空；背景图允许传空字符串来清除背景
        const noEmpty = new Set(['admin_username', 'admin_password', 'site_name']);
        const statements = [];
        for (const [apiKey, dbKey] of Object.entries(mapping)) {
            const val = body[apiKey];
            if (val === undefined || val === null) continue;
            if (noEmpty.has(dbKey) && String(val).trim() === "") continue;
            statements.push(env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)").bind(dbKey, String(val)));
        }

        if (statements.length > 0) {
            await env.DB.batch(statements);
        }

        return json({ success: true });
    } catch (err) {
        return json({ success: false, message: "服务器错误: " + err.message }, 500);
    }
}
