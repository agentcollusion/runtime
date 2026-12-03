import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { auditRows } from '../src/audit-rows.mjs';

test('bounded audit reads preserve every SQLite row in sequence order', () => {
  const database = new DatabaseSync(':memory:');
  try {
    database.exec('CREATE TABLE events (sequence INTEGER PRIMARY KEY, body TEXT, hash TEXT)');
    assert.deepEqual([...auditRows(database)], []);
    const insert = database.prepare('INSERT INTO events VALUES (?, ?, ?)');
    // Span three pages with uneven keys and include values below the genesis
    // sequence so callers can reject those rows instead of skipping them.
    const sequences = [-4, 0, ...Array.from({ length: 254 }, (_, index) => 2 * index + 1)];
    for (const sequence of [...sequences].reverse())
      insert.run(sequence, String(sequence), 'hash:' + sequence);
    assert.deepEqual([...auditRows(database)].map(({ sequence, body, hash }) => [sequence, body, hash]),
      sequences.map(sequence => [sequence, String(sequence), 'hash:' + sequence]));
    insert.run(Number.MAX_SAFE_INTEGER, 'last', 'hash:last');
    assert.deepEqual([...auditRows(database)].at(-1).body, 'last');
  } finally {
    database.close();
  }
});
