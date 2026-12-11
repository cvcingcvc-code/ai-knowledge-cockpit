import Database from "better-sqlite3";

const db = new Database(":memory:");
console.log("sqlite version:", db.prepare("select sqlite_version() as v").get());

try {
  db.exec(`CREATE VIRTUAL TABLE t USING fts5(body, tokenize='trigram');`);
  console.log("trigram: OK");
  db.prepare("INSERT INTO t(body) VALUES (?)").run("这是一段正文，用来测试字数统计的功能。");
  db.prepare("INSERT INTO t(body) VALUES (?)").run("storage and RAG retrieval augmented generation");

  for (const q of ["字数统计", "测试字数", "RAG", "rag", "retrieval", "数统"]) {
    try {
      const rows = db.prepare("SELECT rowid, snippet(t,0,'[',']','…',10) AS s FROM t WHERE t MATCH ? LIMIT 3").all(q);
      console.log(`query "${q}" -> ${rows.length} hits`, JSON.stringify(rows));
    } catch (e) {
      console.log(`query "${q}" -> ERROR ${(e as Error).message}`);
    }
  }
} catch (e) {
  console.log("trigram FAILED:", (e as Error).message);
}

// compare unicode61 behaviour
db.exec(`CREATE VIRTUAL TABLE u USING fts5(body, tokenize='unicode61');`);
db.prepare("INSERT INTO u(body) VALUES (?)").run("这是一段正文，用来测试字数统计的功能。");
try {
  console.log("unicode61 '字数统计':", db.prepare("SELECT count(*) c FROM u WHERE u MATCH ?").get("字数统计"));
} catch (e) {
  console.log("unicode61 err", (e as Error).message);
}
