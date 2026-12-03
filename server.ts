import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '25mb' })); // 背景图上传走 data URL，需要放宽请求体

// --- Mock D1 using JSON（本地开发用，行为与线上 Functions 对齐）---
const DB_FILE = './dev_db.json';
const initDB = () => {
    if (!fs.existsSync(DB_FILE)) {
        const initialData = {
            categories: [
                { id: 1, name: '常用工具', order_index: 0 },
                { id: 2, name: '开发社区', order_index: 1 }
            ],
            links: [
                { id: 1, category_id: 1, title: 'Google', url: 'https://www.google.com', icon: '', order_index: 0 },
                { id: 2, category_id: 2, title: 'GitHub', url: 'https://github.com', icon: '', order_index: 0 }
            ],
            config: [
                { key: 'background_url', value: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=2070&auto=format&fit=crop' },
                { key: 'background_opacity', value: '0.4' },
                { key: 'background_brightness', value: '1' },
                { key: 'theme_mode', value: 'dark' },
                { key: 'card_opacity', value: '0.6' },
                { key: 'site_name', value: '十夜导航系统' },
                { key: 'theme_color', value: '#00f3ff' },
                { key: 'admin_username', value: 'admin' },
                { key: 'admin_password', value: 'admin123' }
            ]
        };
        fs.writeFileSync(DB_FILE, JSON.stringify(initialData, null, 2));
    }
};
initDB();

const getDB = () => JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
const saveDB = (data: any) => fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
const nextId = (rows: any[]) => (rows.reduce((m, r) => Math.max(m, r.id || 0), 0) || 0) + 1;

// 执行一条 mock 语句。query 为 SQL 文本，args 为 bind 参数。
function execStatement(query: string, args: any[], mode: 'run' | 'all' | 'first', col?: string) {
    const data = getDB();
    const q = query.replace(/\s+/g, ' ');

    // --- config ---
    if (/INSERT OR REPLACE INTO config/i.test(q)) {
        // 两种写法的键来源不同：VALUES ('session_token', ?) 的键在 SQL 字面量里；VALUES (?, ?) 的键是第一个参数
        const lit = q.match(/VALUES\s*\('([^']+)',\s*\?\)/i);
        const key = lit ? lit[1] : args[0];
        const value = lit ? args[0] : args[1];
        const row = data.config.find((c: any) => c.key === key);
        if (row) row.value = value; else data.config.push({ key, value });
        saveDB(data);
        return { success: true };
    }
    if (/FROM config/i.test(q)) {
        if (mode === 'first') {
            const m = q.match(/key\s*=\s*'([^']+)'/);
            const row = m ? data.config.find((c: any) => c.key === m[1]) : null;
            return col ? (row ? row[col] : null) : (row ?? null);
        }
        return { results: data.config.map((c: any) => ({ ...c })) };
    }

    // --- categories ---
    if (/INSERT INTO categories/i.test(q)) {
        data.categories.push({ id: nextId(data.categories), name: args[0], order_index: args[1] ?? 0 });
        saveDB(data);
        return { success: true };
    }
    if (/DELETE FROM categories/i.test(q)) {
        data.categories = data.categories.filter((c: any) => c.id !== Number(args[0]));
        data.links = data.links.filter((l: any) => l.category_id !== Number(args[0])); // ON DELETE CASCADE
        saveDB(data);
        return { success: true };
    }
    if (/UPDATE categories/i.test(q)) {
        const row = data.categories.find((c: any) => c.id === Number(args[2]));
        if (row) { row.name = args[0]; row.order_index = args[1]; }
        saveDB(data);
        return { success: true };
    }
    if (/FROM categories/i.test(q)) {
        return { results: [...data.categories].sort((a: any, b: any) => a.order_index - b.order_index) };
    }

    // --- links ---
    if (/INSERT INTO links/i.test(q)) {
        data.links.push({ id: nextId(data.links), category_id: Number(args[0]), title: args[1], url: args[2], icon: args[3], order_index: args[4] ?? 0 });
        saveDB(data);
        return { success: true };
    }
    if (/DELETE FROM links/i.test(q)) {
        if (/category_id/i.test(q)) data.links = data.links.filter((l: any) => l.category_id !== Number(args[0]));
        else data.links = data.links.filter((l: any) => l.id !== Number(args[0]));
        saveDB(data);
        return { success: true };
    }
    if (/UPDATE links/i.test(q)) {
        const row = data.links.find((l: any) => l.id === Number(args[5]));
        if (row) { row.title = args[0]; row.url = args[1]; row.icon = args[2]; row.category_id = Number(args[3]); row.order_index = args[4]; }
        saveDB(data);
        return { success: true };
    }
    if (/FROM links/i.test(q)) {
        return { results: [...data.links].sort((a: any, b: any) => a.order_index - b.order_index) };
    }

    if (mode === 'all') return { results: [] };
    if (mode === 'first') return null;
    return { success: true };
}

function makeStatement(query: string, args: any[] = []): any {
    return {
        _query: query,
        _args: args,
        bind: (...a: any[]) => makeStatement(query, a),
        run: async () => execStatement(query, args, 'run'),
        all: async () => execStatement(query, args, 'all'),
        first: async (col?: string) => execStatement(query, args, 'first', col)
    };
}

const dbMock = {
    prepare: (query: string) => makeStatement(query),
    batch: async (statements: any[]) => {
        const results = [];
        for (const st of statements) results.push(execStatement(st._query, st._args, 'run'));
        return results;
    }
};

// --- Mock Cloudflare Functions Dispatcher ---
async function handleCloudflareRequest(modulePath: string, req: express.Request, res: express.Response) {
    try {
        const module = await import(modulePath);
        const method = `onRequest${req.method.charAt(0) + req.method.slice(1).toLowerCase()}`;
        const handler = module[method] || module.onRequest;
        const context = {
            request: { json: async () => req.body, method: req.method, headers: req.headers },
            env: { DB: dbMock }
        };
        const response = await handler(context);
        const text = await response.text();
        res.status(response.status || 200);
        try {
            res.json(JSON.parse(text));
        } catch {
            res.type('text/plain').send(text); // 例如 401 的纯文本“未授权访问”
        }
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
}

app.all('/api/auth', (req, res) => handleCloudflareRequest('./functions/api/auth.js', req, res));
app.all('/api/config', (req, res) => handleCloudflareRequest('./functions/api/config.js', req, res));
app.all('/api/links', (req, res) => handleCloudflareRequest('./functions/api/links.js', req, res));

const publicPath = path.join(__dirname, 'public');
app.use(express.static(publicPath));
app.get('/', (req, res) => res.sendFile(path.join(publicPath, 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running at http://0.0.0.0:${PORT}`);
});
