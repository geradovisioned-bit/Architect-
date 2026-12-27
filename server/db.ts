import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export class MentorDB {
  public db: DatabaseSync;
  public dbPath: string;
  public backupDir: string;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.backupDir = path.join(dataDir, 'backups');
    fs.mkdirSync(this.backupDir, { recursive: true });
    this.dbPath = path.join(dataDir, 'mentor.db');
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS belt_progress (
        belt_id TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('LOCKED','OPEN','PASSED')),
        best_score_pct REAL NOT NULL DEFAULT 0,
        passed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS lesson_progress (
        lesson_id TEXT PRIMARY KEY,
        best_score_pct REAL NOT NULL DEFAULT 0,
        passed INTEGER NOT NULL DEFAULT 0,
        lab_verified INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS quiz_attempts (
        attempt_id TEXT PRIMARY KEY,
        quiz_id TEXT NOT NULL,
        pool_used TEXT NOT NULL,
        score_correct INTEGER NOT NULL,
        score_total INTEGER NOT NULL,
        score_pct REAL NOT NULL,
        passed INTEGER NOT NULL,
        missed_topics_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS remediation_acks (
        quiz_id TEXT NOT NULL,
        topic TEXT NOT NULL,
        acknowledged_at TEXT NOT NULL,
        PRIMARY KEY (quiz_id, topic)
      );

      CREATE TABLE IF NOT EXISTS disputes (
        dispute_id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        attempt_id TEXT NOT NULL,
        original_score TEXT NOT NULL,
        rationale TEXT NOT NULL,
        cited_source TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('Open','Kept','Adjusted','Question-Fixed')),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS apprenticeship_submissions (
        sub_id TEXT PRIMARY KEY,
        day_number INTEGER NOT NULL,
        original_name TEXT,
        stored_uuid_name TEXT,
        mime_ext TEXT,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        notes_text TEXT NOT NULL,
        rubric_checked_json TEXT NOT NULL,
        rubric_complete INTEGER NOT NULL DEFAULT 0,
        ai_commentary TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rpg_attempts (
        attempt_id TEXT PRIMARY KEY,
        scenario_id TEXT NOT NULL,
        tier INTEGER NOT NULL,
        passed INTEGER NOT NULL,
        weak_area TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS socratic_sessions (
        topic_id TEXT PRIMARY KEY,
        step_index INTEGER NOT NULL DEFAULT 0,
        stuck_count INTEGER NOT NULL DEFAULT 0,
        hint_unlocked INTEGER NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        history_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS learn_progress (
        topic_id TEXT PRIMARY KEY,
        is_read INTEGER NOT NULL DEFAULT 0,
        bookmarked INTEGER NOT NULL DEFAULT 0,
        last_tab TEXT NOT NULL DEFAULT 'explanation',
        notes_text TEXT NOT NULL DEFAULT '',
        read_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS learn_practical_submissions (
        sub_id TEXT PRIMARY KEY,
        topic_id TEXT NOT NULL,
        response_text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS learn_practice_attempts (
        attempt_id TEXT PRIMARY KEY,
        topic_id TEXT NOT NULL,
        pool_used TEXT NOT NULL,
        score_correct INTEGER NOT NULL,
        score_total INTEGER NOT NULL,
        score_pct REAL NOT NULL,
        passed INTEGER NOT NULL,
        missed_topics_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const defaults: Record<string, string> = {
      blueprint_approved: '0',
      ollama_endpoint: 'http://127.0.0.1:11434',
      ollama_model: 'qwen3:8b',
      ollama_num_ctx: '4096',
      ollama_cpu_threads: '16',
      rpg_unlocked_tier: '1',
      rpg_score: '0',
      learn_last_topic_id: 'LES-101',
    };
    const now = new Date().toISOString();
    const insertSetting = this.db.prepare(
      'INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)'
    );
    for (const [k, v] of Object.entries(defaults)) {
      insertSetting.run(k, v, now);
    }

    const belts = [
      { id: 'BELT-WHITE', status: 'OPEN' },
      { id: 'BELT-YELLOW', status: 'LOCKED' },
      { id: 'BELT-GREEN', status: 'LOCKED' },
      { id: 'BELT-BROWN', status: 'LOCKED' },
      { id: 'BELT-BLACK', status: 'LOCKED' },
    ];
    const insertBelt = this.db.prepare(
      'INSERT OR IGNORE INTO belt_progress (belt_id, status, best_score_pct, passed_at) VALUES (?, ?, 0, NULL)'
    );
    for (const b of belts) {
      insertBelt.run(b.id, b.status);
    }
  }

  public getSetting(key: string): string {
    const row = this.db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? '';
  }

  public setSetting(key: string, value: string) {
    this.db
      .prepare(
        'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      )
      .run(key, value, new Date().toISOString());
  }

  public integrityCheck(): { ok: boolean; result: string } {
    const row = this.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    return { ok: row.integrity_check === 'ok', result: row.integrity_check };
  }

  public createOnlineBackup(): {
    backupFile: string;
    sha256: string;
    integrity: string;
    sizeBytes: number;
    createdAt: string;
  } {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `mentor-backup-${stamp}.db`;
    const targetPath = path.join(this.backupDir, filename);
    const safeTarget = targetPath.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${safeTarget}'`);
    try {
      fs.chmodSync(targetPath, 0o600);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
    const bytes = fs.readFileSync(targetPath);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const manifestPath = path.join(this.backupDir, `${filename}.sha256`);
    fs.writeFileSync(manifestPath, `${sha256}  ${filename}\n`, { mode: 0o600 });

    const verifyDb = new DatabaseSync(targetPath);
    const check = verifyDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    verifyDb.close();

    return {
      backupFile: filename,
      sha256,
      integrity: check.integrity_check,
      sizeBytes: bytes.length,
      createdAt: new Date().toISOString(),
    };
  }
}
