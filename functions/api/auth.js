// 登录：校验账号密码后签发一个随机 session token，存入 config 表。
// 其他写接口会用 validateToken() 真正校验这个 token（见 links.js / config.js）。
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // 7 天

export async function onRequestPost(context) {
    const { request, env } = context;
    try {
        const { username, password } = await request.json();

        const storedUsername = await env.DB.prepare("SELECT value FROM config WHERE key = 'admin_username'").first("value");
        const storedPassword = await env.DB.prepare("SELECT value FROM config WHERE key = 'admin_password'").first("value");

        // 设置默认值作为兜底，防止数据库记录缺失导致锁定
        const validUsername = storedUsername || 'admin';
        const validPassword = storedPassword || 'admin123';

        if (username === validUsername && password === validPassword) {
            const token = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
            const expires = String(Date.now() + SESSION_TTL_MS);
            await env.DB.batch([
                env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('session_token', ?)").bind(token),
                env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('session_expires', ?)").bind(expires)
            ]);
            return new Response(JSON.stringify({ success: true, token }), {
                headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
            });
        }

        return new Response(JSON.stringify({ success: false, message: "用户名或密码错误" }), {
            status: 401,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
        });
    } catch (err) {
        return new Response(JSON.stringify({ success: false, message: "服务器错误: " + err.message }), {
            status: 500,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
        });
    }
}
