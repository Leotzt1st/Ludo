import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes, scryptSync, timingSafeEqual} from 'node:crypto'

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + scryptSync(password, salt, 64).toString('hex')
}

export function verifyPassword(password, hashed) {
  const [salt, key] = hashed.split(':')
  return timingSafeEqual(Buffer.from(key, 'hex'), scryptSync(password, salt, 64))
}

export function openStorage(directory) {
  if (directory !== ':memory:') mkdirSync(directory, {recursive:true, mode:0o700})
  const db = new DatabaseSync(directory === ':memory:' ? directory : join(directory, 'arena.sqlite'), {timeout:3000})
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  if (db.prepare('PRAGMA user_version').get().user_version === 0) {
    db.exec(`
      BEGIN;
      CREATE TABLE accounts (id TEXT PRIMARY KEY, handle TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '🎲');
      CREATE TABLE sessions (digest TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, account TEXT REFERENCES accounts(id), updated INTEGER NOT NULL);
      CREATE TABLE rooms (code TEXT PRIMARY KEY, snapshot TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE results (match_id TEXT NOT NULL, account TEXT NOT NULL REFERENCES accounts(id), mode TEXT NOT NULL,
        won INTEGER NOT NULL, captures INTEGER NOT NULL, finished INTEGER NOT NULL, seconds INTEGER NOT NULL, played INTEGER NOT NULL,
        rank_eligible INTEGER NOT NULL, PRIMARY KEY(match_id, account));
      PRAGMA user_version=1;
      COMMIT;
    `)
  }
  return db
}
