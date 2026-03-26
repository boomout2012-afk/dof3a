import pg from "pg";
import dns from "dns";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

// Force IPv6 since the Supabase DB host only has AAAA records
dns.setDefaultResultOrder("verbatim");

const __dirname = dirname(fileURLToPath(import.meta.url));

const client = new pg.Client({
  host: "2406:da12:b78:de16:5d90:ad6e:9754:95ec",
  port: 5432,
  database: "postgres",
  user: "postgres",
  password: "Sa@012310735",
  ssl: { rejectUnauthorized: false },
});

async function main() {
  console.log("Connecting to Supabase database...");
  await client.connect();
  console.log("Connected!");

  const schemaPath = join(__dirname, "..", "supabase", "schema.sql");
  const schema = readFileSync(schemaPath, "utf-8");

  // Split by semicolons and run each statement
  // But also handle the function blocks (which contain semicolons inside $$)
  const statements = [];
  let current = "";
  let inDollarBlock = false;

  for (const line of schema.split("\n")) {
    const trimmed = line.trim();

    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith("--")) {
      current += line + "\n";
      continue;
    }

    // Track $$ blocks (functions)
    const dollarCount = (line.match(/\$\$/g) || []).length;
    if (dollarCount % 2 !== 0) {
      inDollarBlock = !inDollarBlock;
    }

    current += line + "\n";

    if (trimmed.endsWith(";") && !inDollarBlock) {
      statements.push(current.trim());
      current = "";
    }
  }

  if (current.trim()) {
    statements.push(current.trim());
  }

  let success = 0;
  let errors = 0;

  for (const stmt of statements) {
    if (!stmt || stmt.startsWith("--")) continue;
    try {
      await client.query(stmt);
      success++;
    } catch (err) {
      // Skip "already exists" errors
      if (err.message.includes("already exists") || err.message.includes("duplicate")) {
        console.log(`  Skipped (already exists): ${stmt.slice(0, 60)}...`);
      } else {
        console.error(`  Error: ${err.message}`);
        console.error(`  Statement: ${stmt.slice(0, 80)}...`);
        errors++;
      }
    }
  }

  console.log(`\nDone! ${success} statements succeeded, ${errors} errors.`);
  await client.end();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
