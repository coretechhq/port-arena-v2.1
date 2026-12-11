import { openDb, databasePath } from './db.mjs';

const [command = 'list', value] = process.argv.slice(2);
const db = openDb(databasePath());
try {
  if (command === 'list') {
    const reports = db.prepare(`SELECT r.id, r.reason, r.post, r.comment, r.created, p.title,
      CASE WHEN r.comment IS NULL THEN p.body ELSE c.body END AS content, p.details, m.username AS reporter
      FROM reports r JOIN posts p ON p.id=r.post JOIN members m ON m.id=r.member
      LEFT JOIN comments c ON c.id=r.comment WHERE r.resolved=0 ORDER BY r.created`).all();
    console.log(JSON.stringify(reports, null, 2));
  } else if (['dismiss', 'hide', 'restore'].includes(command) && /^[1-9]\d*$/.test(value || '') && Number.isSafeInteger(Number(value))) {
    db.exec('BEGIN IMMEDIATE');
    const report = db.prepare('SELECT post,comment FROM reports WHERE id=?').get(Number(value));
    if (!report) throw new Error('Report not found.');
    if (command !== 'dismiss') {
      if (report.comment) db.prepare('UPDATE comments SET hidden=? WHERE id=?').run(Number(command === 'hide'), report.comment);
      else db.prepare('UPDATE posts SET hidden=? WHERE id=?').run(Number(command === 'hide'), report.post);
    }
    if (command === 'dismiss') db.prepare('UPDATE reports SET resolved=1 WHERE id=?').run(Number(value));
    else db.prepare('UPDATE reports SET resolved=1 WHERE post=? AND comment IS ?').run(report.post, report.comment);
    db.exec('COMMIT');
    console.log('Moderation action saved.');
  } else throw new Error('Usage: npm run moderate -- list | hide <report id> | dismiss <report id> | restore <report id>');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { db.close(); }
