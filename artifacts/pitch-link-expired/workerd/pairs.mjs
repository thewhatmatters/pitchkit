const [base, archived, live] = process.argv.slice(2);
let n = 0; const get = async (p) => { n++; const r = await fetch(base + p, { headers: { "cf-connecting-ip": `198.18.${n >> 8}.${n & 255}` } }); const t = await r.text(); return { status: r.status, expired: t.includes("This link has expired") }; };
const rows = []; let bad = 0;
// 50 pairs, each pair fired together; then all 50 pairs at once (100 in flight).
for (let i = 0; i < 50; i++) { const [a, l] = await Promise.all([get(archived), get(live)]); rows.push(`pair ${i + 1}: archived ${a.status} live ${l.status}`); if (a.status !== 410 || !a.expired || l.status !== 200 || l.expired) bad++; }
const burst = await Promise.all(Array.from({ length: 50 }, () => Promise.all([get(archived), get(live)])));
const counts = {}; for (const [a, l] of burst) { const k = `archived ${a.status} / live ${l.status}`; counts[k] = (counts[k] ?? 0) + 1; if (a.status !== 410 || l.status !== 200 || l.expired || !a.expired) bad++; }
console.log(rows.join("\n")); console.log("burst of 50 pairs at once:", JSON.stringify(counts)); console.log("failures:", bad);
