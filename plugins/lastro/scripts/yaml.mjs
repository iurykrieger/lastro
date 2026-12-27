// A copy of the plain-YAML reader of the lastro SDK (sdks/typescript/src/config.ts, ConfigError and parseYaml), so
// the plugin reads .lastro.yaml with no dependency. Regenerate it from the SDK's build when the reader changes:
// plugins/lastro/test checks that both read the same files the same way.
const CONFIG_FILE = ".lastro.yaml";

export class ConfigError extends Error {
}
/** The text before a comment: `#` at the start or after a space, outside quotes. */
function stripComment(s) {
    let q = "";
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
            if (c === "\\" && q === '"')
                i++;
            else if (c === q)
                q = "";
        }
        else if (c === '"' || c === "'")
            q = c;
        else if (c === "#" && (i === 0 || s[i - 1] === " " || s[i - 1] === "\t"))
            return s.slice(0, i);
    }
    return s;
}
const bad = (n, why) => new ConfigError(`${CONFIG_FILE} is not valid YAML (line ${n}): ${why}`);
function scalar(raw, n) {
    const s = raw.trim();
    if (s === "" || s === "~" || s === "null")
        return null;
    if (s.startsWith('"')) {
        if (!s.endsWith('"') || s.length < 2)
            throw bad(n, "unterminated string");
        try {
            return JSON.parse(s);
        }
        catch {
            throw bad(n, "bad escape in a double-quoted string");
        }
    }
    if (s.startsWith("'")) {
        if (!s.endsWith("'") || s.length < 2)
            throw bad(n, "unterminated string");
        return s.slice(1, -1).replace(/''/g, "'");
    }
    if (s.startsWith("[")) {
        if (!s.endsWith("]"))
            throw bad(n, "unterminated list");
        const inner = s.slice(1, -1).trim();
        return inner ? splitFlow(inner, n).map((x) => scalar(x, n)) : [];
    }
    if (s === "{}")
        return {};
    if (/^[&*!|>{]/.test(s) || s === "---" || s === "...")
        throw bad(n, `Lastro reads plain YAML, without anchors, aliases, tags, block scalars or flow mappings`);
    if (s === "true")
        return true;
    if (s === "false")
        return false;
    if (/^-?\d+$/.test(s))
        return Number(s);
    if (/^-?\d+\.\d+$/.test(s))
        return Number(s);
    return s;
}
/** Split `a, "b, c", d` on top-level commas. */
function splitFlow(s, n) {
    const out = [];
    let q = "";
    let start = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
            if (c === "\\" && q === '"')
                i++;
            else if (c === q)
                q = "";
        }
        else if (c === '"' || c === "'")
            q = c;
        else if (c === "[" || c === "{")
            throw bad(n, "nested lists are not supported");
        else if (c === ",") {
            out.push(s.slice(start, i));
            start = i + 1;
        }
    }
    out.push(s.slice(start));
    return out;
}
/** `key: rest` → [key, rest]; undefined when the line is not a mapping entry. */
function entry(text, n) {
    let key;
    let rest;
    if (text.startsWith('"') || text.startsWith("'")) {
        const end = text.indexOf(text[0], 1);
        if (end < 0)
            throw bad(n, "unterminated key");
        key = text.slice(1, end);
        rest = text.slice(end + 1);
        if (!rest.startsWith(":"))
            return undefined;
        rest = rest.slice(1);
    }
    else {
        const m = /^([^:#]+?):(?:\s|$)/.exec(text + " ");
        if (!m)
            return undefined;
        key = m[1].trim();
        rest = text.slice(m[0].length - 1);
    }
    if (rest && !/^\s/.test(rest))
        return undefined;
    return [key, rest.trim()];
}
/** Parse the subset of YAML Lastro reads. An empty file (or only comments) is an empty mapping. */
export function parseYaml(text) {
    const lines = [];
    text
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .forEach((raw, i) => {
        const n = i + 1;
        const body = stripComment(raw).replace(/\s+$/, "");
        if (!body.trim())
            return;
        const lead = /^[ \t]*/.exec(body)[0];
        if (lead.includes("\t"))
            throw bad(n, "tabs are not allowed in indentation");
        if (body.trim() === "---" && !lines.length)
            return;
        lines.push({ n, indent: lead.length, text: body.slice(lead.length) });
    });
    if (!lines.length)
        return {};
    let i = 0;
    const block = (indent) => {
        const first = lines[i];
        if (first.text === "-" || first.text.startsWith("- ")) {
            const list = [];
            while (i < lines.length && lines[i].indent === indent && (lines[i].text === "-" || lines[i].text.startsWith("- "))) {
                const l = lines[i];
                const item = l.text.slice(1).trim();
                i++;
                if (!item) {
                    if (i < lines.length && lines[i].indent > indent)
                        list.push(block(lines[i].indent));
                    else
                        list.push(null);
                }
                else if (entry(item, l.n)) {
                    // `- key: value` starts a mapping whose other keys line up after the dash.
                    lines.splice(--i, 1, { n: l.n, indent: indent + 2, text: item });
                    list.push(block(indent + 2));
                }
                else
                    list.push(scalar(item, l.n));
            }
            if (i < lines.length && lines[i].indent > indent)
                throw bad(lines[i].n, "bad indentation");
            return list;
        }
        const map = {};
        while (i < lines.length && lines[i].indent === indent) {
            const l = lines[i];
            const e = entry(l.text, l.n);
            if (!e)
                throw bad(l.n, l.text.startsWith("- ") ? "a list item where a key was expected" : "expected `key: value`");
            const [key, rest] = e;
            if (Object.prototype.hasOwnProperty.call(map, key))
                throw bad(l.n, `duplicate key ${key}`);
            i++;
            if (rest)
                map[key] = scalar(rest, l.n);
            else if (i < lines.length && lines[i].indent > indent)
                map[key] = block(lines[i].indent);
            else if (i < lines.length && lines[i].indent === indent && (lines[i].text === "-" || lines[i].text.startsWith("- ")))
                map[key] = block(indent);
            else
                map[key] = null;
        }
        if (i < lines.length && lines[i].indent > indent)
            throw bad(lines[i].n, "bad indentation");
        return map;
    };
    const root = block(lines[0].indent);
    if (i < lines.length)
        throw bad(lines[i].n, "bad indentation");
    return root;
}
