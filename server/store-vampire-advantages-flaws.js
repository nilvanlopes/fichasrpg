import { text } from "node:stream/consumers";
import { createPool } from "./db.js";
import { ensureVampireAdvantagesTable } from "./vampireAdvantagesCatalog.js";

const { sourceUrl, entries } = JSON.parse(await text(process.stdin));
if (!sourceUrl || !Array.isArray(entries) || !entries.length ||
    entries.some(entry => !entry?.id || (entry.originalText !== undefined && typeof entry.originalText !== "string")) ||
    new Set(entries.map(entry => entry.id)).size !== entries.length) {
  throw new Error("Catálogo de Vantagens e Defeitos inválido");
}

const pool = await createPool();
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(74932001)");
    await ensureVampireAdvantagesTable(client);
    const payload = [JSON.stringify(entries), sourceUrl];
    await client.query(`INSERT INTO vampire_advantages_flaws (id, parent_id, source_url, entry, original_text)
      SELECT value->>'id', value->>'parentId', $2, value - 'id' - 'parentId' - 'originalText', value->>'originalText'
      FROM jsonb_array_elements($1::jsonb)
      ON CONFLICT (id) DO UPDATE SET parent_id = EXCLUDED.parent_id, source_url = EXCLUDED.source_url, entry = EXCLUDED.entry,
        original_text = COALESCE(EXCLUDED.original_text, vampire_advantages_flaws.original_text)
      WHERE vampire_advantages_flaws.parent_id IS DISTINCT FROM EXCLUDED.parent_id
         OR vampire_advantages_flaws.source_url IS DISTINCT FROM EXCLUDED.source_url
         OR vampire_advantages_flaws.entry IS DISTINCT FROM EXCLUDED.entry
         OR (EXCLUDED.original_text IS NOT NULL
             AND vampire_advantages_flaws.original_text IS DISTINCT FROM EXCLUDED.original_text)`, payload);
    const { rows: [report] } = await client.query(`SELECT count(*)::int AS verified,
        count(*) FILTER (WHERE stored.parent_id IS NOT NULL)::int AS "withParent",
        count(*) FILTER (WHERE value ? 'originalText')::int AS "withOriginalText"
      FROM jsonb_array_elements($1::jsonb) AS submitted(value)
      JOIN vampire_advantages_flaws AS stored ON stored.id = value->>'id'
      WHERE stored.source_url = $2 AND stored.entry = value - 'id' - 'parentId' - 'originalText'
        AND stored.parent_id IS NOT DISTINCT FROM value->>'parentId'
        AND (NOT (value ? 'originalText') OR stored.original_text = value->>'originalText')`, payload);
    if (report.verified !== entries.length) throw new Error("A conferência do catálogo importado divergiu da planilha");
    await client.query("COMMIT");
    console.log(JSON.stringify(report));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
